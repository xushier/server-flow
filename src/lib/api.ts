import type {
  BulkNodeInput,
  DockerDiscoveryResult,
  ParsedImportItem,
  ProxyImportItem,
  PveGuest,
  Rack,
  Room,
  SshDiscoveryResult,
  TopoEdge,
  TopoNode,
  TopologyPayload,
} from '../../shared/types';

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'viewer';
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AppSettings {
  siteName: string;
  siteSubtitle: string;
  authRequired: string;
  sessionDays: string;
}

export interface StorageInfo {
  driver: string;
  file: string;
  exists: boolean;
  sizeBytes: number;
  counts: Record<string, number>;
}

export interface SettingsPayload {
  settings: AppSettings;
  storage: StorageInfo;
  server: { node: string; uptime: number; memoryMb: number };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    ...init,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) {
      window.dispatchEvent(new Event('sf:unauthorized'));
    }
    const message = (data as { error?: string } | null)?.error;
    throw new Error(message || `请求失败（${res.status}）`);
  }
  return data as T;
}

export const api = {
  getAuth: () =>
    request<{ user: SessionUser | null; authRequired: boolean; siteName: string }>(
      '/api/auth/me',
    ),
  login: (username: string, password: string) =>
    request<{ user: SessionUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  getSettings: () => request<SettingsPayload>('/api/settings'),
  saveSettings: (patch: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  listUsers: () => request<{ users: SessionUser[] }>('/api/users'),
  createUser: (payload: {
    username: string;
    password: string;
    displayName?: string;
    role?: 'admin' | 'viewer';
  }) =>
    request<{ user: SessionUser }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (
    id: string,
    patch: { displayName?: string; role?: 'admin' | 'viewer'; password?: string },
  ) =>
    request<{ user: SessionUser }>(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteUser: (id: string) =>
    request<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE' }),
  getTopology: () => request<TopologyPayload>('/api/topology'),
  probeStatus: () =>
    request<{ topology: TopologyPayload; checked: number; online: number }>('/api/probe', {
      method: 'POST',
    }),
  addNode: (node: Partial<TopoNode>) =>
    request<{ node: TopoNode; topology: TopologyPayload }>('/api/nodes', {
      method: 'POST',
      body: JSON.stringify(node),
    }),
  bulkAddNodes: (nodes: BulkNodeInput[], parentId?: string | null) =>
    request<{ nodes: TopoNode[]; topology: TopologyPayload }>('/api/nodes/bulk', {
      method: 'POST',
      body: JSON.stringify({ nodes, parentId }),
    }),
  patchNode: (id: string, patch: Partial<TopoNode>) =>
    request<{ node: TopoNode; topology: TopologyPayload }>(`/api/nodes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteNode: (id: string) =>
    request<{ topology: TopologyPayload }>(`/api/nodes/${id}`, { method: 'DELETE' }),
  addEdge: (edge: Partial<TopoEdge>) =>
    request<{ topology: TopologyPayload }>('/api/edges', {
      method: 'POST',
      body: JSON.stringify(edge),
    }),
  deleteEdge: (id: string) =>
    request<{ topology: TopologyPayload }>(`/api/edges/${id}`, { method: 'DELETE' }),
  saveLayout: (positions: Array<{ id: string; x: number; y: number }>) =>
    request<{ topology: TopologyPayload }>('/api/layout', {
      method: 'POST',
      body: JSON.stringify({ positions }),
    }),
  addRoom: (room: Partial<Room>) =>
    request<{ room: Room; topology: TopologyPayload }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify(room),
    }),
  patchRoom: (id: string, patch: Partial<Room>) =>
    request<{ room: Room; topology: TopologyPayload }>(`/api/rooms/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteRoom: (id: string) =>
    request<{ topology: TopologyPayload }>(`/api/rooms/${id}`, { method: 'DELETE' }),
  addRack: (rack: Partial<Rack>) =>
    request<{ rack: Rack; topology: TopologyPayload }>('/api/racks', {
      method: 'POST',
      body: JSON.stringify(rack),
    }),
  patchRack: (id: string, patch: Partial<Rack>) =>
    request<{ rack: Rack; topology: TopologyPayload }>(`/api/racks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteRack: (id: string) =>
    request<{ topology: TopologyPayload }>(`/api/racks/${id}`, { method: 'DELETE' }),
  importJson: (payload: Pick<TopologyPayload, 'nodes' | 'edges' | 'rooms' | 'racks'>) =>
    request<{ topology: TopologyPayload }>('/api/import/json', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  discoverInfo: () => request<{ cidr: string; ports: number[] }>('/api/discover/info'),
  fetchPve: (payload: {
    host: string;
    tokenId: string;
    tokenSecret: string;
    allowInsecure?: boolean;
  }) =>
    request<{ nodes: Array<{ node: string; status: string; maxcpu?: number; maxmem?: number }>; guests: PveGuest[] }>(
      '/api/discover/pve',
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  discoverDocker: (payload: {
    mode: 'socket' | 'tcp';
    socketPath?: string;
    host?: string;
    port?: number;
    secure?: boolean;
  }) =>
    request<DockerDiscoveryResult>('/api/discover/docker', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  discoverSsh: (payload: {
    host: string;
    port?: number;
    username: string;
    password?: string;
    privateKey?: string;
    passphrase?: string;
  }) =>
    request<SshDiscoveryResult>('/api/discover/ssh', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  parseImportText: (text: string) =>
    request<{ items: ParsedImportItem[] }>('/api/import/text', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  parseProxyList: (text: string) =>
    request<{ items: ProxyImportItem[] }>('/api/import/proxies', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  exportUrl: '/api/export',
};

export interface ScanRun {
  cidr: string;
  ports: number[];
  timeoutMs: number;
  results: import('../../shared/types').ScanResult[];
  done: number;
  total: number;
  finished: boolean;
  error?: string;
}

/** 通过 SSE 启动一次网段扫描，ports 支持 `22,80,443` 与 `8000-8100`、`all` 等写法 */
export function startScan(
  params: { cidr: string; ports?: string; timeout?: number },
  handlers: {
    onProgress?: (done: number, total: number) => void;
    onHost?: (host: import('../../shared/types').ScanResult) => void;
    onDone?: (results: import('../../shared/types').ScanResult[]) => void;
    onError?: (message: string) => void;
  },
): () => void {
  const query = new URLSearchParams({
    cidr: params.cidr,
    ports: params.ports ?? '',
    timeout: String(params.timeout ?? 800),
  });
  const source = new EventSource(`/api/discover/scan?${query.toString()}`);
  source.addEventListener('progress', (event) => {
    const data = JSON.parse((event as MessageEvent).data) as { done: number; total: number };
    handlers.onProgress?.(data.done, data.total);
  });
  source.addEventListener('host', (event) => {
    handlers.onHost?.(JSON.parse((event as MessageEvent).data));
  });
  source.addEventListener('done', (event) => {
    const data = JSON.parse((event as MessageEvent).data) as {
      results: import('../../shared/types').ScanResult[];
    };
    handlers.onDone?.(data.results);
    source.close();
  });
  source.addEventListener('error', (event) => {
    const raw = (event as MessageEvent).data;
    if (raw) {
      const data = JSON.parse(raw) as { message?: string };
      handlers.onError?.(data.message || '扫描失败');
    } else {
      handlers.onError?.('扫描连接中断');
    }
    source.close();
  });
  return () => source.close();
}
