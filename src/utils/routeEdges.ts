import type { TopoEdge, TopoNode } from '../../shared/types';

export interface RoutePoint {
  x: number;
  y: number;
}

/** 节点卡片尺寸（与 DeviceNode 保持一致，用于避障） */
const NODE_WIDTH = 178;
const NODE_HEIGHT = 96;
const CELL = 20;
const PADDING = 80;
const NODE_MARGIN = 2;
/** 转向成本（按格数计），越大越倾向长直段、少拐弯 */
const TURN_COST = 28;
/** 已占用通道成本：越高越倾向各走各的车道，减少多条分支完全重合 */
const USAGE_COST = 8;
const MAX_POPS = 140000;

type Side = 'top' | 'right' | 'bottom' | 'left';

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Plan {
  edge: TopoEdge;
  sourceSide: Side;
  targetSide: Side;
  start: RoutePoint;
  end: RoutePoint;
}

function centerOf(rect: Rect): RoutePoint {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function rangesOverlap(a1: number, a2: number, b1: number, b2: number): boolean {
  return Math.min(a2, b2) - Math.max(a1, b1) > 0.5;
}

function chooseSides(source: Rect, target: Rect): { source: Side; target: Side } {
  const from = centerOf(source);
  const to = centerOf(target);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  // 自上而下的链路优先走上下边，避免大面积横穿
  if (dy > 24) return { source: 'bottom', target: 'top' };
  if (dy < -24) {
    if (Math.abs(dx) > 120) {
      return dx >= 0
        ? { source: 'right', target: 'left' }
        : { source: 'left', target: 'right' };
    }
    return { source: 'top', target: 'bottom' };
  }
  return dx >= 0
    ? { source: 'right', target: 'left' }
    : { source: 'left', target: 'right' };
}

function alignToGrid(value: number, origin: number): number {
  return origin + Math.round((value - origin) / CELL) * CELL;
}

/**
 * 锚点统一取边的中点并对齐网格：
 * 同一侧的所有连线共用同一主干出口，不再为每条边分散锚点，
 * 避免卡片边缘出现一排细碎折线。
 */
function gridAnchor(rect: Rect, side: Side, minX: number, minY: number): RoutePoint {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  if (side === 'top') return { x: alignToGrid(cx, minX), y: rect.y };
  if (side === 'bottom') return { x: alignToGrid(cx, minX), y: rect.y + rect.height };
  if (side === 'left') return { x: rect.x, y: alignToGrid(cy, minY) };
  return { x: rect.x + rect.width, y: alignToGrid(cy, minY) };
}

interface AnchorSlot {
  plan: Plan;
  role: 'start' | 'end';
  other: number;
}

/**
 * 同一节点同一侧的多条连线按另一端坐标排序后分道：
 * 每条分支占据各自的车道（20px 网格），避免全部挤在卡片中点重合，
 * 交汇后也能根据车道连续追踪走向。
 */
function distributeAnchors(
  plans: Plan[],
  rects: Map<string, Rect>,
  minX: number,
  minY: number,
) {
  const groups = new Map<
    string,
    { rect: Rect; side: Side; horizontal: boolean; slots: AnchorSlot[] }
  >();

  const register = (
    nodeId: string,
    side: Side,
    slot: AnchorSlot,
  ) => {
    const key = `${nodeId}:${side}`;
    let group = groups.get(key);
    if (!group) {
      const rect = rects.get(nodeId);
      if (!rect) return;
      group = {
        rect,
        side,
        horizontal: side === 'top' || side === 'bottom',
        slots: [],
      };
      groups.set(key, group);
    }
    group.slots.push(slot);
  };

  plans.forEach((plan) => {
    const sourceRect = rects.get(plan.edge.source) as Rect;
    const targetRect = rects.get(plan.edge.target) as Rect;
    const sourceCenter = centerOf(sourceRect);
    const targetCenter = centerOf(targetRect);
    register(plan.edge.source, plan.sourceSide, {
      plan,
      role: 'start',
      other:
        plan.sourceSide === 'top' || plan.sourceSide === 'bottom'
          ? targetCenter.x
          : targetCenter.y,
    });
    register(plan.edge.target, plan.targetSide, {
      plan,
      role: 'end',
      other:
        plan.targetSide === 'top' || plan.targetSide === 'bottom'
          ? sourceCenter.x
          : sourceCenter.y,
    });
  });

  groups.forEach((group) => {
    const { rect, side, horizontal, slots } = group;
    slots.sort((a, b) => a.other - b.other);
    const base = gridAnchor(rect, side, minX, minY);
    // 卡片半侧预留 24px，避免锚点贴到圆角与端口
    const limit = horizontal ? rect.width / 2 - 24 : rect.height / 2 - 22;
    slots.forEach((slot, index) => {
      const raw = (index - (slots.length - 1) / 2) * CELL;
      const offset = Math.max(-limit, Math.min(limit, Math.round(raw / CELL) * CELL));
      const point: RoutePoint = horizontal
        ? { x: base.x + offset, y: base.y }
        : { x: base.x, y: base.y + offset };
      if (slot.role === 'start') slot.plan.start = point;
      else slot.plan.end = point;
    });
  });
}

/** 正交线段是否穿过（外扩 margin 后的）节点矩形 */
function segmentHitsRect(a: RoutePoint, b: RoutePoint, rect: Rect, margin: number): boolean {
  const left = rect.x - margin;
  const right = rect.x + rect.width + margin;
  const top = rect.y - margin;
  const bottom = rect.y + rect.height + margin;
  return (
    Math.max(a.x, b.x) > left &&
    Math.min(a.x, b.x) < right &&
    Math.max(a.y, b.y) > top &&
    Math.min(a.y, b.y) < bottom
  );
}

interface BundleResult {
  paths: Record<string, RoutePoint[]>;
  bundled: Set<string>;
}

/**
 * 树形总线合流：
 * 同一父节点朝下的多条分支共用一根竖直主干和一条横向总线，
 * 横向段允许完全重叠（视觉上是一条线），每个子节点的落线独立错开，
 * 只在总线无法避开节点时回退给 A*。
 */
function bundleTreeBranches(
  plans: Plan[],
  rects: Map<string, Rect>,
  minX: number,
  minY: number,
): BundleResult {
  const groups = new Map<string, Plan[]>();
  for (const plan of plans) {
    if (plan.sourceSide !== 'bottom' || plan.targetSide !== 'top') continue;
    const sourceRect = rects.get(plan.edge.source);
    const targetRect = rects.get(plan.edge.target);
    if (!sourceRect || !targetRect) continue;
    if (targetRect.y <= sourceRect.y + sourceRect.height + CELL * 3) continue;
    const list = groups.get(plan.edge.source);
    if (list) list.push(plan);
    else groups.set(plan.edge.source, [plan]);
  }

  const paths: Record<string, RoutePoint[]> = {};
  const bundled = new Set<string>();

  /** 横向总线车道：不同父节点不能落在同一水平线上 */
  const busLanes: Array<{ y: number; x1: number; x2: number }> = [];
  /** 竖直主干车道：不同父节点不能共用同一段竖线 */
  const trunkLanes: Array<{ x: number; y1: number; y2: number }> = [];

  const entries = [...groups.entries()]
    .filter(([, group]) => group.length > 1)
    .sort(([, a], [, b]) => {
      const ra = rects.get(a[0].edge.source) as Rect;
      const rb = rects.get(b[0].edge.source) as Rect;
      return ra.y - rb.y || ra.x - rb.x;
    });

  entries.forEach(([sourceId, group]) => {
    const sourceRect = rects.get(sourceId) as Rect;
    const trunkY = sourceRect.y + sourceRect.height;
    let minTop = Infinity;
    group.forEach((plan) => {
      minTop = Math.min(minTop, (rects.get(plan.edge.target) as Rect).y);
    });
    const low = trunkY + CELL * 2;
    const high = minTop - CELL;
    if (high <= low) return;

    const mid = (low + high) / 2;
    const baseY = alignToGrid(mid, minY);
    const busCandidates = [baseY];
    for (let step = 1; step <= 12; step += 1) {
      const up = baseY - step * CELL;
      const down = baseY + step * CELL;
      if (up >= low) busCandidates.push(up);
      if (down <= high) busCandidates.push(down);
    }
    busCandidates.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));

    const center = sourceRect.x + sourceRect.width / 2;
    const limit = sourceRect.width / 2 - 24;
    const offsets = [0, CELL, -CELL, CELL * 2, -CELL * 2, CELL * 3, -CELL * 3];
    const trunkCandidates = offsets
      .map((offset) => alignToGrid(center + offset, minX))
      .filter((x) => Math.abs(x - center) <= limit);

    interface TrunkOption {
      x: number;
      entryY: number;
      /** 侧向主干：先横向绕到分组行外侧，再向下穿过空档 */
      side: boolean;
    }

    const trunkOptions: TrunkOption[] = trunkCandidates.map((x) => ({
      x,
      entryY: trunkY,
      side: false,
    }));
    for (let step = 0; step <= 14; step += 1) {
      const gap = sourceRect.width + 24 + step * CELL;
      const rightX = alignToGrid(sourceRect.x + sourceRect.width + gap, minX);
      const leftX = alignToGrid(sourceRect.x - gap, minX);
      if (rightX >= sourceRect.x + sourceRect.width + 20) {
        trunkOptions.push({ x: rightX, entryY: trunkY + CELL, side: true });
      }
      if (leftX <= sourceRect.x - 20) {
        trunkOptions.push({ x: leftX, entryY: trunkY + CELL, side: true });
      }
    }

    const sorted = [...group].sort((a, b) => a.end.x - b.end.x);

    const planDrops = (busY: number) => {
      const used = new Set<number>();
      const assignments: Array<{ plan: Plan; dropX: number; targetTop: number }> = [];
      for (const plan of sorted) {
        const targetRect = rects.get(plan.edge.target) as Rect;
        const minDrop = targetRect.x + 20;
        const maxDrop = targetRect.x + targetRect.width - 20;
        let dropX = Math.max(minDrop, Math.min(maxDrop, alignToGrid(plan.end.x, minX)));
        let guard = 0;
        while (used.has(dropX) && guard < 10) {
          if (dropX + CELL <= maxDrop) dropX += CELL;
          else dropX -= CELL;
          guard += 1;
        }
        if (used.has(dropX) || dropX < minDrop || dropX > maxDrop) return null;

        const dropStart: RoutePoint = { x: dropX, y: busY };
        const dropEnd: RoutePoint = { x: dropX, y: targetRect.y };
        let blockedDrop = false;
        for (const [id, rect] of rects) {
          if (id === plan.edge.source || id === plan.edge.target) continue;
          if (segmentHitsRect(dropStart, dropEnd, rect, NODE_MARGIN)) {
            blockedDrop = true;
            break;
          }
        }
        if (blockedDrop) return null;
        used.add(dropX);
        assignments.push({ plan, dropX, targetTop: targetRect.y });
      }
      return assignments;
    };

    let committed = false;
    for (const busY of busCandidates) {
      if (committed) break;
      for (const trunk of trunkOptions) {
        const trunkX = trunk.x;
        if (busY <= trunk.entryY + 0.5) continue;

        // 侧向主干需要一段横向引出线，先确认它不穿过同一行的其他卡片
        if (trunk.side) {
          const jogStart: RoutePoint = { x: center, y: trunk.entryY };
          const jogEnd: RoutePoint = { x: trunkX, y: trunk.entryY };
          let jogBlocked = false;
          for (const [id, rect] of rects) {
            if (id === sourceId) continue;
            if (segmentHitsRect(jogStart, jogEnd, rect, NODE_MARGIN)) {
              jogBlocked = true;
              break;
            }
          }
          if (jogBlocked) continue;
        }

        const trunkStart: RoutePoint = { x: trunkX, y: trunk.entryY };
        const trunkEnd: RoutePoint = { x: trunkX, y: busY };

        // 主干不能和其他父节点已使用的竖线重叠
        if (
          trunkLanes.some(
            (lane) =>
              Math.abs(lane.x - trunkX) < 0.5 &&
              rangesOverlap(lane.y1, lane.y2, trunkStart.y, trunkEnd.y),
          )
        ) {
          continue;
        }

        let blocked = false;
        for (const [id, rect] of rects) {
          if (id === sourceId) continue;
          if (segmentHitsRect(trunkStart, trunkEnd, rect, NODE_MARGIN)) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        const assignments = planDrops(busY);
        if (!assignments) continue;

        const dropXs = assignments.map((item) => item.dropX);
        const spanX1 = Math.min(trunkX, ...dropXs);
        const spanX2 = Math.max(trunkX, ...dropXs);

        // 不同父节点的横向总线不能落在同一条水平线上
        if (
          busLanes.some(
            (lane) =>
              Math.abs(lane.y - busY) < 0.5 &&
              rangesOverlap(lane.x1, lane.x2, spanX1, spanX2),
          )
        ) {
          continue;
        }

        let busBlocked = false;
        for (const { dropX } of assignments) {
          const busStart: RoutePoint = { x: trunkX, y: busY };
          const busEnd: RoutePoint = { x: dropX, y: busY };
          for (const [id, rect] of rects) {
            if (id === sourceId) continue;
            if (segmentHitsRect(busStart, busEnd, rect, NODE_MARGIN)) {
              busBlocked = true;
              break;
            }
          }
          if (busBlocked) break;
        }
        if (busBlocked) continue;

        const prefix: RoutePoint[] = trunk.side
          ? [
              { x: center, y: trunkY },
              { x: center, y: trunk.entryY },
              { x: trunkX, y: trunk.entryY },
            ]
          : [{ x: trunkX, y: trunkY }];

        assignments.forEach(({ plan, dropX, targetTop }) => {
          paths[plan.edge.id] = simplify([
            ...prefix,
            { x: trunkX, y: busY },
            { x: dropX, y: busY },
            { x: dropX, y: targetTop },
          ]);
          bundled.add(plan.edge.id);
        });
        busLanes.push({ y: busY, x1: spanX1, x2: spanX2 });
        trunkLanes.push({ x: trunkX, y1: trunk.entryY, y2: busY });
        committed = true;
        break;
      }
    }
  });

  return { paths, bundled };
}

class MinHeap {
  private f: number[] = [];
  private s: number[] = [];

  get size(): number {
    return this.s.length;
  }

  push(f: number, s: number) {
    let index = this.s.length;
    this.f.push(f);
    this.s.push(s);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.f[parent] <= this.f[index]) break;
      [this.f[parent], this.f[index]] = [this.f[index], this.f[parent]];
      [this.s[parent], this.s[index]] = [this.s[index], this.s[parent]];
      index = parent;
    }
  }

  pop(): number {
    const top = this.s[0];
    const lastF = this.f.pop() as number;
    const lastS = this.s.pop() as number;
    if (this.s.length) {
      this.f[0] = lastF;
      this.s[0] = lastS;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.s.length && this.f[left] < this.f[smallest]) smallest = left;
        if (right < this.s.length && this.f[right] < this.f[smallest]) smallest = right;
        if (smallest === index) break;
        [this.f[smallest], this.f[index]] = [this.f[index], this.f[smallest]];
        [this.s[smallest], this.s[index]] = [this.s[index], this.s[smallest]];
        index = smallest;
      }
    }
    return top;
  }
}

function simplify(points: RoutePoint[]): RoutePoint[] {
  const deduped: RoutePoint[] = [];
  for (const point of points) {
    const last = deduped[deduped.length - 1];
    if (last && Math.abs(last.x - point.x) < 0.5 && Math.abs(last.y - point.y) < 0.5) continue;
    deduped.push(point);
  }
  const result: RoutePoint[] = [];
  for (let i = 0; i < deduped.length; i += 1) {
    const prev = result[result.length - 1];
    const current = deduped[i];
    const next = deduped[i + 1];
    if (prev && next) {
      const sameX = Math.abs(prev.x - current.x) < 0.5 && Math.abs(current.x - next.x) < 0.5;
      const sameY = Math.abs(prev.y - current.y) < 0.5 && Math.abs(current.y - next.y) < 0.5;
      if (sameX || sameY) continue;
    }
    result.push(current);
  }
  return result;
}

/** 基于网格 A* 的正交布线：避开节点矩形，并轻度惩罚已占用通道 */
export function routeEdges(
  nodes: TopoNode[],
  edges: TopoEdge[],
): Record<string, RoutePoint[]> {
  if (nodes.length < 2) return {};

  const rects = new Map<string, Rect>();
  nodes.forEach((node) => {
    rects.set(node.id, {
      x: node.position.x,
      y: node.position.y,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    });
  });

  const plans: Plan[] = [];
  for (const edge of edges) {
    const sourceRect = rects.get(edge.source);
    const targetRect = rects.get(edge.target);
    if (!sourceRect || !targetRect || edge.source === edge.target) continue;
    const sides = chooseSides(sourceRect, targetRect);
    plans.push({
      edge,
      sourceSide: sides.source,
      targetSide: sides.target,
      start: { x: 0, y: 0 },
      end: { x: 0, y: 0 },
    });
  }
  if (!plans.length) return {};

  const allRects = [...rects.values()];
  const minX = Math.min(...allRects.map((rect) => rect.x)) - PADDING;
  const minY = Math.min(...allRects.map((rect) => rect.y)) - PADDING;
  const maxX = Math.max(...allRects.map((rect) => rect.x + rect.width)) + PADDING;
  const maxY = Math.max(...allRects.map((rect) => rect.y + rect.height)) + PADDING;
  const cols = Math.max(2, Math.ceil((maxX - minX) / CELL) + 1);
  const rows = Math.max(2, Math.ceil((maxY - minY) / CELL) + 1);
  const blocked = new Uint8Array(cols * rows);

  rects.forEach((rect) => {
    const left = rect.x - NODE_MARGIN;
    const right = rect.x + rect.width + NODE_MARGIN;
    const top = rect.y - NODE_MARGIN;
    const bottom = rect.y + rect.height + NODE_MARGIN;
    const startCol = Math.max(0, Math.floor((left - minX) / CELL));
    const endCol = Math.min(cols - 1, Math.ceil((right - minX) / CELL));
    const startRow = Math.max(0, Math.floor((top - minY) / CELL));
    const endRow = Math.min(rows - 1, Math.ceil((bottom - minY) / CELL));
    for (let row = startRow; row <= endRow; row += 1) {
      for (let col = startCol; col <= endCol; col += 1) {
        const cx = minX + col * CELL;
        const cy = minY + row * CELL;
        if (cx > left && cx < right && cy > top && cy < bottom) {
          blocked[row * cols + col] = 1;
        }
      }
    }
  });

  distributeAnchors(plans, rects, minX, minY);

  const toCol = (x: number) => Math.min(cols - 1, Math.max(0, Math.round((x - minX) / CELL)));
  const toRow = (y: number) => Math.min(rows - 1, Math.max(0, Math.round((y - minY) / CELL)));
  const outward = (side: Side): [number, number] => {
    if (side === 'top') return [0, -1];
    if (side === 'bottom') return [0, 1];
    if (side === 'left') return [-1, 0];
    return [1, 0];
  };

  const usage = new Uint16Array(cols * rows);
  const result: Record<string, RoutePoint[]> = {};

  // 先合流树形分支，剩余分支再交给 A*
  const { paths: bundledPaths, bundled } = bundleTreeBranches(plans, rects, minX, minY);
  Object.assign(result, bundledPaths);

  const cellPoint = (cell: number): RoutePoint => ({
    x: minX + (cell % cols) * CELL,
    y: minY + Math.floor(cell / cols) * CELL,
  });

  // 从锚点外侧找最近的可通行格，优先沿出射方向
  const nearestFreeCell = (point: RoutePoint, side: Side): number => {
    const [ox, oy] = outward(side);
    const baseCol = toCol(point.x);
    const baseRow = toRow(point.y);
    let best = baseRow * cols + baseCol;
    let bestScore = Infinity;
    for (let radius = 0; radius <= 10; radius += 1) {
      for (let dr = -radius; dr <= radius; dr += 1) {
        for (let dc = -radius; dc <= radius; dc += 1) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue;
          const col = baseCol + dc;
          const row = baseRow + dr;
          if (col < 0 || row < 0 || col >= cols || row >= rows) continue;
          const cell = row * cols + col;
          if (blocked[cell]) continue;
          const outwardSteps = dc * ox + dr * oy;
          const score = Math.abs(dc) + Math.abs(dr) - outwardSteps * 0.4;
          if (score < bestScore) {
            bestScore = score;
            best = cell;
          }
        }
      }
      if (bestScore < Infinity) break;
    }
    return best;
  };

  const search = (startCell: number, goalCell: number): number[] | null => {
    const stateCount = cols * rows * 4;
    const gScore = new Float32Array(stateCount).fill(Infinity);
    const cameFrom = new Int32Array(stateCount).fill(-1);
    const heap = new MinHeap();
    const goalCol = goalCell % cols;
    const goalRow = Math.floor(goalCell / cols);
    const heuristic = (cell: number) =>
      Math.abs((cell % cols) - goalCol) + Math.abs(Math.floor(cell / cols) - goalRow);

    for (let dir = 0; dir < 4; dir += 1) {
      const state = startCell * 4 + dir;
      gScore[state] = 0;
      heap.push(heuristic(startCell), state);
    }

    let pops = 0;
    while (heap.size) {
      const state = heap.pop();
      pops += 1;
      if (pops > MAX_POPS) return null;
      const cell = Math.floor(state / 4);
      const dir = state % 4;
      if (cell === goalCell) {
        const path: number[] = [];
        let current = state;
        while (current !== -1) {
          path.push(Math.floor(current / 4));
          current = cameFrom[current];
        }
        return path.reverse();
      }

      const col = cell % cols;
      const row = Math.floor(cell / cols);
      const moves: Array<[number, number, number]> = [
        [0, -1, 0],
        [1, 0, 1],
        [0, 1, 2],
        [-1, 0, 3],
      ];
      for (const [dc, dr, nextDir] of moves) {
        const nextCol = col + dc;
        const nextRow = row + dr;
        if (nextCol < 0 || nextRow < 0 || nextCol >= cols || nextRow >= rows) continue;
        const nextCell = nextRow * cols + nextCol;
        if (blocked[nextCell] && nextCell !== goalCell) continue;
        const step = 1 + usage[nextCell] * USAGE_COST + (nextDir === dir ? 0 : TURN_COST);
        const nextState = nextCell * 4 + nextDir;
        const tentative = gScore[state] + step;
        if (tentative >= gScore[nextState]) continue;
        gScore[nextState] = tentative;
        cameFrom[nextState] = state;
        heap.push(tentative + heuristic(nextCell), nextState);
      }
    }
    return null;
  };

  for (const plan of plans) {
    if (bundled.has(plan.edge.id)) continue;
    // 锚点外移一格作为出入口，保证第一段垂直于卡片、与网格对齐
    const portal = (point: RoutePoint, side: Side): RoutePoint => {
      if (side === 'top') return { x: point.x, y: point.y - CELL };
      if (side === 'bottom') return { x: point.x, y: point.y + CELL };
      if (side === 'left') return { x: point.x - CELL, y: point.y };
      return { x: point.x + CELL, y: point.y };
    };

    const startPortal = portal(plan.start, plan.sourceSide);
    const endPortal = portal(plan.end, plan.targetSide);
    const startCell = nearestFreeCell(startPortal, plan.sourceSide);
    const goalCell = nearestFreeCell(endPortal, plan.targetSide);

    const cells = startCell === goalCell ? [startCell] : search(startCell, goalCell);
    let points: RoutePoint[];

    if (!cells) {
      const midY = (startPortal.y + endPortal.y) / 2;
      const midX = (startPortal.x + endPortal.x) / 2;
      const vertical = plan.sourceSide === 'top' || plan.sourceSide === 'bottom';
      points = vertical
        ? [
            plan.start,
            startPortal,
            { x: startPortal.x, y: midY },
            { x: endPortal.x, y: midY },
            endPortal,
            plan.end,
          ]
        : [
            plan.start,
            startPortal,
            { x: midX, y: startPortal.y },
            { x: midX, y: endPortal.y },
            endPortal,
            plan.end,
          ];
    } else {
      const cellPoints = cells.map(cellPoint);
      const path: RoutePoint[] = [plan.start, startPortal];
      const first = cellPoints[0];
      if (first) {
        const verticalSide = plan.sourceSide === 'top' || plan.sourceSide === 'bottom';
        path.push(
          verticalSide
            ? { x: startPortal.x, y: first.y }
            : { x: first.x, y: startPortal.y },
        );
      }
      path.push(...cellPoints);
      const last = cellPoints[cellPoints.length - 1];
      if (last) {
        const verticalSide = plan.targetSide === 'top' || plan.targetSide === 'bottom';
        path.push(
          verticalSide
            ? { x: last.x, y: endPortal.y }
            : { x: endPortal.x, y: last.y },
        );
      }
      path.push(endPortal, plan.end);
      points = path;
      const used = new Set<number>();
      cells.forEach((cell) => used.add(cell));
      used.forEach((cell) => {
        usage[cell] = Math.min(65535, usage[cell] + 1);
      });
    }

    result[plan.edge.id] = simplify(points);
  }

  return result;
}

const routeCache = new Map<string, Record<string, RoutePoint[]>>();
const CACHE_LIMIT = 4;

/**
 * 带缓存的布线：布局与边集合未变化时直接复用，
 * 避免切换页面 / 逻辑视图与机柜视图来回切换时重复跑 A*。
 */
/**
 * 找出共用同一段线（同向、共线且区间重叠）的连线集合。
 * 悬停任意一条时，可以同时高亮视觉上重叠的全部连线。
 */
export function findOverlapGroups(
  routes: Record<string, RoutePoint[]>,
): Record<string, string[]> {
  const ids = Object.keys(routes).filter((id) => (routes[id]?.length ?? 0) > 1);
  const parent = new Map<string, string>();
  ids.forEach((id) => parent.set(id, id));

  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root) as string;
    let current = id;
    while (parent.get(current) !== root) {
      const next = parent.get(current) as string;
      parent.set(current, root);
      current = next;
    }
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  interface Interval {
    id: string;
    a: number;
    b: number;
  }
  const buckets = new Map<string, Interval[]>();
  const push = (key: string, id: string, a: number, b: number) => {
    const list = buckets.get(key);
    const item = { id, a: Math.min(a, b), b: Math.max(a, b) };
    if (list) list.push(item);
    else buckets.set(key, [item]);
  };

  ids.forEach((id) => {
    const points = routes[id];
    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1];
      const to = points[index];
      if (Math.abs(from.y - to.y) < 0.5) {
        if (Math.abs(from.x - to.x) < 0.5) continue;
        push(`h:${Math.round(from.y)}`, id, from.x, to.x);
      } else if (Math.abs(from.x - to.x) < 0.5) {
        push(`v:${Math.round(from.x)}`, id, from.y, to.y);
      }
    }
  });

  buckets.forEach((list) => {
    list.sort((a, b) => a.a - b.a);
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        if (list[j].a >= list[i].b - 1) break;
        if (list[i].id !== list[j].id) union(list[i].id, list[j].id);
      }
    }
  });

  const groups: Record<string, string[]> = {};
  ids.forEach((id) => {
    const root = find(id);
    const list = groups[root];
    if (list) list.push(id);
    else groups[root] = [id];
  });

  const result: Record<string, string[]> = {};
  ids.forEach((id) => {
    result[id] = groups[find(id)];
  });
  return result;
}

/**
 * 横向分栏布线（树形总线旋转 90°）：
 * 父节点右侧中点 → 共用横向主干 → 父节点独占的竖直总线 → 子节点左侧中点。
 * 不同父节点的竖直总线在 y 区间重叠时，必须换到不同的 x 车道，避免共线重叠。
 */
export function routeColumnEdges(
  nodes: TopoNode[],
  edges: TopoEdge[],
): Record<string, RoutePoint[]> {
  if (nodes.length < 2) return {};

  const rects = new Map<string, Rect>();
  nodes.forEach((node) => {
    rects.set(node.id, {
      x: node.position.x,
      y: node.position.y,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    });
  });

  interface Target {
    edge: TopoEdge;
    rect: Rect;
    y: number;
  }

  const groups = new Map<string, Target[]>();
  for (const edge of edges) {
    if (edge.source === edge.target) continue;
    const source = rects.get(edge.source);
    const target = rects.get(edge.target);
    if (!source || !target) continue;
    // 仅处理自左向右的链路，反向 / 同列连线保留浮动样式
    if (target.x < source.x + source.width + CELL * 2) continue;
    const item: Target = { edge, rect: target, y: target.y + target.height / 2 };
    const list = groups.get(edge.source);
    if (list) list.push(item);
    else groups.set(edge.source, [item]);
  }

  /** 已占用的竖直总线车道，y 区间重叠时不允许同 x */
  const lanes: Array<{ x: number; y1: number; y2: number }> = [];
  const result: Record<string, RoutePoint[]> = {};

  groups.forEach((items, sourceId) => {
    const source = rects.get(sourceId) as Rect;
    const startX = source.x + source.width;
    const startY = source.y + source.height / 2;
    const minChildLeft = Math.min(...items.map((item) => item.rect.x));
    const y1 = Math.min(startY, ...items.map((item) => item.y));
    const y2 = Math.max(startY, ...items.map((item) => item.y));
    const limit = minChildLeft - 12;

    let busX: number | null = null;
    for (let step = 0; step < 8; step += 1) {
      const candidate = alignToGrid(startX + CELL + step * CELL, 0);
      if (candidate >= limit) break;
      if (
        lanes.some(
          (lane) =>
            Math.abs(lane.x - candidate) < 0.5 &&
            rangesOverlap(lane.y1, lane.y2, y1, y2),
        )
      ) {
        continue;
      }
      // 竖直总线不能穿过其他卡片
      let blocked = false;
      for (const [id, rect] of rects) {
        if (id === sourceId) continue;
        if (
          segmentHitsRect(
            { x: candidate, y: y1 },
            { x: candidate, y: y2 },
            rect,
            NODE_MARGIN,
          )
        ) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      // 横向分支不能穿过中间列的卡片
      for (const item of items) {
        const from: RoutePoint = { x: candidate, y: item.y };
        const to: RoutePoint = { x: item.rect.x, y: item.y };
        for (const [id, rect] of rects) {
          if (id === sourceId || id === item.edge.target) continue;
          if (segmentHitsRect(from, to, rect, NODE_MARGIN)) {
            blocked = true;
            break;
          }
        }
        if (blocked) break;
      }
      if (blocked) continue;
      busX = candidate;
      break;
    }

    if (busX === null) return;
    lanes.push({ x: busX, y1, y2 });

    items.forEach(({ edge, rect, y }) => {
      const points = simplify([
        { x: startX, y: startY },
        { x: busX as number, y: startY },
        { x: busX as number, y },
        { x: rect.x, y },
      ]);
      if (points.length > 1) result[edge.id] = points;
    });
  });

  return result;
}

export function routeEdgesCached(
  nodes: TopoNode[],
  edges: TopoEdge[],
): Record<string, RoutePoint[]> {
  const key = [
    nodes
      .map((node) => `${node.id}@${Math.round(node.position.x)},${Math.round(node.position.y)}`)
      .join(';'),
    edges.map((edge) => `${edge.id}:${edge.source}>${edge.target}`).join(';'),
  ].join('#');
  const hit = routeCache.get(key);
  if (hit) {
    routeCache.delete(key);
    routeCache.set(key, hit);
    return hit;
  }
  const result = routeEdges(nodes, edges);
  routeCache.set(key, result);
  if (routeCache.size > CACHE_LIMIT) {
    const oldest = routeCache.keys().next().value;
    if (oldest) routeCache.delete(oldest);
  }
  return result;
}
