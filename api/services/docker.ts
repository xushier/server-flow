import http from 'http';
import https from 'https';
import type {
  DockerContainerInfo,
  DockerDiscoveryResult,
  DockerPortMapping,
} from '../../shared/types.js';

export interface DockerOptions {
  mode?: 'socket' | 'tcp';
  socketPath?: string;
  host?: string;
  port?: number;
  secure?: boolean;
}

interface DockerVersion {
  Name?: string;
  Version?: string;
  Os?: string;
  Arch?: string;
}

interface DockerRawContainer {
  Id: string;
  Names?: string[];
  Image?: string;
  State?: string;
  Status?: string;
  Ports?: Array<{ PrivatePort?: number; PublicPort?: number; Type?: string }>;
  Labels?: Record<string, string>;
  NetworkSettings?: { Networks?: Record<string, unknown> };
}

function requestJson<T>(options: http.RequestOptions, path: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const secure = options.protocol === 'https:';
    const client = secure ? https : http;
    const req = client.request(
      {
        ...options,
        path,
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ServerFlow/1.0',
        },
        timeout: 8000,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf-8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (!res.statusCode || res.statusCode >= 400) {
            const hint =
              res.statusCode === 403
                ? '（权限不足，请确认 Socket 挂载权限或 TCP API 已授权）'
                : '';
            reject(new Error(`Docker 返回 ${res.statusCode ?? 0}${hint}：${body.slice(0, 160)}`));
            return;
          }
          try {
            resolve(JSON.parse(body) as T);
          } catch {
            reject(new Error('Docker 返回内容不是合法 JSON'));
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error('连接 Docker 超时'));
    });
    req.on('error', (err) => {
      reject(err);
    });
    req.end();
  });
}

function endpointOptions(options: DockerOptions): http.RequestOptions {
  const mode = options.mode === 'tcp' ? 'tcp' : 'socket';
  if (mode === 'socket') {
    const socketPath = (options.socketPath ?? '/var/run/docker.sock').trim();
    if (!socketPath) throw new Error('请填写 Docker Socket 路径');
    return { socketPath };
  }

  const host = (options.host ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!host) throw new Error('请填写 Docker API 地址');
  const secure = options.secure === true;
  const port = Number(options.port) || (secure ? 2376 : 2375);
  return {
    hostname: host,
    port,
    protocol: secure ? 'https:' : 'http:',
    ...(secure ? { rejectUnauthorized: false } : {}),
  };
}

function normalizeContainer(item: DockerRawContainer): DockerContainerInfo {
  const seen = new Set<string>();
  const ports: DockerPortMapping[] = [];
  for (const port of item.Ports ?? []) {
    if (!port.PrivatePort) continue;
    const key = `${port.PrivatePort}/${port.Type ?? 'tcp'}/${port.PublicPort ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    ports.push({
      privatePort: port.PrivatePort,
      publicPort: port.PublicPort,
      type: port.Type ?? 'tcp',
    });
  }
  ports.sort((a, b) => a.privatePort - b.privatePort);

  const labels = item.Labels ?? {};
  return {
    id: item.Id,
    name: (item.Names?.[0] ?? item.Id.slice(0, 12)).replace(/^\//, ''),
    image: item.Image ?? 'unknown',
    state: item.State ?? 'unknown',
    status: item.Status ?? '',
    ports,
    networks: Object.keys(item.NetworkSettings?.Networks ?? {}),
    composeProject: labels['com.docker.compose.project'],
    composeService: labels['com.docker.compose.service'],
  };
}

export async function fetchDockerInventory(
  options: DockerOptions,
): Promise<DockerDiscoveryResult> {
  const endpoint = endpointOptions(options);

  let version: DockerVersion = {};
  try {
    version = await requestJson<DockerVersion>(endpoint, '/version');
  } catch {
    // 部分代理只开放容器列表，版本信息失败不阻断
  }

  let raw: DockerRawContainer[];
  try {
    raw = await requestJson<DockerRawContainer[]>(endpoint, '/containers/json?all=1');
  } catch (error) {
    const message = (error as Error).message;
    if (message.includes('ENOENT')) {
      throw new Error(`找不到 Docker Socket：${message}`);
    }
    if (message.includes('ECONNREFUSED')) {
      throw new Error('Docker API 拒绝连接，请确认端口与守护进程状态');
    }
    throw new Error(`无法读取 Docker 容器：${message}`);
  }

  const containers = raw.map(normalizeContainer).sort((a, b) => a.name.localeCompare(b.name));
  return {
    info: {
      name: version.Name,
      serverVersion: version.Version,
      os: version.Os,
      containers: containers.length,
      running: containers.filter((item) => item.state === 'running').length,
    },
    containers,
  };
}
