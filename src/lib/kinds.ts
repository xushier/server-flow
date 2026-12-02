import {
  Box,
  Boxes,
  Container,
  Cpu,
  Globe2,
  HardDrive,
  Layers,
  Network,
  Router,
  Server,
  ServerCog,
  Wifi,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { NodeKind } from '../../shared/types';

export type KindGroup = 'network' | 'virtual' | 'container' | 'edge';

export interface KindMeta {
  label: string;
  short: string;
  color: string;
  icon: LucideIcon;
  group: KindGroup;
}

export const KIND_META: Record<NodeKind, KindMeta> = {
  internet: { label: '外网出口', short: 'WAN', color: '#7FB3E8', icon: Globe2, group: 'edge' },
  router: { label: '路由', short: 'ROUTER', color: '#F2A93B', icon: Router, group: 'edge' },
  switch: { label: '交换机', short: 'SWITCH', color: '#A3B58A', icon: Network, group: 'edge' },
  ap: { label: '无线 AP', short: 'AP', color: '#63D3C2', icon: Wifi, group: 'edge' },
  host: { label: 'PVE 主机', short: 'HOST', color: '#E8A13C', icon: Server, group: 'virtual' },
  vm: { label: '虚拟机', short: 'VM', color: '#A58BF2', icon: Boxes, group: 'virtual' },
  lxc: { label: 'LXC 容器', short: 'LXC', color: '#6FC9B8', icon: Container, group: 'virtual' },
  nas: { label: '存储 NAS', short: 'NAS', color: '#E4C36A', icon: HardDrive, group: 'virtual' },
  dockerGroup: { label: 'Docker 分组', short: 'STACK', color: '#7AD78D', icon: Layers, group: 'container' },
  docker: { label: 'Docker 容器', short: 'DOCKER', color: '#8FA3C9', icon: Box, group: 'container' },
  device: { label: '网络设备', short: 'DEVICE', color: '#9AA5A0', icon: Cpu, group: 'edge' },
  service: { label: '服务', short: 'SVC', color: '#63D3C2', icon: ServerCog, group: 'container' },
};

export const KIND_OPTIONS: Array<{ value: NodeKind; label: string }> = (
  Object.keys(KIND_META) as NodeKind[]
).map((kind) => ({ value: kind, label: KIND_META[kind].label }));

export const STATUS_LABELS: Record<string, string> = {
  online: '在线',
  offline: '离线',
  unknown: '待确认',
};

export function kindMeta(kind: NodeKind): KindMeta {
  return KIND_META[kind] ?? KIND_META.device;
}
