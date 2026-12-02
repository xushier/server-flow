import { Client } from 'ssh2';
import type {
  DockerContainerInfo,
  DockerPortMapping,
  SshDiscoveryResult,
  SshServiceInfo,
} from '../../shared/types.js';

export interface SshOptions {
  host: string;
  port?: number;
  username: string;
  password?: string;
  privateKey?: string;
  passphrase?: string;
}

/** 执行远端命令；失败时返回空字符串，保证部分结果仍可导入 */
function runCommand(client: Client, command: string): Promise<string> {
  return new Promise((resolve) => {
    client.exec(command, (error, stream) => {
      if (error) {
        resolve('');
        return;
      }
      let output = '';
      stream.on('data', (chunk: Buffer) => {
        output += chunk.toString('utf8');
      });
      stream.stderr.on('data', () => undefined);
      stream.on('close', () => resolve(output));
      stream.on('error', () => resolve(output));
    });
  });
}

function connect(options: SshOptions): Promise<Client> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    client.once('ready', () => resolve(client));
    client.once('error', (error) => reject(new Error(`SSH 连接失败：${error.message}`)));
    client.connect({
      host: options.host,
      port: options.port ?? 22,
      username: options.username,
      password: options.password || undefined,
      privateKey: options.privateKey || undefined,
      passphrase: options.passphrase || undefined,
      readyTimeout: 12000,
    });
  });
}

function parseOsRelease(raw: string): string | undefined {
  const pick = (key: string) => {
    const match = raw.match(new RegExp(`^${key}="?([^"\\n]+)"?`, 'm'));
    return match?.[1]?.trim();
  };
  return pick('PRETTY_NAME') ?? pick('NAME') ?? undefined;
}

function parseDockerPorts(raw: string): DockerPortMapping[] {
  const ports: DockerPortMapping[] = [];
  const pattern = /(\d+)->(\d+)\/(tcp|udp)/g;
  let match = pattern.exec(raw);
  while (match) {
    ports.push({
      publicPort: Number(match[1]),
      privatePort: Number(match[2]),
      type: match[3],
    });
    match = pattern.exec(raw);
  }
  return ports;
}

function parseLabels(raw: string): Record<string, string> {
  const labels: Record<string, string> = {};
  raw.split(',').forEach((chunk) => {
    const index = chunk.indexOf('=');
    if (index <= 0) return;
    labels[chunk.slice(0, index)] = chunk.slice(index + 1);
  });
  return labels;
}

interface DockerPsRow {
  ID?: string;
  Names?: string;
  Image?: string;
  State?: string;
  Status?: string;
  Ports?: string;
  Networks?: string;
  Labels?: string;
}

function parseContainers(raw: string): DockerContainerInfo[] {
  const containers: DockerContainerInfo[] = [];
  raw.split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) return;
    try {
      const row = JSON.parse(trimmed) as DockerPsRow;
      const labels = parseLabels(String(row.Labels ?? ''));
      containers.push({
        id: String(row.ID ?? ''),
        name: String(row.Names ?? '').replace(/^\//, ''),
        image: String(row.Image ?? ''),
        state: String(row.State ?? ''),
        status: String(row.Status ?? ''),
        ports: parseDockerPorts(String(row.Ports ?? '')),
        networks: String(row.Networks ?? '')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        composeProject: labels['com.docker.compose.project'],
        composeService: labels['com.docker.compose.service'],
      });
    } catch {
      // 忽略单行解析失败
    }
  });
  return containers;
}

function parseSystemdServices(raw: string): SshServiceInfo[] {
  const services: SshServiceInfo[] = [];
  raw.split('\n').forEach((line) => {
    const parts = line.trim().split(/\s+/);
    const unit = parts[0] ?? '';
    if (!unit.endsWith('.service')) return;
    services.push({
      name: unit.replace(/\.service$/, ''),
      description: parts.slice(4).join(' ') || undefined,
    });
  });
  return services;
}

function parseListeningPorts(raw: string): number[] {
  const ports = new Set<number>();
  raw.split('\n').forEach((line) => {
    const parts = line.trim().split(/\s+/);
    for (const token of parts) {
      if (!token.includes(':')) continue;
      const match = token.match(/:(\d+)$/);
      if (!match) continue;
      const port = Number(match[1]);
      if (port > 0 && port < 65536) {
        ports.add(port);
        break;
      }
    }
  });
  return [...ports].sort((a, b) => a - b);
}

/** 通过 SSH 读取远端 Linux 主机信息、Docker 容器、systemd 服务与监听端口 */
export async function fetchSshInventory(options: SshOptions): Promise<SshDiscoveryResult> {
  const client = await connect(options);
  try {
    const [hostnameRaw, osRaw, unameRaw, dockerRaw, dockerVersionRaw, systemdRaw, listenRaw] =
      await Promise.all([
        runCommand(client, 'hostname 2>/dev/null || cat /etc/hostname 2>/dev/null'),
        runCommand(client, 'cat /etc/os-release 2>/dev/null | head -n 10'),
        runCommand(client, 'uname -srm 2>/dev/null'),
        runCommand(client, "docker ps --format '{{json .}}' 2>/dev/null"),
        runCommand(client, "docker version --format '{{.Server.Version}}' 2>/dev/null"),
        runCommand(
          client,
          'systemctl list-units --type=service --state=running --no-legend --no-pager 2>/dev/null',
        ),
        runCommand(client, 'ss -ltnH 2>/dev/null || netstat -ltn 2>/dev/null'),
      ]);

    const unameParts = unameRaw.trim().split(/\s+/);
    const dockerVersion = dockerVersionRaw
      .split('\n')
      .map((line) => line.trim())
      .find((line) => /^\d+\.\d+/.test(line));

    return {
      host: {
        hostname: hostnameRaw.trim().split('\n')[0] || options.host,
        os: parseOsRelease(osRaw),
        kernel: unameParts[0] ? `${unameParts[0]} ${unameParts[1] ?? ''}`.trim() : undefined,
        arch: unameParts[2],
        docker: Boolean(dockerVersion),
        dockerVersion,
      },
      containers: parseContainers(dockerRaw),
      services: parseSystemdServices(systemdRaw),
      listeningPorts: parseListeningPorts(listenRaw),
    };
  } finally {
    client.end();
  }
}
