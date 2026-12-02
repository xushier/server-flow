import { execFile } from 'child_process';
import net from 'net';
import dns from 'dns';
import os from 'os';
import type { DetectedService, NodeKind, ScanResult } from '../../shared/types.js';

const isWin = process.platform === 'win32';
const CONCURRENCY = Number(process.env.SCAN_CONCURRENCY || 32);
const PORT_CONCURRENCY = Number(process.env.SCAN_PORT_CONCURRENCY || 64);
const MAX_PROBES = Number(process.env.SCAN_MAX_PROBES || 500000);

export const DEFAULT_PORTS = [22, 53, 80, 443, 5000, 5001, 5244, 5666, 8006, 8080, 8123, 9000];

/** 解析端口表达式：支持 22,80,443 与 8000-8100 混写，all 表示 1-65535 */
export function parsePortSpec(raw: string): number[] {
  const text = raw.trim().toLowerCase();
  if (!text) return DEFAULT_PORTS;
  if (text === 'all' || text === '1-65535') {
    return Array.from({ length: 65535 }, (_, index) => index + 1);
  }
  const ports = new Set<number>();
  const add = (port: number, token: string) => {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`端口超出 1-65535：${token}`);
    }
    ports.add(port);
  };
  for (const token of text.split(/[,，\s]+/)) {
    if (!token) continue;
    const range = token.match(/^(\d+)-(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start > end) throw new Error(`端口范围起点大于终点：${token}`);
      add(start, token);
      add(end, token);
      for (let port = start + 1; port < end; port += 1) ports.add(port);
      continue;
    }
    if (/^\d+$/.test(token)) {
      add(Number(token), token);
      continue;
    }
    throw new Error(`无法识别的端口写法：${token}`);
  }
  return Array.from(ports).sort((a, b) => a - b);
}

export function parseCidr(cidr: string): { base: string; ips: string[] } {
  const trimmed = cidr.trim();
  const [addr, maskRaw] = trimmed.split('/');
  // 未写掩码时按单机 /32 处理；扫描网段请显式写 /24 等掩码
  const mask = maskRaw === undefined || maskRaw === '' ? 32 : Number(maskRaw);
  const octets = addr.split('.').map(Number);
  if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    throw new Error('地址格式不正确，示例：192.168.1.0/24 或单个 IP 192.168.1.10');
  }
  if (!Number.isInteger(mask) || mask < 16 || (mask > 30 && mask !== 32)) {
    throw new Error('仅支持 /16 ~ /30 的网段（单机使用 /32 或直接填写 IP）');
  }
  if (mask === 32) return { base: addr, ips: [addr] };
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

const PORT_SERVICES: Array<{ port: number; name: string }> = [
  { port: 22, name: 'SSH' },
  { port: 53, name: 'DNS' },
  { port: 80, name: 'HTTP' },
  { port: 139, name: 'SMB' },
  { port: 443, name: 'HTTPS' },
  { port: 445, name: 'SMB' },
  { port: 2375, name: 'Docker API' },
  { port: 2376, name: 'Docker API (TLS)' },
  { port: 3306, name: 'MySQL' },
  { port: 3389, name: 'RDP' },
  { port: 5000, name: 'Synology DSM' },
  { port: 5001, name: 'Synology DSM (HTTPS)' },
  { port: 5244, name: 'AList' },
  { port: 5432, name: 'PostgreSQL' },
  { port: 5666, name: 'FnOS' },
  { port: 5900, name: 'VNC' },
  { port: 6379, name: 'Redis' },
  { port: 8006, name: 'Proxmox VE' },
  { port: 8080, name: 'HTTP 8080' },
  { port: 8096, name: 'Jellyfin / Emby' },
  { port: 8123, name: 'Home Assistant' },
  { port: 9000, name: 'Portainer' },
  { port: 9090, name: 'Web 9090' },
  { port: 32400, name: 'Plex' },
];

const PORT_SERVICE_MAP = new Map(PORT_SERVICES.map((item) => [item.port, item.name]));

/** 将开放端口映射为常见服务名称 */
export function detectServices(openPorts: number[]): DetectedService[] {
  return openPorts
    .filter((port) => PORT_SERVICE_MAP.has(port))
    .map((port) => ({ port, name: PORT_SERVICE_MAP.get(port) as string }));
}

export function guessKind(openPorts: number[]): NodeKind {
  if (openPorts.includes(8006)) return 'host';
  if ([5666, 5000, 5001].some((port) => openPorts.includes(port))) return 'nas';
  if ([2375, 2376, 8096, 8123, 5244, 9000].some((port) => openPorts.includes(port))) {
    return 'docker';
  }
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
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(undefined);
    }, 1000);
    dns.reverse(ip, (err, hostnames) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err || !hostnames?.length) return resolve(undefined);
      resolve(hostnames[0]);
    });
  });
}

/** 单机端口探测，受 PORT_CONCURRENCY 限制，避免全端口扫描瞬间建立过多连接 */
async function probePorts(
  ip: string,
  ports: number[],
  timeoutMs: number,
  shouldStop?: () => boolean,
): Promise<number[]> {
  const open: number[] = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < ports.length) {
      if (shouldStop?.()) return;
      const index = cursor;
      cursor += 1;
      if (await probePort(ip, ports[index], timeoutMs)) open.push(ports[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(PORT_CONCURRENCY, ports.length) }, () => worker()),
  );
  return open.sort((a, b) => a - b);
}

export interface HostProbeResult {
  alive: boolean;
  latencyMs?: number;
  openPorts: number[];
}

/** 探测单台主机：ICMP 与 TCP 并行，任一有响应即在线 */
export async function probeHost(
  ip: string,
  ports: number[] = DEFAULT_PORTS,
  timeoutMs = 800,
  shouldStop?: () => boolean,
): Promise<HostProbeResult> {
  const [latency, openPorts] = await Promise.all([
    pingHost(ip, timeoutMs),
    probePorts(ip, ports, Math.min(timeoutMs, 450), shouldStop),
  ]);
  return {
    alive: latency !== null || openPorts.length > 0,
    latencyMs: latency ?? undefined,
    openPorts,
  };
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
  shouldStop?: () => boolean;
  onProgress?: (done: number, total: number, result?: ScanResult) => void;
}

export async function scanNetwork(options: ScanOptions): Promise<ScanResult[]> {
  const { ips } = parseCidr(options.cidr);
  const ports = Array.from(new Set(options.ports?.length ? options.ports : DEFAULT_PORTS)).sort(
    (a, b) => a - b,
  );
  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 800, 200), 3000);
  if (ips.length * ports.length > MAX_PROBES) {
    throw new Error(
      `扫描规模过大（${ips.length} 台主机 × ${ports.length} 个端口），请缩小网段或端口范围`,
    );
  }
  const results: ScanResult[] = [];
  let cursor = 0;
  let done = 0;

  const worker = async () => {
    while (cursor < ips.length) {
      if (options.shouldStop?.()) return;
      const current = cursor;
      cursor += 1;
      const ip = ips[current];
      const probe = await probeHost(ip, ports, timeoutMs, options.shouldStop);
      done += 1;
      if (probe.alive) {
        const hostname = await reverseName(ip);
        const result: ScanResult = {
          ip,
          alive: true,
          hostname,
          openPorts: probe.openPorts,
          services: detectServices(probe.openPorts),
          guessedKind: guessKind(probe.openPorts),
          latencyMs: probe.latencyMs,
        };
        results.push(result);
        options.onProgress?.(done, ips.length, result);
      } else {
        options.onProgress?.(done, ips.length);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ips.length) }, () => worker()));

  // ARP 表兜底：同网段内屏蔽 ICMP 且探测端口恰好未开放的设备仍可识别为在线
  const arp = await readArpTable();
  const found = new Set(results.map((item) => item.ip));
  for (const ip of ips) {
    const mac = arp[ip];
    if (!mac || found.has(ip) || mac === 'FF:FF:FF:FF:FF:FF') continue;
    results.push({ ip, alive: true, mac, openPorts: [], guessedKind: 'device' });
  }
  for (const item of results) {
    if (arp[item.ip]) item.mac = arp[item.ip];
  }
  return results.sort((a, b) => {
    const toNum = (ip: string) => ip.split('.').reduce((acc, part) => acc * 256 + Number(part), 0);
    return toNum(a.ip) - toNum(b.ip);
  });
}
