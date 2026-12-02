import type { TopoEdge, TopoNode } from '../../shared/types';
import type { RoutePoint } from './routeEdges';
import type { RackViewBand } from './rackView';

const NODE_WIDTH = 178;
const NODE_HEIGHT = 96;
/** 机柜外侧走廊距离 */
const OUTER_LANE = 16;
/** 机柜顶部走廊距离 */
const TOP_CORRIDOR = 26;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function centerOf(rect: Rect): RoutePoint {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function bandCenterX(band: RackViewBand): number {
  return band.x + band.width / 2;
}

function findBand(rect: Rect, bands: RackViewBand[]): RackViewBand | undefined {
  const center = centerOf(rect);
  return bands.find(
    (band) =>
      center.x >= band.x &&
      center.x <= band.x + band.width &&
      center.y >= band.y &&
      center.y <= band.y + band.height,
  );
}

/**
 * 机柜视图专用布线：
 * - 同机柜相邻设备：从卡片底部/顶部直连，只走卡片间隙；
 * - 同机柜跨设备：绕到机柜外侧走廊，避免穿过卡片与标题文字；
 * - 跨机柜：沿机柜外侧上行，经机柜顶部走廊水平穿过，再下行进入目标机柜。
 * 不同连线按序号分配走廊高度，避免完全重合。
 */
export function routeRackEdges(
  nodes: TopoNode[],
  edges: TopoEdge[],
  bands: RackViewBand[],
): Record<string, RoutePoint[]> {
  const rects = new Map<string, Rect>();
  nodes.forEach((node) => {
    rects.set(node.id, {
      x: node.position.x,
      y: node.position.y,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    });
  });
  if (!rects.size || !bands.length) return {};

  const topBandY = Math.min(...bands.map((band) => band.y));
  const result: Record<string, RoutePoint[]> = {};
  let crossIndex = 0;
  let sameIndex = 0;

  for (const edge of edges) {
    const source = rects.get(edge.source);
    const target = rects.get(edge.target);
    if (!source || !target || edge.source === edge.target) continue;
    const sourceBand = findBand(source, bands);
    const targetBand = findBand(target, bands);
    const from = centerOf(source);
    const to = centerOf(target);

    if (sourceBand && targetBand && sourceBand.id === targetBand.id) {
      const between = nodes.some((node) => {
        if (node.id === edge.source || node.id === edge.target) return false;
        const rect = rects.get(node.id);
        if (!rect) return false;
        const nodeBand = findBand(rect, bands);
        if (nodeBand?.id !== sourceBand.id) return false;
        const overlapX = rect.x < from.x + 1 && rect.x + rect.width > from.x - 1;
        const low = Math.min(from.y, to.y);
        const high = Math.max(from.y, to.y);
        const centerY = rect.y + rect.height / 2;
        return overlapX && centerY > low && centerY < high;
      });

      if (!between && Math.abs(from.x - to.x) < 2) {
        const points: RoutePoint[] = [
          { x: from.x, y: from.y < to.y ? source.y + source.height : source.y },
          { x: to.x, y: from.y < to.y ? target.y : target.y + target.height },
        ];
        result[edge.id] = points;
        continue;
      }

      const laneX = sourceBand.x - OUTER_LANE - (sameIndex % 4) * 8;
      sameIndex += 1;
      result[edge.id] = [
        { x: source.x, y: from.y },
        { x: laneX, y: from.y },
        { x: laneX, y: to.y },
        { x: target.x, y: to.y },
      ];
      continue;
    }

    const targetToRight = targetBand && sourceBand
      ? bandCenterX(targetBand) > bandCenterX(sourceBand)
      : to.x > from.x;
    const laneShift = (crossIndex % 4) * 9;
    crossIndex += 1;

    const sourceLaneX = sourceBand
      ? (targetToRight ? sourceBand.x + sourceBand.width + OUTER_LANE : sourceBand.x - OUTER_LANE) +
        (targetToRight ? laneShift : -laneShift)
      : (targetToRight ? source.x + source.width + OUTER_LANE + laneShift : source.x - OUTER_LANE - laneShift);
    const targetLaneX = targetBand
      ? (targetToRight ? targetBand.x - OUTER_LANE : targetBand.x + targetBand.width + OUTER_LANE) +
        (targetToRight ? -laneShift : laneShift)
      : (targetToRight ? target.x - OUTER_LANE - laneShift : target.x + target.width + OUTER_LANE + laneShift);
    const corridorY = topBandY - TOP_CORRIDOR - laneShift;

    result[edge.id] = [
      {
        x: targetToRight ? source.x + source.width : source.x,
        y: from.y,
      },
      { x: sourceLaneX, y: from.y },
      { x: sourceLaneX, y: corridorY },
      { x: targetLaneX, y: corridorY },
      { x: targetLaneX, y: to.y },
      {
        x: targetToRight ? target.x : target.x + target.width,
        y: to.y,
      },
    ];
  }

  return result;
}
