import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeMouseHandler,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Copy, Plus, Trash2 } from 'lucide-react';
import type { KindGroup } from '@/lib/kinds';
import { kindMeta } from '@/lib/kinds';
import { useTopologyStore } from '@/store/useTopologyStore';
import DeviceNode, { type DeviceFlowNode } from './DeviceNode';
import RackBand, { type RackBandFlowNode } from './RackBand';
import RoutedEdge from './RoutedEdge';
import FloatingEdge from './FloatingEdge';
import { computeRackView } from '@/utils/rackView';
import { findOverlapGroups, routeColumnEdges, routeEdgesCached, type RoutePoint } from '@/utils/routeEdges';
import { routeRackEdges } from '@/utils/routeRackEdges';
import { computeTopologyLayout, type LayoutMode } from '@/utils/topologyLayouts';
import { useAppearanceStore } from '@/store/useAppearanceStore';
import type { TopoEdge, TopoNode } from '../../../shared/types';

const nodeTypes = { device: DeviceNode, rackBand: RackBand };
const edgeTypes = { routed: RoutedEdge, floating: FloatingEdge };
const RACK_OFFSET_KEY = 'sf:rack-band-offsets';
const MANUAL_POSITION_KEY = 'sf:manual-positions';
const CARD_WIDTH = 178;
const CARD_HEIGHT = 96;
const CARD_GAP_X = 12;
const CARD_GAP_Y = 10;
const POSITION_SNAP = 20;

type ManualPositions = Record<string, { x: number; y: number }>;

function isFinitePosition(position?: { x: number; y: number } | null): position is {
  x: number;
  y: number;
} {
  return !!position && Number.isFinite(position.x) && Number.isFinite(position.y);
}

function readManualPositions(): ManualPositions {
  try {
    const raw = window.localStorage.getItem(MANUAL_POSITION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ManualPositions;
    if (!parsed || typeof parsed !== 'object') return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([, position]) => isFinitePosition(position)),
    );
  } catch {
    return {};
  }
}

function overlapsOthers(
  id: string,
  point: { x: number; y: number },
  nodes: TopoNode[],
): boolean {
  return nodes.some(
    (node) =>
      node.id !== id &&
      Math.abs(node.position.x - point.x) < CARD_WIDTH + CARD_GAP_X &&
      Math.abs(node.position.y - point.y) < CARD_HEIGHT + CARD_GAP_Y,
  );
}

/** 拖动时卡片不允许互相压盖：先尝试单轴滑动，仍冲突则停在原位 */
function resolveDragPosition(
  id: string,
  next: { x: number; y: number },
  previous: { x: number; y: number },
  nodes: TopoNode[],
): { x: number; y: number } {
  if (!overlapsOthers(id, next, nodes)) return next;
  const primaryX = Math.abs(next.x - previous.x) >= Math.abs(next.y - previous.y);
  const candidates = primaryX
    ? [{ x: next.x, y: previous.y }, { x: previous.x, y: next.y }]
    : [{ x: previous.x, y: next.y }, { x: next.x, y: previous.y }];
  for (const candidate of candidates) {
    if (!overlapsOthers(id, candidate, nodes)) return candidate;
  }
  return previous;
}

function readRackOffsets(): Record<string, { x: number; y: number }> {
  try {
    const raw = window.localStorage.getItem(RACK_OFFSET_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, { x: number; y: number }>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

interface CanvasProps {
  activeGroups: Set<KindGroup>;
  showProxy: boolean;
  search: string;
  focusRequest: { id: string; nonce: number } | null;
  fitSignal: number;
  rackView: boolean;
  layoutMode: LayoutMode;
  layoutResetSignal: number;
  onAddChild: (parentId: string) => void;
}

export default function TopologyCanvas({
  activeGroups,
  showProxy,
  search,
  focusRequest,
  fitSignal,
  rackView,
  layoutMode,
  layoutResetSignal,
  onAddChild,
}: CanvasProps) {
  const navigate = useNavigate();
  const nodes = useTopologyStore((state) => state.nodes);
  const rooms = useTopologyStore((state) => state.rooms);
  const racks = useTopologyStore((state) => state.racks);
  const edges = useTopologyStore((state) => state.edges);
  const select = useTopologyStore((state) => state.select);
  const selectedId = useTopologyStore((state) => state.selectedId);
  const patchNode = useTopologyStore((state) => state.patchNode);
  const persistPositions = useTopologyStore((state) => state.persistPositions);
  const setLocalPosition = useTopologyStore((state) => state.setLocalPosition);
  const addEdge = useTopologyStore((state) => state.addEdge);
  const deleteEdge = useTopologyStore((state) => state.deleteEdge);
  const deleteNode = useTopologyStore((state) => state.deleteNode);
  const { setCenter, fitView } = useReactFlow();
  const [menu, setMenu] = useState<{ x: number; y: number; node: TopoNode } | null>(null);
  const [routes, setRoutes] = useState<Record<string, RoutePoint[]>>({});
  const [dragging, setDragging] = useState(false);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [bandOffsets, setBandOffsets] = useState(readRackOffsets);
  /** 分栏 / 力导向布局下的手动拖动偏移（这些布局由拓扑派生，位置不回写数据库） */
  const [manualPositions, setManualPositions] = useState<ManualPositions>(readManualPositions);
  const manualPrefix = `${layoutMode}:`;
  const layoutResetRef = useRef(layoutResetSignal);
  const lastBandDragRef = useRef(0);
  const firstFitRef = useRef(true);
  const accentHex = useAppearanceStore((state) => state.accentHex);
  const themeMode = useAppearanceStore((state) => state.mode);
  const lightTheme = themeMode === 'light';

  const collapsedGroups = useMemo(
    () => new Set(nodes.filter((n) => n.kind === 'dockerGroup' && n.collapsed).map((n) => n.id)),
    [nodes],
  );

  /** 不带拖动偏移的基准排布，用于计算拖动量 */
  const rackBase = useMemo(
    () => (rackView ? computeRackView(nodes, racks, rooms) : null),
    [rackView, nodes, racks, rooms],
  );

  const rackLayout = useMemo(
    () => (rackView ? computeRackView(nodes, racks, rooms, bandOffsets) : null),
    [rackView, nodes, racks, rooms, bandOffsets],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(RACK_OFFSET_KEY, JSON.stringify(bandOffsets));
    } catch {
      // 隐私模式下忽略
    }
  }, [bandOffsets]);

  /** 手动偏移只在停手后落盘，避免拖动过程中频繁写 localStorage */
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(MANUAL_POSITION_KEY, JSON.stringify(manualPositions));
      } catch {
        // 隐私模式下忽略
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [manualPositions]);

  /** 点击“自动布局”时清除当前布局模式下的手动偏移 */
  useEffect(() => {
    if (layoutResetRef.current === layoutResetSignal) return;
    layoutResetRef.current = layoutResetSignal;
    setManualPositions((prev) => {
      const next = { ...prev };
      let changed = false;
      Object.keys(next).forEach((key) => {
        if (key.startsWith(manualPrefix)) {
          delete next[key];
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [layoutResetSignal, manualPrefix]);

  /** 机柜视图中的设备节点，坐标来自机柜排布 */
  const rackNodes = useMemo<TopoNode[]>(() => {
    if (!rackView || !rackLayout) return [];
    return rackLayout.nodes.map((item) => ({
      ...item.node,
      position: { x: item.x, y: item.y },
    }));
  }, [rackView, rackLayout]);

  const visibleNodes = useMemo(() => {
    if (rackView) return [];
    return nodes.filter((node) => {
      if (node.parentId && collapsedGroups.has(node.parentId)) return false;
      return activeGroups.has(kindMeta(node.kind).group);
    });
  }, [nodes, collapsedGroups, activeGroups, rackView]);

  const childCounts = useMemo(() => {
    const map = new Map<string, number>();
    nodes.forEach((node) => {
      if (!node.parentId) return;
      map.set(node.parentId, (map.get(node.parentId) ?? 0) + 1);
    });
    return map;
  }, [nodes]);

  const logicalEdges = useMemo(() => {
    const visible = new Set(visibleNodes.map((node) => node.id));
    return edges
      .filter((edge) => visible.has(edge.source) && visible.has(edge.target))
      .filter((edge) => showProxy || edge.kind !== 'proxy');
  }, [edges, visibleNodes, showProxy]);

  /** 机柜视图仅展示硬件间的物理链路 */
  const rackEdges = useMemo(() => {
    if (!rackView) return [];
    const visible = new Set(rackNodes.map((node) => node.id));
    return edges.filter(
      (edge) =>
        edge.kind === 'physical' && visible.has(edge.source) && visible.has(edge.target),
    );
  }, [rackView, rackNodes, edges]);

  /** 非树形结构使用派生坐标，不写回数据库 */
  const derivedPositions = useMemo(() => {
    if (rackView || layoutMode === 'tree') return null;
    return computeTopologyLayout(layoutMode, visibleNodes, logicalEdges);
  }, [rackView, layoutMode, visibleNodes, logicalEdges]);

  const positionedNodes = useMemo(() => {
    if (rackView) return rackNodes;
    const base = !derivedPositions
      ? visibleNodes
      : visibleNodes.map((node) => ({
          ...node,
          position: derivedPositions[node.id] ?? node.position,
        }));
    if (layoutMode === 'tree') return base;
    return base.map((node) => {
      const manual = manualPositions[`${layoutMode}:${node.id}`];
      return manual && isFinitePosition(manual) ? { ...node, position: manual } : node;
    });
  }, [rackView, rackNodes, visibleNodes, derivedPositions, layoutMode, manualPositions]);

  const geometryKey = useMemo(
    () =>
      positionedNodes
        .map((node) => `${node.id}:${Math.round(node.position.x)},${Math.round(node.position.y)}`)
        .join('|'),
    [positionedNodes],
  );
  const edgeKey = useMemo(
    () =>
      (rackView ? rackEdges : logicalEdges)
        .map((edge) => `${edge.id}:${edge.kind}`)
        .join('|'),
    [rackView, rackEdges, logicalEdges],
  );

  useEffect(() => {
    if (rackView) {
      const timer = window.setTimeout(() => {
        setRoutes(rackLayout ? routeRackEdges(rackNodes, rackEdges, rackLayout.bands) : {});
      }, 0);
      return () => window.clearTimeout(timer);
    }
    if (layoutMode === 'column') {
      // 分栏布线代价低，拖动过程中也实时跟随卡片
      const timer = window.setTimeout(
        () => setRoutes(routeColumnEdges(positionedNodes, logicalEdges)),
        dragging ? 0 : 40,
      );
      return () => window.clearTimeout(timer);
    }
    // 树形：拖动时先清空布线，松手后再重算
    if (layoutMode !== 'tree' || dragging) {
      setRoutes((prev) => (Object.keys(prev).length ? {} : prev));
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setRoutes(routeEdgesCached(positionedNodes, logicalEdges));
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    geometryKey,
    edgeKey,
    rackView,
    layoutMode,
    dragging,
    positionedNodes,
    logicalEdges,
    rackLayout,
    rackNodes,
    rackEdges,
  ]);

  const flowNodes = useMemo<Node[]>(() => {
    const keyword = search.trim().toLowerCase();
    const toDevice = (node: TopoNode, position: { x: number; y: number }): DeviceFlowNode => {
      const matched =
        !keyword ||
        node.name.toLowerCase().includes(keyword) ||
        (node.ip ?? '').includes(keyword) ||
        (node.tags ?? []).some((tag) => tag.toLowerCase().includes(keyword));
      return {
        id: node.id,
        type: 'device',
        position,
        selected: node.id === selectedId,
        data: {
          node,
          childCount: childCounts.get(node.id) ?? 0,
          onRename: (id: string, name: string) => void patchNode(id, { name }),
        },
        style: { opacity: matched ? 1 : 0.22, transition: 'opacity 200ms ease' },
      };
    };

    if (rackView && rackLayout) {
      const bandNodes: RackBandFlowNode[] = rackLayout.bands.map((band) => ({
        id: band.id,
        type: 'rackBand',
        position: { x: band.x, y: band.y },
        draggable: true,
        selectable: false,
        connectable: false,
        zIndex: 0,
        data: { band, rackId: band.rackId },
        style: { width: band.width, height: band.height },
      }));
      const deviceNodes: DeviceFlowNode[] = rackLayout.nodes.map((item) => ({
        ...toDevice(item.node, { x: item.x, y: item.y }),
        draggable: false,
        zIndex: 1,
      }));
      return [...bandNodes, ...deviceNodes];
    }

    return positionedNodes.map((node) => toDevice(node, node.position));
  }, [rackView, rackLayout, positionedNodes, childCounts, selectedId, search, patchNode]);

  /** 共用同一段线的连线会在悬停时一起高亮 */
  const overlapGroups = useMemo(() => findOverlapGroups(routes), [routes]);

  const flowEdges = useMemo<Edge[]>(() => {
    const hoveredSet = hoveredEdgeId
      ? new Set(overlapGroups[hoveredEdgeId] ?? [hoveredEdgeId])
      : null;
    const visual = (id: string) => ({
      hovered: hoveredSet?.has(id) ?? false,
      dimmed: Boolean(hoveredSet) && !hoveredSet?.has(id),
      accent: accentHex,
    });
    if (!rackView && layoutMode !== 'tree') {
      const lookup = new Map<string, { x: number; y: number }>();
      positionedNodes.forEach((node) => lookup.set(node.id, node.position));
      return logicalEdges.map((edge) => {
        const options = visual(edge.id);
        const points = layoutMode === 'column' ? routes[edge.id] : undefined;
        if (points && points.length > 1) return toFlowEdge(edge, points, options);
        return toFloatingFlowEdge(
          edge,
          lookup.get(edge.source),
          lookup.get(edge.target),
          options,
          layoutMode,
        );
      });
    }
    const source = rackView ? rackEdges : logicalEdges;
    return source.map((edge) => toFlowEdge(edge, routes[edge.id], visual(edge.id)));
  }, [
    rackView,
    layoutMode,
    rackEdges,
    logicalEdges,
    positionedNodes,
    routes,
    overlapGroups,
    hoveredEdgeId,
    accentHex,
  ]);

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      changes.forEach((change) => {
        if (change.type !== 'position' || !isFinitePosition(change.position)) return;
        if (rackView && rackBase) {
          const band = rackBase.bands.find((item) => item.id === change.id);
          if (band) {
            const offset = {
              x: Math.round(change.position.x - band.x),
              y: Math.round(change.position.y - band.y),
            };
            setBandOffsets((prev) => ({ ...prev, [change.id]: offset }));
            return;
          }
          if (change.id.startsWith('rack-band-')) return;
        }
        // 所有布局共用同一套拖动与碰撞规则：卡片不允许互相压盖
        const current = positionedNodes.find((node) => node.id === change.id);
        const next = current
          ? resolveDragPosition(change.id, change.position, current.position, positionedNodes)
          : change.position;
        if (layoutMode === 'tree') {
          setLocalPosition(change.id, next);
        } else {
          setManualPositions((prev) => ({ ...prev, [`${layoutMode}:${change.id}`]: next }));
        }
      });
    },
    [rackView, rackBase, positionedNodes, layoutMode, setLocalPosition],
  );

  const handleNodeClick = useCallback<NodeMouseHandler>(
    (_event, node) => {
      if (node.type === 'rackBand') {
        // 刚拖动过机柜分组时不触发跳转
        if (Date.now() - lastBandDragRef.current < 260) return;
        const rackId = (node.data as { rackId?: string } | undefined)?.rackId;
        if (rackId) navigate(`/racks?rack=${encodeURIComponent(rackId)}`);
        return;
      }
      select(node.id);
      setMenu(null);
    },
    [select, navigate],
  );

  const handleNodeDragStart = useCallback(() => {
    setDragging(true);
    // 分栏布线实时重算，树形在拖动结束后统一重算
    if (layoutMode !== 'column') setRoutes({});
    setHoveredEdgeId(null);
  }, [layoutMode]);

  const handleNodeDragStop = useCallback<NodeMouseHandler>(
    (_event, node) => {
      setDragging(false);
      if (rackView) {
        if (node.type === 'rackBand') lastBandDragRef.current = Date.now();
        return;
      }
      if (!isFinitePosition(node.position)) return;
      const current =
        positionedNodes.find((item) => item.id === node.id)?.position ?? node.position;
      const snap = (value: number) => Math.round(value / POSITION_SNAP) * POSITION_SNAP;
      let target = { x: snap(node.position.x), y: snap(node.position.y) };
      if (overlapsOthers(node.id, target, positionedNodes)) {
        target = resolveDragPosition(node.id, target, current, positionedNodes);
      }
      if (layoutMode === 'tree') {
        setLocalPosition(node.id, target);
        void persistPositions([{ id: node.id, ...target }]);
      } else {
        setManualPositions((prev) => ({ ...prev, [`${layoutMode}:${node.id}`]: target }));
      }
    },
    [persistPositions, rackView, positionedNodes, layoutMode, setLocalPosition],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      if (connection.source === connection.target) return;
      void addEdge({ source: connection.source, target: connection.target, kind: 'virtual' });
    },
    [addEdge],
  );

  useEffect(() => {
    if (!focusRequest) return;
    const position = rackView
      ? rackLayout?.positions.get(focusRequest.id)
      : positionedNodes.find((node) => node.id === focusRequest.id)?.position;
    if (!position) return;
    setCenter(position.x + 89, position.y + 42, { zoom: 1.05, duration: 520 });
  }, [focusRequest, positionedNodes, rackView, rackLayout, setCenter]);

  useEffect(() => {
    if (!fitSignal) return;
    const timer = window.setTimeout(() => fitView({ padding: 0.1, duration: 480 }), 60);
    return () => window.clearTimeout(timer);
  }, [fitSignal, fitView]);

  useEffect(() => {
    if (firstFitRef.current) {
      firstFitRef.current = false;
      return;
    }
    const timer = setTimeout(
      () => fitView({ padding: rackView ? 0.1 : 0.08, duration: 480 }),
      80,
    );
    return () => clearTimeout(timer);
  }, [rackView, fitView]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  return (
    <div className="relative h-full w-full">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable
        nodesConnectable={!rackView}
        nodeDragThreshold={3}
        deleteKeyCode={rackView ? null : 'Backspace'}
        onNodesChange={onNodesChange}
        onNodeClick={handleNodeClick}
        onNodeDragStart={handleNodeDragStart}
        onNodeDragStop={handleNodeDragStop}
        onPaneClick={() => select(null)}
        onConnect={rackView ? undefined : handleConnect}
        onEdgeMouseEnter={(_event, edge) => setHoveredEdgeId(edge.id)}
        onEdgeMouseLeave={() => setHoveredEdgeId(null)}
        onEdgesDelete={
          rackView
            ? undefined
            : (deleted: Edge[]) => deleted.forEach((edge) => void deleteEdge(edge.id))
        }
        onNodesDelete={
          rackView
            ? undefined
            : (deleted: Node[]) => deleted.forEach((node) => void deleteNode(node.id))
        }
        onNodeContextMenu={(event, node) => {
          event.preventDefault();
          if (rackView) return;
          const target = nodes.find((item) => item.id === node.id);
          if (target) setMenu({ x: event.clientX, y: event.clientY, node: target });
        }}
        fitView
        fitViewOptions={{ padding: 0.08, minZoom: 0.2, maxZoom: 1.12 }}
        minZoom={0.2}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        defaultEdgeOptions={{ type: 'smoothstep' }}
        className="bg-transparent"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={26}
          size={1}
          color={lightTheme ? '#c3ccc5' : '#2a322c'}
        />
        <Controls position="bottom-left" showInteractive={false} />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor={(node) => {
            const data = node.data as { node?: TopoNode } | undefined;
            return data?.node ? kindMeta(data.node.kind).color : lightTheme ? '#b9c2b7' : '#3a443c';
          }}
          nodeStrokeWidth={0}
          maskColor={lightTheme ? 'rgba(235,240,233,0.72)' : 'rgba(5,7,6,0.72)'}
          style={{ width: 168, height: 108 }}
        />
      </ReactFlow>

      {rackView && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-[2px] border border-[var(--amber-soft)] bg-[var(--surface-hint)] px-3 py-1.5 font-mono text-[9px] tracking-[0.1em] text-[var(--amber)] backdrop-blur">
          <span>物理机柜视图 · 拖动机柜分组可调整位置 · 连线避开卡片与标题</span>
          {Object.keys(bandOffsets).length > 0 && (
            <button
              type="button"
              className="pointer-events-auto rounded-[2px] border border-[var(--line)] px-1.5 py-[1px] text-[var(--muted)] transition-colors hover:border-[var(--amber)] hover:text-[var(--amber)]"
              onClick={() => setBandOffsets({})}
            >
              重置位置
            </button>
          )}
        </div>
      )}

      {menu && !rackView && (
        <div
          className="absolute z-40 w-[172px] overflow-hidden rounded-[3px] border border-[var(--line-strong)] bg-[var(--surface-popover)] py-1 shadow-[0_24px_50px_-20px_rgba(0,0,0,0.95)]"
          style={{ left: menu.x, top: menu.y }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="truncate px-3 py-1.5 font-mono text-[9px] tracking-[0.12em] text-[var(--dim)]">
            {menu.node.name}
          </div>
          <button type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-[var(--muted)] hover:bg-[var(--hover-bg-strong)] hover:text-[var(--text)]" onClick={() => onAddChild(menu.node.id)}>
            <Plus size={12} /> 新增子设备
          </button>
          <button
            type="button"
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-[var(--muted)] hover:bg-[var(--hover-bg-strong)] hover:text-[var(--text)]"
            onClick={() => {
              if (menu.node.ip) void navigator.clipboard?.writeText(menu.node.ip);
              setMenu(null);
            }}
          >
            <Copy size={12} /> 复制 IP
          </button>
          <div className="my-1 h-[1px] bg-[var(--line)]" />
          <button
            type="button"
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-[var(--red)] hover:bg-[rgba(228,106,82,0.08)]"
            onClick={() => {
              if (window.confirm(`删除「${menu.node.name}」及其子设备？`)) {
                void deleteNode(menu.node.id);
              }
              setMenu(null);
            }}
          >
            <Trash2 size={12} /> 删除节点
          </button>
        </div>
      )}

      {!flowNodes.length && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <div className="font-display text-[13px] text-[var(--muted)]">
              {rackView ? '没有可展示的硬件设备' : '当前筛选下没有节点'}
            </div>
            <div className="mt-1 font-mono text-[10px] text-[var(--dim)]">
              {rackView ? '先在机柜页上架硬件，或在抽屉中设置位置' : '调整筛选或新增设备'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface FlowEdgeOptions {
  hovered: boolean;
  dimmed: boolean;
  accent: string;
}

interface EdgeVisual {
  color: string;
  strokeWidth: number;
  dash?: string;
  opacity: number;
  zIndex: number;
  markerEnd: Edge['markerEnd'];
}

function edgeVisual(edge: TopoEdge, options: FlowEdgeOptions): EdgeVisual {
  const isProxy = edge.kind === 'proxy';
  const baseColor = isProxy
    ? options.accent
    : edge.kind === 'physical'
      ? '#4C574E'
      : '#39423B';
  const color = options.hovered ? options.accent : baseColor;
  return {
    color,
    strokeWidth: options.hovered ? 2.2 : isProxy ? 1.4 : 1.2,
    dash: isProxy ? '5 4' : edge.kind === 'physical' ? undefined : '3 3',
    opacity: options.dimmed ? 0.12 : 1,
    zIndex: options.hovered ? 20 : isProxy ? 4 : 1,
    markerEnd: options.hovered
      ? { type: MarkerType.ArrowClosed, width: 14, height: 14, color }
      : undefined,
  };
}

function toFlowEdge(edge: TopoEdge, points: RoutePoint[] | undefined, options: FlowEdgeOptions): Edge {
  const visual = edgeVisual(edge, options);
  const routed = Boolean(points && points.length > 1);
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: routed ? 'routed' : 'smoothstep',
    ...(routed ? { data: { points, active: options.hovered } } : {}),
    // 常驻动画很耗性能，仅在悬停时开启流动效果
    animated: options.hovered,
    label: edge.label,
    style: {
      stroke: visual.color,
      strokeWidth: visual.strokeWidth,
      strokeDasharray: visual.dash,
      opacity: visual.opacity,
      transition: 'opacity 120ms ease',
    },
    zIndex: visual.zIndex,
    markerEnd: visual.markerEnd,
  };
}

const HALF_WIDTH = 89;
const HALF_HEIGHT = 48;

/** 从节点中心沿目标方向裁剪到卡片边缘，供非树形结构的浮动连线使用 */
function clipToNode(center: RoutePoint, other: RoutePoint): RoutePoint {
  const dx = other.x - center.x;
  const dy = other.y - center.y;
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return center;
  const scaleX = Math.abs(dx) > 0.01 ? HALF_WIDTH / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const scaleY = Math.abs(dy) > 0.01 ? HALF_HEIGHT / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const scale = Math.min(scaleX, scaleY);
  return { x: center.x + dx * scale, y: center.y + dy * scale };
}

function toFloatingFlowEdge(
  edge: TopoEdge,
  source: { x: number; y: number } | undefined,
  target: { x: number; y: number } | undefined,
  options: FlowEdgeOptions,
  mode: LayoutMode,
): Edge {
  if (!source || !target) return toFlowEdge(edge, undefined, options);
  const sourceCenter = { x: source.x + HALF_WIDTH, y: source.y + HALF_HEIGHT };
  const targetCenter = { x: target.x + HALF_WIDTH, y: target.y + HALF_HEIGHT };

  let start: RoutePoint;
  let end: RoutePoint;
  let sourcePosition: 'left' | 'right' | 'top' | 'bottom';
  let targetPosition: 'left' | 'right' | 'top' | 'bottom';

  if (mode === 'column') {
    // 横向分栏：始终从卡片右侧中心连到目标左侧中心
    start = { x: source.x + HALF_WIDTH * 2, y: source.y + HALF_HEIGHT };
    end = { x: target.x, y: target.y + HALF_HEIGHT };
    sourcePosition = 'right';
    targetPosition = 'left';
  } else {
    start = clipToNode(sourceCenter, targetCenter);
    end = clipToNode(targetCenter, sourceCenter);
    const horizontal =
      Math.abs(targetCenter.x - sourceCenter.x) >= Math.abs(targetCenter.y - sourceCenter.y);
    sourcePosition = horizontal
      ? targetCenter.x >= sourceCenter.x
        ? 'right'
        : 'left'
      : targetCenter.y >= sourceCenter.y
        ? 'bottom'
        : 'top';
    targetPosition = horizontal
      ? targetCenter.x >= sourceCenter.x
        ? 'left'
        : 'right'
      : targetCenter.y >= sourceCenter.y
        ? 'top'
        : 'bottom';
  }

  const visual = edgeVisual(edge, options);
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: 'floating',
    data: {
      sourceX: start.x,
      sourceY: start.y,
      targetX: end.x,
      targetY: end.y,
      sourcePosition,
      targetPosition,
      shape: mode === 'column' ? 'smoothstep' : 'bezier',
      active: options.hovered,
    },
    animated: options.hovered,
    label: edge.label,
    style: {
      stroke: visual.color,
      strokeWidth: visual.strokeWidth,
      strokeDasharray: visual.dash,
      opacity: visual.opacity,
      transition: 'opacity 120ms ease',
    },
    zIndex: visual.zIndex,
    markerEnd: visual.markerEnd,
  };
}
