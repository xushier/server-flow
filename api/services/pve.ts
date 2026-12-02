import https from 'https';
import http from 'http';
import { URL } from 'url';
import type { PveGuest } from '../../shared/types.js';

interface PveOptions {
  host: string;
  tokenId: string;
  tokenSecret: string;
  allowInsecure?: boolean;
}

export interface PveNodeInfo {
  node: string;
  status: string;
  cpu?: number;
  maxcpu?: number;
  mem?: number;
  maxmem?: number;
}

function normalizeHost(host: string): string {
  const trimmed = host.trim().replace(/\/+$/, '');
  if (!trimmed) throw new Error('请填写 PVE 地址');
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function pveRequest<T>(
  baseUrl: string,
  path: string,
  token: string,
  allowInsecure: boolean,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const client = url.protocol === 'http:' ? http : https;
    const req = client.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (url.protocol === 'http:' ? 80 : 8006),
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers: {
          Authorization: token,
          Accept: 'application/json',
          'User-Agent': 'ServerFlow/1.0',
        },
        rejectUnauthorized: !allowInsecure,
        timeout: 10000,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf-8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (!res.statusCode || res.statusCode >= 400) {
            reject(
              new Error(
                `PVE 返回 ${res.statusCode ?? 0}：${body.slice(0, 160) || '请检查 Token 与地址'}`,
              ),
            );
            return;
          }
          try {
            resolve(JSON.parse(body) as T);
          } catch {
            reject(new Error('PVE 返回内容不是合法 JSON'));
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error('连接 PVE 超时'));
    });
    req.on('error', (err) => {
      reject(new Error(`无法连接 PVE：${err.message}`));
    });
    req.end();
  });
}

export async function fetchPveInventory(options: PveOptions): Promise<{
  nodes: PveNodeInfo[];
  guests: PveGuest[];
}> {
  const baseUrl = normalizeHost(options.host);
  const tokenId = options.tokenId.trim();
  const tokenSecret = options.tokenSecret.trim();
  if (!tokenId || !tokenSecret) throw new Error('请填写 API Token 名称与密钥');
  const header = `PVEAPIToken=${tokenId}=${tokenSecret}`;
  const insecure = options.allowInsecure !== false;

  const nodeResp = await pveRequest<{ data: PveNodeInfo[] }>(
    baseUrl,
    '/api2/json/nodes',
    header,
    insecure,
  );
  const nodes = nodeResp.data ?? [];

  const guests: PveGuest[] = [];
  await Promise.all(
    nodes.map(async (node) => {
      const [qemu, lxc] = await Promise.all([
        pveRequest<{ data: Array<Record<string, unknown>> }>(
          baseUrl,
          `/api2/json/nodes/${encodeURIComponent(node.node)}/qemu`,
          header,
          insecure,
        ).catch(() => ({ data: [] })),
        pveRequest<{ data: Array<Record<string, unknown>> }>(
          baseUrl,
          `/api2/json/nodes/${encodeURIComponent(node.node)}/lxc`,
          header,
          insecure,
        ).catch(() => ({ data: [] })),
      ]);
      for (const item of qemu.data ?? []) {
        guests.push({
          vmid: Number(item.vmid),
          name: String(item.name ?? `VM ${item.vmid}`),
          type: 'qemu',
          status: String(item.status ?? 'unknown'),
          cpus: Number(item.cpus ?? 0) || undefined,
          maxmem: Number(item.maxmem ?? 0) || undefined,
          node: node.node,
        });
      }
      for (const item of lxc.data ?? []) {
        guests.push({
          vmid: Number(item.vmid),
          name: String(item.name ?? `CT ${item.vmid}`),
          type: 'lxc',
          status: String(item.status ?? 'unknown'),
          cpus: Number(item.cpus ?? 0) || undefined,
          maxmem: Number(item.maxmem ?? 0) || undefined,
          node: node.node,
        });
      }
    }),
  );

  guests.sort((a, b) => a.vmid - b.vmid);
  return { nodes, guests };
}
