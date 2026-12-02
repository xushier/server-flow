import { execFile } from 'child_process';
import net from 'net';
import dns from 'dns';
import os from 'os';
import type { NodeKind, ScanResult } from '../../shared/types.js';

const isWin = process.platform === 'win32';
const CONCURRENCY = Number(process.env.SCAN_CONCURRENCY || 32);

export const DEFAULT_PORTS = [22, 53, 80, 443, 5000, 5001, 5244, 5666, 8006, 8080, 8123, 9000];

export function parseCidr(cidr: string): { base: string; ips: string[] } {
  const [addr, maskRaw] = cidr.trim().split('/');
  const mask = Number(maskRaw ?? 24);
  const octets = addr.split('.').map(Number);
  if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    throw new Error('网段格式不正确，示例：192.168.1.0/24');
  }
  if (!Number.isInteger(mask) || mask < 16 || mask > 30) {
    throw new Error('仅支持 /16 ~ /30 的网段');
  }
  const ipToInt = (o: number[]) => ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
  const intToIp = (n: number) =>
    [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
  const maskInt = mask === 0 ? 0 : (0xffffffff << (32 - mask)) >>> 0;
  const network = (ipToInt(octets) & maskInt) >>> 0;
  const broadcast = (network | (~maskInt >>> 0)) >>> 0;
  const total = broadcast - network - 1;
  if (total > 1022) throw new Error('网段过大，请使用 /22 或更小的范围');
  const ips: string[] = [];
  for (let i = network + 1; i < broadcast; i += 1) ips.push(intToIp(i));
  return { base: intToIp(network), ips };
}

export function guessKind(openPorts: number[]): NodeKind {
  if (openPorts.includes(8006) || openPorts.includes(8007)) return 'host';
  if (openPorts.includes(5666) || openPorts.includes(5000) || openPorts.includes(5001)) return 'nas';
  if (openPorts.includes(8123) || openPorts.includes(8096) || openPorts.includes(9000)) return 'docker';
  if (openPorts.includes(2375)) return 'lxc';
  if (openPorts.includes(22) || openPorts.includes(80) || openPorts.includes(443)) return 'device';
  return 'device';
}

function pingHost(ip: string, timeoutMs: number): Promise<number | null> {
  const args = isWin
    ? ['-n', '1', '-w', String(timeoutMs), ip]
    : ['-c', '1', '-W', String(Math.ceil(timeoutMs / 1000)), ip];
  return new Promise((resolve) => {
    execFile('ping', args, { timeout: timeoutMs + 1500, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const match = stdout.match(/[=<]\s*(\d+(?:\.\d+)?)\s*ms/i);
      if (!match) return resolve(null);
      resolve(Number(match[1]));
    });
  });
}

function probePort(ip: string, port: number, timeoutMs = 450): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    socket.connect(port, ip);
  });
}

function reverseName(ip: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    dns.reverse(ip, (err, hostnames) => {
      if (err || !hostnames?.length) return resolve(undefined);
      resolve(hostnames[0]);
    });
  });
}

/** 读取系统 ARP 表，得到 ip -> mac 映射 */
export function readArpTable(): Promise<Record<string, string>> {
  return new Promise((resolve) => {
    execFile('arp', ['-a'], { windowsHide: true }, (err, stdout) => {
      const table: Record<string, string> = {};
      if (err || !stdout) return resolve(table);
      const lines = stdout.split(/\r?\n/);
      for (const line of lines) {
        const match = line.match(/(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F]{2}(?:[-:][0-9a-fA-F]{2}){5})/);
        if (match) {
          table[match[1]] = match[2].replace(/-/g, ':').toUpperCase();
        }
      }
      resolve(table);
    });
  });
}

/** 从本机网卡推断默认网段，失败时回退 192.168.1.0/24 */
export function guessLocalCidr(): string {
  const nets = Object.values(os.networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal);
  const preferred = nets.find((n) => n!.address.startsWith('192.168.')) ?? nets[0];
  if (!preferred) return '192.168.1.0/24';
  const ipParts = preferred.address.split('.').map(Number);
  const maskParts = preferred.netmask.split('.').map(Number);
  const maskBits = maskParts.reduce((acc, part) => {
    let bits = 0;
    let value = part;
    while (value > 0) {
      bits += value & 1;
      value >>= 1;
    }
    return acc + bits;
  }, 0);
  const net = ipParts.map((part, i) => part & maskParts[i]).join('.');
  return `${net}/${maskBits}`;
}

interface ScanOptions {
  cidr: string;
  ports?: number[];
  timeoutMs?: number;
  onProgress?: (done: number, total: number, result?: ScanResult) => void;
}

export async function scanNetwork(options: ScanOptions): Promise<ScanResult[]> {
  const { ips } = parseCidr(options.cidr);
  const ports = options.ports?.length ? options.ports : DEFAULT_PORTS;
  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 800, 200), 3000);
  const results: ScanResult[] = [];
  let cursor = 0;
  let done = 0;

  const worker = async () => {
    while (cursor < ips.length) {
      const current = cursor;
      cursor += 1;
      const ip = ips[current];
      const latency = await pingHost(ip, timeoutMs);
      done += 1;
      if (latency !== null) {
        const openFlags = await Promise.all(ports.map((port) => probePort(ip, port)));
        const openPorts = ports.filter((_, index) => openFlags[index]);
        const hostname = await reverseName(ip);
        const result: ScanResult = {
          ip,
          alive: true,
          hostname,
          openPorts,
          guessedKind: guessKind(openPorts),
          latencyMs: latency,
        };
        results.push(result);
        options.onProgress?.(done, ips.length, result);
      } else {
        options.onProgress?.(done, ips.length);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ips.length) }, () => worker()));

  const arp = await readArpTable();
  for (const item of results) {
    if (arp[item.ip]) item.mac = arp[item.ip];
  }
  return results.sort((a, b) => {
    const toNum = (ip: string) => ip.split('.').reduce((acc, part) => acc * 256 + Number(part), 0);
    return toNum(a.ip) - toNum(b.ip);
  });
}
