export type NodeKind =
  | 'internet'
  | 'router'
  | 'switch'
  | 'ap'
  | 'host'
  | 'vm'
  | 'lxc'
  | 'dockerGroup'
  | 'docker'
  | 'nas'
  | 'device'
  | 'service';

export type NodeStatus = 'online' | 'offline' | 'unknown';

export type PortProtocol = 'tcp' | 'udp' | 'both';

export interface PortEntry {
  port: number;
  protocol: PortProtocol;
  service?: string;
  public?: boolean;
  /** 是否在拓扑中显示为该端口的服务卡片，并在「子设备或服务」中列出 */
  card?: boolean;
}

export const PROTOCOL_LABELS: Record<PortProtocol, string> = {
  tcp: 'TCP',
  udp: 'UDP',
  both: 'TCP+UDP',
};

export interface ProxyRule {
  domain: string;
  /** 对外访问地址的协议与端口，可与内网目标不同 */
  urlScheme?: 'http' | 'https';
  urlPort?: number;
  targetIp: string;
  targetPort: number;
  /** 内网目标服务协议 */
  scheme?: 'http' | 'https';
  provider?: string;
  enabled?: boolean;
}

export interface Position {
  x: number;
  y: number;
}

export interface Room {
  id: string;
  name: string;
  floor?: string;
  notes?: string;
}

export interface Rack {
  id: string;
  name: string;
  roomId?: string;
  heightU: number;
  power?: string;
  notes?: string;
}

/** 物理位置：虚拟机/容器默认继承宿主的房间与机柜 */
export interface NodeLocation {
  roomId?: string;
  rackId?: string;
  /** 起始 U 位，从机柜底部 1U 开始 */
  rackUnit?: number;
  /** 设备占用高度（U） */
  heightU?: number;
  face?: 'front' | 'rear';
}

export interface TopoNode {
  id: string;
  name: string;
  kind: NodeKind;
  parentId?: string | null;
  ip?: string;
  mac?: string;
  os?: string;
  notes?: string;
  status?: NodeStatus;
  ports?: PortEntry[];
  proxies?: ProxyRule[];
  collapsed?: boolean;
  position: Position;
  tags?: string[];
  meta?: Record<string, string | number | boolean>;
  location?: NodeLocation | null;
}

export type EdgeKind = 'physical' | 'virtual' | 'proxy';

export interface TopoEdge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  label?: string;
  port?: number;
}

export interface TopologyPayload {
  nodes: TopoNode[];
  edges: TopoEdge[];
  rooms: Room[];
  racks: Rack[];
  updatedAt: string;
}

export interface DetectedService {
  port: number;
  name: string;
}

/** 扫描结果中的服务分组：多端口服务会合并为一组，例如 PVE 的 8006+3128 */
export interface ServiceGroup {
  id: string;
  name: string;
  ports: number[];
  kind: NodeKind;
}

export interface ScanResult {
  ip: string;
  alive: boolean;
  hostname?: string;
  mac?: string;
  openPorts: number[];
  services?: DetectedService[];
  /** 按服务指纹自动聚合后的服务列表 */
  serviceGroups?: ServiceGroup[];
  guessedKind: NodeKind;
  latencyMs?: number;
}

/** 批量添加节点：children 会作为该节点的服务子节点一起创建 */
export interface BulkNodeInput extends Partial<TopoNode> {
  children?: Partial<TopoNode>[];
}

export interface PveGuest {
  vmid: number;
  name: string;
  type: 'qemu' | 'lxc';
  status: string;
  cpus?: number;
  maxmem?: number;
  node: string;
}

export interface DockerPortMapping {
  privatePort: number;
  publicPort?: number;
  type: string;
}

export interface DockerContainerInfo {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  ports: DockerPortMapping[];
  networks: string[];
  composeProject?: string;
  composeService?: string;
}

export interface DockerDiscoveryResult {
  info: {
    name?: string;
    serverVersion?: string;
    os?: string;
    containers: number;
    running: number;
  };
  containers: DockerContainerInfo[];
}

export interface SshServiceInfo {
  name: string;
  description?: string;
  ports?: number[];
}

export interface SshHostInfo {
  hostname?: string;
  os?: string;
  kernel?: string;
  arch?: string;
  docker: boolean;
  dockerVersion?: string;
}

export interface SshDiscoveryResult {
  host: SshHostInfo;
  containers: DockerContainerInfo[];
  services: SshServiceInfo[];
  listeningPorts: number[];
}

/** 从 Lucky 等反代工具粘贴的服务清单 */
export interface ProxyImportItem {
  name: string;
  targetIp?: string;
  targetPort?: number;
  domain?: string;
  domainPort?: number;
  scheme?: 'http' | 'https';
  notes?: string;
}

export interface ParsedImportItem {
  name: string;
  ip?: string;
  port?: number;
  image?: string;
  status?: string;
  tags?: string[];
}

export const KIND_LABELS: Record<NodeKind, string> = {
  internet: '外网',
  router: '路由',
  switch: '交换',
  ap: '无线',
  host: 'PVE 主机',
  vm: '虚拟机',
  lxc: 'LXC 容器',
  dockerGroup: 'Docker 分组',
  docker: 'Docker 容器',
  nas: '存储',
  device: '设备',
  service: '服务',
};

/** 可上架到机柜的硬件类型 */
export const RACKABLE_KINDS: NodeKind[] = ['router', 'switch', 'ap', 'host', 'nas', 'device'];

export const KIND_ORDER: NodeKind[] = [
  'internet',
  'router',
  'switch',
  'ap',
  'host',
  'vm',
  'lxc',
  'nas',
  'dockerGroup',
  'docker',
  'device',
  'service',
];
