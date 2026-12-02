import type { TopoEdge, TopoNode } from '../../shared/types';

export interface LayoutOptions {
  columnGap?: number;
  rowGap?: number;
  originX?: number;
  originY?: number;
}

export interface Position {
  x: number;
  y: number;
}

const NODE_WIDTH = 178;

/**
 * 分层布局（外网 → 路由 → 主机 → 虚拟机 → 容器）。
 * 层内使用重心排序减少连线交叉，节点按真实卡片宽度留出间距。
 */
export function computeAutoLayout(
  nodes: TopoNode[],
  edges: TopoEdge[],
  options: LayoutOptions = {},
): Record<string, Position> {
  const columnGap = options.columnGap ?? 64;
  // 层间留出足够净空，容纳树形总线的横向汇流线
  const rowGap = options.rowGap ?? 160;
  const originX = options.originX ?? 120;
  const originY = options.originY ?? 60;
  const stepX = NODE_WIDTH + columnGap;

  const ids = new Set(nodes.map((node) => node.id));
  const links = edges.filter(
    (edge) => edge.kind !== 'proxy' && ids.has(edge.source) && ids.has(edge.target),
  );

  const outgoing = new Map<string, TopoEdge[]>();
  const indegree = new Map<string, number>();
  nodes.forEach((node) => {
    outgoing.set(node.id, []);
    indegree.set(node.id, 0);
  });
  links.forEach((edge) => {
    outgoing.get(edge.source)!.push(edge);
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
  });

  const depth = new Map<string, number>();
  nodes.forEach((node) => depth.set(node.id, 0));

  // Kahn 拓扑分层；遇到环时挑入度最小的节点强制出队，避免层级无限增长
  const queue: string[] = nodes
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  const processed = new Set<string>();
  while (processed.size < nodes.length) {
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
    for (const edge of outgoing.get(current) ?? []) {
      if (processed.has(edge.target)) continue;
      depth.set(
        edge.target,
        Math.max(depth.get(edge.target) ?? 0, (depth.get(current) ?? 0) + 1),
      );
      const remaining = (indegree.get(edge.target) ?? 1) - 1;
      indegree.set(edge.target, remaining);
      if (remaining <= 0) queue.push(edge.target);
    }
  }

  // 父子层级强制下沉，避免 VM 出现在宿主机上方
  for (let i = 0; i < 6; i += 1) {
    let changed = false;
    for (const node of nodes) {
      if (!node.parentId || !depth.has(node.parentId)) continue;
      const parentDepth = depth.get(node.parentId) ?? 0;
      if ((depth.get(node.id) ?? 0) <= parentDepth) {
        depth.set(node.id, parentDepth + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const layers = new Map<number, TopoNode[]>();
  for (const node of nodes) {
    const level = depth.get(node.id) ?? 0;
    if (!layers.has(level)) layers.set(level, []);
    layers.get(level)!.push(node);
  }

  const levels = [...layers.keys()].sort((a, b) => a - b);
  levels.forEach((level) => layers.get(level)!.sort((a, b) => a.position.x - b.position.x));

  const parents = new Map<string, string[]>();
  const children = new Map<string, string[]>();
  links.forEach((edge) => {
    parents.set(edge.target, [...(parents.get(edge.target) ?? []), edge.source]);
    children.set(edge.source, [...(children.get(edge.source) ?? []), edge.target]);
  });

  const orderIndex = new Map<string, number>();
  const reindex = () => {
    layers.forEach((layer) => {
      layer.forEach((node, index) => orderIndex.set(node.id, index));
    });
  };
  reindex();

  const sortLayer = (level: number, direction: 'parents' | 'children') => {
    const layer = layers.get(level);
    if (!layer) return;
    layer.sort((a, b) => {
      const average = (node: TopoNode) => {
        const neighbors = direction === 'parents' ? parents.get(node.id) ?? [] : children.get(node.id) ?? [];
        const indices = neighbors
          .map((id) => orderIndex.get(id))
          .filter((value): value is number => value !== undefined);
        return indices.length
          ? indices.reduce((sum, value) => sum + value, 0) / indices.length
          : orderIndex.get(node.id) ?? 0;
      };
      return average(a) - average(b);
    });
    layer.forEach((node, index) => orderIndex.set(node.id, index));
  };

  // 交替上下扫描，做几轮重心排序
  for (let pass = 0; pass < 4; pass += 1) {
    for (let i = 1; i < levels.length; i += 1) sortLayer(levels[i], 'parents');
    for (let i = levels.length - 2; i >= 0; i -= 1) sortLayer(levels[i], 'children');
  }

  const MAX_PER_ROW = 8;
  const NODE_HEIGHT = 94;
  const INNER_ROW_GAP = 48;

  interface BlockRow {
    parentId: string | null;
    nodes: TopoNode[];
  }

  /**
   * 同一父节点的子节点聚成连续分块，每块独占一行，
   * 避免不同 Docker 分组的容器混在同一行里互相穿插。
   */
  const rowsByLevel = new Map<number, BlockRow[]>();
  levels.forEach((level) => {
    const layer = layers.get(level)!;
    const blocks: Array<{ parentId: string | null; nodes: TopoNode[] }> = [];
    const blockIndex = new Map<string, number>();
    layer.forEach((node) => {
      const parentId =
        node.parentId && depth.has(node.parentId) ? node.parentId : null;
      const key = parentId ?? '__root__';
      let at = blockIndex.get(key);
      if (at === undefined) {
        at = blocks.length;
        blockIndex.set(key, at);
        blocks.push({ parentId, nodes: [] });
      }
      blocks[at].nodes.push(node);
    });

    const rows: BlockRow[] = [];
    blocks.forEach((block) => {
      for (let index = 0; index < block.nodes.length; index += MAX_PER_ROW) {
        rows.push({
          parentId: block.parentId,
          nodes: block.nodes.slice(index, index + MAX_PER_ROW),
        });
      }
    });
    rowsByLevel.set(level, rows);
  });

  const result: Record<string, Position> = {};
  let cursorY = 0;
  let minX = Number.POSITIVE_INFINITY;
  levels.forEach((level) => {
    const rows = rowsByLevel.get(level) ?? [];
    rows.forEach((row) => {
      const width = row.nodes.length * stepX - columnGap;
      const parent = row.parentId ? result[row.parentId] : undefined;
      // 分组行居中对齐到父节点下方，形成清晰的树状分支
      const center = parent ? parent.x + NODE_WIDTH / 2 : 0;
      const startX = center - width / 2;
      row.nodes.forEach((node, index) => {
        result[node.id] = { x: startX + index * stepX, y: cursorY };
      });
      minX = Math.min(minX, startX);
      cursorY += NODE_HEIGHT + INNER_ROW_GAP;
    });
    if (rows.length) cursorY += rowGap - INNER_ROW_GAP;
  });

  if (!Number.isFinite(minX)) minX = 0;
  const offsetX = originX - minX;
  const offsetY = originY;
  Object.keys(result).forEach((id) => {
    result[id] = {
      x: Math.round(result[id].x + offsetX),
      y: Math.round(result[id].y + offsetY),
    };
  });

  return result;
}