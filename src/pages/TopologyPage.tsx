import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import AppShell from '@/components/layout/AppShell';
import Toolbar from '@/components/topology/Toolbar';
import TopologyCanvas from '@/components/topology/TopologyCanvas';
import NodeDrawer from '@/components/topology/NodeDrawer';
import AddNodeDialog from '@/components/topology/AddNodeDialog';
import { useTopologyStore } from '@/store/useTopologyStore';
import type { KindGroup } from '@/lib/kinds';
import type { LayoutMode } from '@/utils/topologyLayouts';

const AUTO_LAYOUT_KEY = 'sf:topology-layout-version';
/** 布局算法升级到“按父分组独占一行”后的版本号，旧坐标只迁移一次 */
const AUTO_LAYOUT_VERSION = '2';

export default function TopologyPage() {
  const nodes = useTopologyStore((state) => state.nodes);
  const loaded = useTopologyStore((state) => state.loaded);
  const loading = useTopologyStore((state) => state.loading);
  const selectedId = useTopologyStore((state) => state.selectedId);
  const select = useTopologyStore((state) => state.select);
  const applyLayout = useTopologyStore((state) => state.applyLayout);
  const patchNode = useTopologyStore((state) => state.patchNode);
  const probing = useTopologyStore((state) => state.probing);
  const probeStatus = useTopologyStore((state) => state.probeStatus);

  const [search, setSearch] = useState('');
  const [activeGroups, setActiveGroups] = useState<Set<KindGroup>>(
    new Set<KindGroup>(['edge', 'virtual', 'container']),
  );
  const [showProxy, setShowProxy] = useState(true);
  const [rackView, setRackView] = useState(false);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('force');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [parentPreset, setParentPreset] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; nonce: number } | null>(null);
  const [fitSignal, setFitSignal] = useState(0);
  const [layoutResetSignal, setLayoutResetSignal] = useState(0);
  const autoLayoutApplied = useRef(false);

  // 旧数据里的树形坐标由上一版布局生成，Docker 分组之间相互穿插；
  // 首次加载时自动套用新的“分组独占一行”布局，之后以用户手动布局为准。
  useEffect(() => {
    if (!loaded || !nodes.length || autoLayoutApplied.current) return;
    autoLayoutApplied.current = true;
    try {
      if (window.localStorage.getItem(AUTO_LAYOUT_KEY) === AUTO_LAYOUT_VERSION) return;
      window.localStorage.setItem(AUTO_LAYOUT_KEY, AUTO_LAYOUT_VERSION);
    } catch {
      // 隐私模式下也执行一次迁移
    }
    void applyLayout().then(() => setFitSignal(Date.now()));
  }, [loaded, nodes.length, applyLayout]);

  const selectedNode = useMemo(
    () => nodes.find((node) => node.id === selectedId) ?? null,
    [nodes, selectedId],
  );

  // 打开拓扑页时探测一次，之后每 60 秒在页面可见时自动更新在线状态
  useEffect(() => {
    if (!loaded) return;
    void probeStatus(true);
    const timer = window.setInterval(() => {
      if (!document.hidden) void probeStatus(true);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [loaded, probeStatus]);

  const groups = useMemo(() => nodes.filter((node) => node.kind === 'dockerGroup'), [nodes]);
  const allCollapsed = groups.length > 0 && groups.every((group) => group.collapsed);

  const toggleGroup = useCallback((group: KindGroup) => {
    setActiveGroups((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }, []);

  const handleToggleGroups = async () => {
    const target = !allCollapsed;
    for (const group of groups) {
      if (!!group.collapsed !== target) {
        await patchNode(group.id, { collapsed: target });
      }
    }
  };

  const handleSearch = (value: string) => {
    setSearch(value);
    const keyword = value.trim().toLowerCase();
    if (!keyword) return;
    const hit = nodes.find(
      (node) =>
        node.name.toLowerCase().includes(keyword) ||
        (node.ip ?? '').includes(keyword) ||
        (node.tags ?? []).some((tag) => tag.toLowerCase().includes(keyword)),
    );
    if (hit) setFocusRequest({ id: hit.id, nonce: Date.now() });
  };

  return (
    <AppShell
      title="拓扑视图"
      subtitle="外网 → 主路由 → PVE → 虚拟机 / LXC → Docker 的完整链路"
      crumb="HOME LAB / TOPOLOGY"
    >
      <div className="flex h-full flex-col">
        <Toolbar
          search={search}
          onSearchChange={handleSearch}
          activeGroups={activeGroups}
          onToggleGroup={toggleGroup}
          showProxy={showProxy}
          onToggleProxy={() => setShowProxy((prev) => !prev)}
          onAdd={() => {
            setParentPreset(null);
            setDialogOpen(true);
          }}
          onAutoLayout={() => {
            if (layoutMode === 'tree') void applyLayout();
            else setLayoutResetSignal((value) => value + 1);
          }}
          onFitView={() => setFitSignal(Date.now())}
          onToggleGroups={() => void handleToggleGroups()}
          allCollapsed={allCollapsed}
          rackView={rackView}
          onToggleRackView={() => setRackView((prev) => !prev)}
          layoutMode={layoutMode}
          onLayoutModeChange={(mode) => {
            setLayoutMode(mode);
            setFitSignal(Date.now());
          }}
          onProbe={() => void probeStatus()}
          probing={probing}
        />

        <div className="relative min-h-0 flex-1">
          {!loaded && loading ? (
            <LoadingState />
          ) : (
            <ReactFlowProvider>
              <TopologyCanvas
                activeGroups={activeGroups}
                showProxy={showProxy}
                search={search}
                focusRequest={focusRequest}
                fitSignal={fitSignal}
                rackView={rackView}
                layoutMode={layoutMode}
                layoutResetSignal={layoutResetSignal}
                onAddChild={(parentId) => {
                  setParentPreset(parentId);
                  setDialogOpen(true);
                }}
              />
            </ReactFlowProvider>
          )}

          {!rackView && <Legend />}
          <NodeDrawer
            key={selectedNode?.id ?? 'none'}
            node={selectedNode}
            onClose={() => select(null)}
          />
        </div>
      </div>

      <AddNodeDialog
        open={dialogOpen}
        parentPreset={parentPreset}
        onClose={() => setDialogOpen(false)}
      />
    </AppShell>
  );
}

function Legend() {
  return (
    <div className="pointer-events-none absolute bottom-4 left-1/2 hidden -translate-x-1/2 items-center gap-4 rounded-[2px] border border-[var(--line)] bg-[var(--surface-legend)] px-3 py-1.5 backdrop-blur md:flex">
      <Item color="#4C574E" label="物理链路" />
      <Item color="#39423B" label="虚拟化承载" dashed />
      <Item color="var(--amber)" label="反向代理" dashed />
    </div>
  );
}

function Item({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="block h-[1px] w-5"
        style={{
          background: dashed
            ? `repeating-linear-gradient(90deg, ${color} 0 4px, transparent 4px 7px)`
            : color,
        }}
      />
      <span className="font-mono text-[9px] tracking-[0.06em] text-[var(--dim)]">{label}</span>
    </span>
  );
}

function LoadingState() {
  return (
    <div className="flex h-full items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="relative h-10 w-10">
          <span className="absolute inset-0 animate-ping rounded-full border border-[rgba(var(--amber-rgb),0.4)]" />
          <span className="absolute inset-[10px] rounded-full bg-[var(--amber)]" />
        </div>
        <div className="font-mono text-[10px] tracking-[0.2em] text-[var(--dim)]">
          LOADING TOPOLOGY…
        </div>
      </div>
    </div>
  );
}
