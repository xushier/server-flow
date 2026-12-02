import { Eraser, LayoutGrid, Loader2, Maximize2, Plus, Radar, Search, Server, Zap } from 'lucide-react';
import type { KindGroup } from '@/lib/kinds';
import { LAYOUT_OPTIONS, type LayoutMode } from '@/utils/topologyLayouts';

interface ToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  activeGroups: Set<KindGroup>;
  onToggleGroup: (group: KindGroup) => void;
  showProxy: boolean;
  onToggleProxy: () => void;
  onAdd: () => void;
  onAutoLayout: () => void;
  onFitView: () => void;
  onToggleGroups: () => void;
  allCollapsed: boolean;
  rackView: boolean;
  onToggleRackView: () => void;
  layoutMode: LayoutMode;
  onLayoutModeChange: (mode: LayoutMode) => void;
  onProbe: () => void;
  probing: boolean;
}

const GROUPS: Array<{ key: KindGroup; label: string }> = [
  { key: 'edge', label: '网络' },
  { key: 'virtual', label: '虚拟化' },
  { key: 'container', label: '容器' },
];

export default function Toolbar({
  search,
  onSearchChange,
  activeGroups,
  onToggleGroup,
  showProxy,
  onToggleProxy,
  onAdd,
  onAutoLayout,
  onFitView,
  onToggleGroups,
  allCollapsed,
  rackView,
  onToggleRackView,
  layoutMode,
  onLayoutModeChange,
  onProbe,
  probing,
}: ToolbarProps) {
  const activeMode = LAYOUT_OPTIONS.find((option) => option.value === layoutMode);
  return (
    <div className="flex h-[52px] shrink-0 items-center gap-3 border-b border-[var(--line)] bg-[var(--surface-toolbar)] px-4 backdrop-blur">
      <div className="relative w-[176px] shrink-0 xl:w-[220px]">
        <Search
          size={13}
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
        />
        <input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="搜索名称 / IP / 标签"
          className="field h-[30px] pl-7 pr-7"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--dim)] hover:text-[var(--text)]"
          >
            <Eraser size={12} />
          </button>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <span className="hidden font-mono text-[10px] tracking-[0.08em] text-[var(--dim)] lg:inline">
          结构
        </span>
        <select
          value={layoutMode}
          onChange={(event) => onLayoutModeChange(event.target.value as LayoutMode)}
          disabled={rackView}
          title={activeMode?.hint}
          className="field h-[26px] w-[104px] cursor-pointer pr-1 text-[11px] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {LAYOUT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {rackView && (
        <span className="hidden shrink-0 whitespace-nowrap font-mono text-[10px] tracking-[0.1em] text-[var(--dim)] md:block">
          仅硬件 / 物理链路
        </span>
      )}

      {!rackView && (
      <div className="hidden shrink-0 items-center gap-1 md:flex">
        {GROUPS.map((group) => {
          const active = activeGroups.has(group.key);
          return (
            <button
              key={group.key}
              type="button"
              onClick={() => onToggleGroup(group.key)}
              className={`h-[24px] whitespace-nowrap rounded-[2px] border px-2 font-mono text-[10px] tracking-[0.08em] transition-colors ${
                active
                  ? 'border-[rgba(var(--amber-rgb),0.45)] bg-[rgba(var(--amber-rgb),0.1)] text-[var(--amber)]'
                  : 'border-[var(--line)] text-[var(--dim)] hover:text-[var(--muted)]'
              }`}
            >
              {group.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onToggleProxy}
          className={`ml-1 flex h-[24px] items-center gap-1 whitespace-nowrap rounded-[2px] border px-2 font-mono text-[10px] transition-colors ${
            showProxy
              ? 'border-[rgba(var(--amber-rgb),0.45)] bg-[rgba(var(--amber-rgb),0.1)] text-[var(--amber)]'
              : 'border-[var(--line)] text-[var(--dim)] hover:text-[var(--muted)]'
          }`}
          title="显示反向代理链路"
        >
          <Zap size={10} /> 反代
        </button>
      </div>
      )}

      <span className="ml-auto hidden whitespace-nowrap font-mono text-[10px] tracking-[0.1em] text-[var(--dim)] xl:block">
        {rackView
          ? '拖动机柜分组可调整位置'
          : layoutMode === 'tree'
            ? '拖拽排序 · 双击改名 · 右键更多'
            : '拖拽微调 · 双击改名 · 右键更多'}
      </span>

      <div className="ml-auto flex shrink-0 items-center gap-2 xl:ml-0">
        <button
          type="button"
          className="btn btn-ghost h-[30px] px-2 xl:px-3"
          onClick={onProbe}
          disabled={probing}
          title="探测所有带 IP 节点的在线状态（每 60 秒自动执行）"
        >
          {probing ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Radar size={13} />
          )}
          <span className="hidden xl:inline">{probing ? '探测中' : '在线探测'}</span>
        </button>
        <button
          type="button"
          className={`btn h-[30px] px-2 xl:px-3 ${
            rackView
              ? 'border-[rgba(var(--amber-rgb),0.45)] bg-[rgba(var(--amber-rgb),0.1)] text-[var(--amber)]'
              : 'btn-ghost'
          }`}
          onClick={onToggleRackView}
          title="仅显示硬件并按机柜分组"
        >
          <Server size={13} />
          <span className="hidden xl:inline">{rackView ? '逻辑视图' : '机柜视图'}</span>
        </button>
        <button type="button" className="btn btn-ghost h-[30px] px-2 xl:px-3" onClick={onToggleGroups} title="展开/折叠全部 Docker 分组">
          <LayoutGrid size={13} />
          <span className="hidden xl:inline">{allCollapsed ? '展开分组' : '折叠分组'}</span>
        </button>
        <button
          type="button"
          className="btn h-[30px] px-2 xl:px-3 disabled:opacity-40"
          onClick={onAutoLayout}
          disabled={rackView}
          title={
            rackView
              ? '机柜视图不可用'
              : layoutMode === 'tree'
                ? '自动布局'
                : '重置当前布局的手动拖动'
          }
        >
          <Zap size={13} /> <span className="hidden xl:inline">自动布局</span>
        </button>
        <button type="button" className="btn btn-ghost h-[30px] px-2" onClick={onFitView} title="适应画布">
          <Maximize2 size={14} />
        </button>
        <button type="button" className="btn btn-primary h-[30px]" onClick={onAdd}>
          <Plus size={14} /> 新增设备
        </button>
      </div>
    </div>
  );
}
