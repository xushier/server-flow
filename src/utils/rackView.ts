import type { Rack, Room, TopoNode } from '../../shared/types';
import { isRackable } from './racks';

const BAND_WIDTH = 244;
const BAND_GAP = 56;
const BAND_HEADER = 58;
const NODE_PITCH = 132;
const CARD_WIDTH = 178;
const ORIGIN_X = 40;
const ORIGIN_Y = 64;

export interface RackViewBand {
  id: string;
  rackId?: string;
  title: string;
  subtitle: string;
  count: number;
  used: number;
  heightU?: number;
  unassigned?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RackViewLayout {
  bands: RackViewBand[];
  nodes: Array<{ node: TopoNode; x: number; y: number }>;
  positions: Map<string, { x: number; y: number }>;
}

export function computeRackView(
  nodes: TopoNode[],
  racks: Rack[],
  rooms: Room[],
  offsets: Record<string, { x: number; y: number }> = {},
): RackViewLayout {
  const hardware = nodes.filter((node) => isRackable(node));
  const grouped = new Map<string, TopoNode[]>();
  const unassigned: TopoNode[] = [];

  for (const node of hardware) {
    const rackId = node.location?.rackId;
    if (!rackId || !racks.some((rack) => rack.id === rackId)) {
      unassigned.push(node);
      continue;
    }
    const list = grouped.get(rackId) ?? [];
    list.push(node);
    grouped.set(rackId, list);
  }

  const bands: RackViewBand[] = [];
  const placed: Array<{ node: TopoNode; x: number; y: number }> = [];

  const appendBand = (
    id: string,
    title: string,
    subtitle: string,
    list: TopoNode[],
    heightU: number | undefined,
    unassignedFlag: boolean,
    index: number,
    rackId?: string,
  ) => {
    const sorted = [...list].sort((a, b) => {
      const unitA = a.location?.rackUnit ?? 0;
      const unitB = b.location?.rackUnit ?? 0;
      return unitB - unitA || a.name.localeCompare(b.name);
    });
    const height = Math.max(260, BAND_HEADER + sorted.length * NODE_PITCH + 16);
    const offset = offsets[id] ?? { x: 0, y: 0 };
    const x = ORIGIN_X + index * (BAND_WIDTH + BAND_GAP) + offset.x;
    const y = ORIGIN_Y + offset.y;
    const used = sorted.reduce((total, node) => total + (node.location?.heightU ?? 1), 0);
    bands.push({
      id,
      rackId,
      title,
      subtitle,
      count: sorted.length,
      used,
      heightU,
      unassigned: unassignedFlag,
      x,
      y,
      width: BAND_WIDTH,
      height,
    });
    sorted.forEach((node, nodeIndex) => {
      placed.push({
        node,
        x: x + (BAND_WIDTH - CARD_WIDTH) / 2,
        y: y + BAND_HEADER + nodeIndex * NODE_PITCH,
      });
    });
  };

  let index = 0;
  for (const rack of racks) {
    const list = grouped.get(rack.id);
    if (!list?.length) continue;
    const room = rack.roomId ? rooms.find((item) => item.id === rack.roomId) : undefined;
    appendBand(
      `rack-band-${rack.id}`,
      rack.name,
      room ? `${room.name} · ${rack.heightU}U` : `未分配房间 · ${rack.heightU}U`,
      list,
      rack.heightU,
      false,
      index,
      rack.id,
    );
    index += 1;
  }

  if (unassigned.length) {
    appendBand(
      'rack-band-unassigned',
      '未上架硬件',
      '拖入机柜后可归位',
      unassigned,
      undefined,
      true,
      index,
    );
  }

  const positions = new Map(placed.map((item) => [item.node.id, { x: item.x, y: item.y }]));
  return { bands, nodes: placed, positions };
}
