import type { TopoEdge, TopoNode } from '../../shared/types';

export type LayoutMode = 'tree' | 'column' | 'force';

export const LAYOUT_OPTIONS: Array<{ value: LayoutMode; label: string; hint: string }> = [
  { value: 'tree', label: '树形分层', hint: '外网 → 路由 → 主机 → 虚拟机 → 容器' },
  { value: 'column', label: '横向分栏', hint: '按层级从左到右排成列' },
  { value: 'force', label: '力导向', hint: '按连接关系自然聚簇' },
];

const NODE_WIDTH = 178;
const NODE_HEIGHT = 96;

export interface LayoutPosition {
  x: number;
  y: number;
}

interface Link {
  source: string;
  target: string;
}

function buildLinks(nodes: TopoNode[], edges: TopoEdge[]): Link[] {
  const ids = new Set(nodes.map((node) => node.id));
  const seen = new Set<string>();
  const links: Link[] = [];

  const push = (source: string, target: string) => {
    if (!ids.has(source) || !ids.has(target) || source === target) return;
    const key = `${source}>${target}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ source, target });
  };

  edges.forEach((edge) => {
    if (edge.kind === 'proxy') return;
    push(edge.source, edge.target);
  });
  // 父子关系也作为布局约束，保证子级至少比父级深一层
  nodes.forEach((node) => {
    if (node.parentId) push(node.parentId, node.id);
  });

  return links;
}

/** Kahn 拓扑排序；遇到环时强制挑入度最小的节点出队，保证结果稳定 */
function topologicalOrder(nodes: TopoNode[], links: Link[]): string[] {
  const outgoing = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  nodes.forEach((node) => {
    outgoing.set(node.id, []);
    indegree.set(node.id, 0);
  });
  links.forEach((link) => {
    outgoing.get(link.source)?.push(link.target);
    indegree.set(link.target, (indegree.get(link.target) ?? 0) + 1);
  });

  const queue = nodes
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  const processed = new Set<string>();
  const order: string[] = [];

  while (order.length < nodes.length) {
    if (!queue.length) {
      const next = nodes
        .filter((node) => !processed.has(node.id))
        .sort((a, b) => (indegree.get(a.id) ?? 0) - (indegree.get(b.id) ?? 0))[0];
      if (!next) break;
      queue.push(next.id);
      indegree.set(next.id, 0);
    }
    const current = queue.shift() as string;
    if (processed.has(current)) continue;
    processed.add(current);
    order.push(current);
    for (const target of outgoing.get(current) ?? []) {
      const remaining = (indegree.get(target) ?? 1) - 1;
      indegree.set(target, remaining);
      if (remaining <= 0 && !processed.has(target)) queue.push(target);
    }
  }
  return order;
}

function computeDepths(nodes: TopoNode[], links: Link[]): Map<string, number> {
  const children = new Map<string, string[]>();
  links.forEach((link) => {
    const list = children.get(link.source);
    if (list) list.push(link.target);
    else children.set(link.source, [link.target]);
  });
  const depth = new Map<string, number>();
  nodes.forEach((node) => depth.set(node.id, 0));
  for (const id of topologicalOrder(nodes, links)) {
    const current = depth.get(id) ?? 0;
    for (const child of children.get(id) ?? []) {
      if ((depth.get(child) ?? 0) < current + 1) depth.set(child, current + 1);
    }
  }
  return depth;
}

function buildParents(links: Link[]): Map<string, string[]> {
  const parents = new Map<string, string[]>();
  links.forEach((link) => {
    const list = parents.get(link.target);
    if (list) list.push(link.source);
    else parents.set(link.target, [link.source]);
  });
  return parents;
}

function groupByLevel(nodes: TopoNode[], depth: Map<string, number>): Map<number, TopoNode[]> {
  const levels = new Map<number, TopoNode[]>();
  nodes.forEach((node) => {
    const level = depth.get(node.id) ?? 0;
    const list = levels.get(level);
    if (list) list.push(node);
    else levels.set(level, [node]);
  });
  return levels;
}

/** 横向分栏：层级作为列，自左向右展开，列内按父级重心排序 */
export function computeColumnLayout(
  nodes: TopoNode[],
  edges: TopoEdge[],
): Record<string, LayoutPosition> {
  const links = buildLinks(nodes, edges);
  const depth = computeDepths(nodes, links);
  const parents = buildParents(links);
  const levels = groupByLevel(nodes, depth);
  const orderedLevels = [...levels.keys()].sort((a, b) => a - b);
  const columns = orderedLevels.map((level) => levels.get(level) as TopoNode[]);

  const orderIndex = new Map<string, number>();
  const reindex = () => {
    columns.forEach((column) => {
      column.forEach((node, index) => orderIndex.set(node.id, index));
    });
  };
  reindex();

  const sortColumn = (column: TopoNode[]) => {
    column.sort((a, b) => {
      const barycenter = (node: TopoNode) => {
        const indices = (parents.get(node.id) ?? [])
          .map((id) => orderIndex.get(id))
          .filter((value): value is number => value !== undefined);
        return indices.length
          ? indices.reduce((sum, value) => sum + value, 0) / indices.length
          : orderIndex.get(node.id) ?? 0;
      };
      return barycenter(a) - barycenter(b);
    });
  };

  for (let pass = 0; pass < 3; pass += 1) {
    for (let index = 1; index < columns.length; index += 1) sortColumn(columns[index]);
    for (let index = columns.length - 2; index >= 0; index -= 1) sortColumn(columns[index]);
    reindex();
  }

  const stepX = NODE_WIDTH + 150;
  const stepY = NODE_HEIGHT + 32;
  const totalWidth = Math.max(1, columns.length - 1) * stepX + NODE_WIDTH;
  const result: Record<string, LayoutPosition> = {};
  columns.forEach((column, columnIndex) => {
    column.forEach((node, index) => {
      result[node.id] = {
        x: Math.round(columnIndex * stepX - totalWidth / 2),
        y: Math.round((index - (column.length - 1) / 2) * stepY),
      };
    });
  });
  return result;
}

/** 力导向：Fruchterman-Reingold 迭代 + AABB 碰撞分离，初始位置固定保证可复现 */
export function computeForceLayout(
  nodes: TopoNode[],
  edges: TopoEdge[],
): Record<string, LayoutPosition> {
  const count = nodes.length;
  if (!count) return {};
  const links = buildLinks(nodes, edges);
  const positions = nodes.map((node, index) => {
    const angle = (index / count) * Math.PI * 2;
    const radius = Math.max(220, 160 + Math.sqrt(count) * 60);
    return {
      id: node.id,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    };
  });
  const indexById = new Map(positions.map((item, index) => [item.id, index]));

  const repulsion = 140;
  /** 向画布中心的收缩力，避免叶节点被斥力推得过远 */
  const gravity = 0.3;
  const iterations = 260;
  const dispX = new Float64Array(count);
  const dispY = new Float64Array(count);

  for (let iter = 0; iter < iterations; iter += 1) {
    dispX.fill(0);
    dispY.fill(0);

    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        const dx = positions[i].x - positions[j].x;
        const dy = positions[i].y - positions[j].y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const force = (repulsion * repulsion) / distance;
        const ux = dx / distance;
        const uy = dy / distance;
        dispX[i] += ux * force;
        dispY[i] += uy * force;
        dispX[j] -= ux * force;
        dispY[j] -= uy * force;
      }
    }

    for (const link of links) {
      const a = indexById.get(link.source);
      const b = indexById.get(link.target);
      if (a === undefined || b === undefined) continue;
      const dx = positions[a].x - positions[b].x;
      const dy = positions[a].y - positions[b].y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const force = (distance * distance) / repulsion;
      const ux = dx / distance;
      const uy = dy / distance;
      dispX[a] -= ux * force;
      dispY[a] -= uy * force;
      dispX[b] += ux * force;
      dispY[b] += uy * force;
    }

    // 向中心收缩：距离越远拉力越大，让整体更紧凑
    for (let i = 0; i < count; i += 1) {
      dispX[i] -= positions[i].x * gravity;
      dispY[i] -= positions[i].y * gravity;
    }

    const temperature = Math.max(1, 160 * (1 - iter / iterations));
    for (let i = 0; i < count; i += 1) {
      const length = Math.hypot(dispX[i], dispY[i]);
      if (length < 0.001) continue;
      const step = Math.min(length, temperature);
      positions[i].x += (dispX[i] / length) * step;
      positions[i].y += (dispY[i] / length) * step;
    }
  }

  // 卡片不允许重叠：沿重叠较小的方向推开
  const padX = NODE_WIDTH + 30;
  const padY = NODE_HEIGHT + 28;
  for (let pass = 0; pass < 90; pass += 1) {
    let moved = false;
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        const dx = positions[j].x - positions[i].x;
        const dy = positions[j].y - positions[i].y;
        const overlapX = padX - Math.abs(dx);
        const overlapY = padY - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;
        moved = true;
        if (overlapX < overlapY) {
          const shift = (overlapX / 2) * (dx >= 0 ? 1 : -1);
          positions[i].x -= shift;
          positions[j].x += shift;
        } else {
          const shift = (overlapY / 2) * (dy >= 0 ? 1 : -1);
          positions[i].y -= shift;
          positions[j].y += shift;
        }
      }
    }
    if (!moved) break;
  }

  let centerX = 0;
  let centerY = 0;
  positions.forEach((item) => {
    centerX += item.x;
    centerY += item.y;
  });
  centerX /= count;
  centerY /= count;

  const result: Record<string, LayoutPosition> = {};
  positions.forEach((item) => {
    result[item.id] = {
      x: Math.round(item.x - centerX),
      y: Math.round(item.y - centerY),
    };
  });
  return result;
}

export function computeTopologyLayout(
  mode: LayoutMode,
  nodes: TopoNode[],
  edges: TopoEdge[],
): Record<string, LayoutPosition> {
  if (mode === 'column') return computeColumnLayout(nodes, edges);
  if (mode === 'force') return computeForceLayout(nodes, edges);
  return {};
}
