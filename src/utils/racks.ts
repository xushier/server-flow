import { RACKABLE_KINDS } from '../../shared/types';
import type { NodeLocation, Rack, Room, TopoNode } from '../../shared/types';

export function isRackable(node: TopoNode): boolean {
  // 只有顶层物理硬件才能上架；虚拟机/容器通过宿主继承位置
  return !node.parentId && RACKABLE_KINDS.includes(node.kind);
}

/** 向上查找最近的有效位置，虚拟机/容器自动继承宿主 */
export function resolveNodeLocation(
  node: TopoNode,
  nodes: TopoNode[],
): { location: NodeLocation; source: TopoNode } | null {
  let current: TopoNode | undefined = node;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.location && (current.location.rackId || current.location.roomId)) {
      return { location: current.location, source: current };
    }
    current = current.parentId ? nodes.find((item) => item.id === current?.parentId) : undefined;
  }
  return null;
}

export function locationLabel(
  location: NodeLocation | null | undefined,
  rooms: Room[],
  racks: Rack[],
): string {
  if (!location) return '未设置位置';
  const rack = location.rackId ? racks.find((item) => item.id === location.rackId) : undefined;
  const roomId = location.roomId ?? rack?.roomId;
  const room = roomId ? rooms.find((item) => item.id === roomId) : undefined;
  const parts: string[] = [];
  if (room) parts.push(room.name);
  if (rack) parts.push(rack.name);
  if (location.rackUnit) {
    const end = location.rackUnit + (location.heightU ?? 1) - 1;
    parts.push(end > location.rackUnit ? `U${location.rackUnit}–U${end}` : `U${location.rackUnit}`);
  }
  return parts.join(' · ') || '未设置位置';
}

export function nodesInRack(nodes: TopoNode[], rackId: string, excludeId?: string): TopoNode[] {
  return nodes.filter(
    (node) => node.id !== excludeId && node.location?.rackId === rackId && isRackable(node),
  );
}

export function brokenUnits(nodes: TopoNode[], rackId: string, excludeId?: string): Set<number> {
  const used = new Set<number>();
  for (const node of nodesInRack(nodes, rackId, excludeId)) {
    const start = node.location?.rackUnit ?? 1;
    const height = node.location?.heightU ?? 1;
    for (let unit = start; unit < start + height; unit += 1) used.add(unit);
  }
  return used;
}

export function rackUsage(nodes: TopoNode[], rackId: string): number {
  return nodesInRack(nodes, rackId).reduce(
    (total, node) => total + (node.location?.heightU ?? 1),
    0,
  );
}

export function hasConflict(
  nodes: TopoNode[],
  rackId: string,
  unit: number,
  height: number,
  excludeId?: string,
): TopoNode | null {
  return (
    nodesInRack(nodes, rackId, excludeId).find((node) => {
      const otherUnit = node.location?.rackUnit ?? 1;
      const otherHeight = node.location?.heightU ?? 1;
      return unit <= otherUnit + otherHeight - 1 && otherUnit <= unit + height - 1;
    }) ?? null
  );
}

/** 从下往上找第一个能放下 heightU 的空位 */
export function findFreeUnit(
  nodes: TopoNode[],
  rack: Rack,
  heightU: number,
  excludeId?: string,
): number | null {
  for (let unit = 1; unit + heightU - 1 <= rack.heightU; unit += 1) {
    if (!hasConflict(nodes, rack.id, unit, heightU, excludeId)) return unit;
  }
  return null;
}
