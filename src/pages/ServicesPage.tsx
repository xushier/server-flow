import { useEffect, useMemo, useState } from 'react';
import { ArrowDownAZ, ArrowUpAZ, ExternalLink, Loader2, Radar, Search } from 'lucide-react';
import AppShell from '@/components/layout/AppShell';
import NodeDrawer from '@/components/topology/NodeDrawer';
import { useTopologyStore } from '@/store/useTopologyStore';
import { KIND_OPTIONS, STATUS_LABELS, kindMeta } from '@/lib/kinds';
import { PROTOCOL_LABELS } from '../../shared/types';
import type { TopoNode } from '../../shared/types';

const statusColor: Record<string, string> = {
  online: 'var(--green)',
  offline: 'var(--red)',
  unknown: 'var(--amber)',
};

export default function ServicesPage() {
  const nodes = useTopologyStore((state) => state.nodes);
  const loaded = useTopologyStore((state) => state.loaded);
  const select = useTopologyStore((state) => state.select);
  const selectedId = useTopologyStore((state) => state.selectedId);
  const probing = useTopologyStore((state) => state.probing);
  const probeStatus = useTopologyStore((state) => state.probeStatus);
  const [keyword, setKeyword] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [asc, setAsc] = useState(true);

  // 打开服务清单时探测一次，之后每 60 秒在页面可见时自动更新在线状态
  useEffect(() => {
    if (!loaded) return;
    void probeStatus(true);
    const timer = window.setInterval(() => {
      if (!document.hidden) void probeStatus(true);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [loaded, probeStatus]);

  const parentName = useMemo(() => {
    const map = new Map<string, string>();
    nodes.forEach((node) => map.set(node.id, node.name));
    return map;
  }, [nodes]);

  const rows = useMemo(() => {
    const keywordLower = keyword.trim().toLowerCase();
    return nodes
      .filter((node) => node.kind !== 'internet')
      .filter((node) => kindFilter === 'all' || node.kind === kindFilter)
      .filter((node) => statusFilter === 'all' || (node.status ?? 'unknown') === statusFilter)
      .filter(
        (node) =>
          !keywordLower ||
          node.name.toLowerCase().includes(keywordLower) ||
          (node.ip ?? '').includes(keywordLower) ||
          (node.proxies ?? []).some((proxy) => proxy.domain.toLowerCase().includes(keywordLower)) ||
          (node.tags ?? []).some((tag) => tag.toLowerCase().includes(keywordLower)),
      )
      .sort((a, b) => (asc ? 1 : -1) * a.name.localeCompare(b.name, 'zh-CN'));
  }, [nodes, keyword, kindFilter, statusFilter, asc]);

  const stats = useMemo(() => {
    const proxies = nodes.reduce((acc, node) => acc + (node.proxies?.length ?? 0), 0);
    const services = nodes.filter((node) => (node.ports?.length ?? 0) > 0 || (node.proxies?.length ?? 0) > 0);
    const abnormal = nodes.filter((node) => node.status === 'offline').length;
    const containers = nodes.filter((node) => node.kind === 'docker').length;
    return [
      { label: 'NODES', title: '拓扑节点', value: nodes.length, hint: '含分组与网络设备' },
      { label: 'SERVICES', title: '对外服务', value: services.length, hint: `${containers} 个容器已建模` },
      { label: 'PROXIES', title: '反代规则', value: proxies, hint: '按域名转发' },
      { label: 'ABNORMAL', title: '离线设备', value: abnormal, hint: '需要复核', tone: abnormal > 0 },
    ];
  }, [nodes]);

  const selectedNode = nodes.find((node) => node.id === selectedId) ?? null;

  return (
    <AppShell
      title="服务清单"
      subtitle="所有内网地址、端口与反代域名的唯一台账"
      crumb="HOME LAB / SERVICES"
    >
      <div className="h-full overflow-y-auto px-6 py-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((stat, index) => (
            <div
              key={stat.label}
              className="panel animate-fade-up px-4 py-3.5"
              style={{ animationDelay: `${index * 60}ms` }}
            >
              <div className="flex items-center justify-between">
                <span className="label-xs">{stat.label}</span>
                <span className="h-[5px] w-[5px] rounded-full bg-[var(--line-strong)]" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span
                  className={`font-display text-[26px] font-semibold leading-none tabular-nums ${
                    stat.tone ? 'text-[var(--amber)]' : 'text-[var(--text)]'
                  }`}
                >
                  {stat.value}
                </span>
                <span className="text-[11px] text-[var(--muted)]">{stat.title}</span>
              </div>
              <div className="mt-1.5 font-mono text-[9px] text-[var(--dim)]">{stat.hint}</div>
            </div>
          ))}
        </div>

        <div className="panel mt-4 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2.5 border-b border-[var(--line)] px-4 py-3">
            <div className="relative w-[260px]">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
              />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索服务 / IP / 域名 / 标签"
                className="field h-[30px] pl-7"
              />
            </div>
            <select
              value={kindFilter}
              onChange={(event) => setKindFilter(event.target.value)}
              className="field h-[30px] w-[132px]"
            >
              <option value="all">全部类型</option>
              {KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="field h-[30px] w-[112px]"
            >
              <option value="all">全部状态</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-ghost h-[30px] px-2.5"
              onClick={() => void probeStatus()}
              disabled={probing}
              title="探测所有带 IP 节点的在线状态（每 60 秒自动执行）"
            >
              {probing ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Radar size={13} />
              )}
              <span className="hidden md:inline">{probing ? '探测中' : '刷新状态'}</span>
            </button>
            <span className="ml-auto font-mono text-[10px] text-[var(--dim)]">
              {rows.length} / {nodes.length} 条记录
            </span>
          </div>

          <div className="max-h-[calc(100vh-320px)] overflow-auto">
            <table className="w-full min-w-[940px] border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-[var(--panel-2)]">
                <tr className="font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--dim)]">
                  <th className="px-4 py-2.5 font-normal">
                    <button
                      type="button"
                      className="flex items-center gap-1 hover:text-[var(--amber)]"
                      onClick={() => setAsc((prev) => !prev)}
                    >
                      服务 / 节点
                      {asc ? <ArrowUpAZ size={11} /> : <ArrowDownAZ size={11} />}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-normal">宿主</th>
                  <th className="px-3 py-2.5 font-normal">内网地址</th>
                  <th className="px-3 py-2.5 font-normal">端口</th>
                  <th className="px-3 py-2.5 font-normal">反向代理</th>
                  <th className="px-3 py-2.5 font-normal">状态</th>
                  <th className="px-3 py-2.5 font-normal">标签</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((node) => (
                  <Row
                    key={node.id}
                    node={node}
                    host={node.parentId ? parentName.get(node.parentId) : undefined}
                    onSelect={() => select(node.id)}
                  />
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <div className="px-4 py-12 text-center">
                <div className="font-mono text-[11px] text-[var(--dim)]">没有匹配的服务</div>
              </div>
            )}
          </div>
        </div>
      </div>

      <NodeDrawer
        key={selectedNode?.id ?? 'none'}
        node={selectedNode}
        onClose={() => select(null)}
      />
    </AppShell>
  );
}

function Row({
  node,
  host,
  onSelect,
}: {
  node: TopoNode;
  host?: string;
  onSelect: () => void;
}) {
  const meta = kindMeta(node.kind);
  const Icon = meta.icon;
  const ports = node.ports ?? [];
  const proxies = node.proxies ?? [];

  return (
    <tr
      onClick={onSelect}
      className="group cursor-pointer border-b border-[var(--line-hair)] transition-colors last:border-none hover:bg-[var(--hover-bg-soft)]"
    >
      <td className="px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border"
            style={{ borderColor: `${meta.color}44`, background: `${meta.color}12`, color: meta.color }}
          >
            <Icon size={12} strokeWidth={1.7} />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[12px] text-[var(--text)] group-hover:text-[var(--amber)]">
              {node.name}
            </div>
            <div className="font-mono text-[9px] tracking-[0.1em] text-[var(--dim)]">
              {meta.short}
            </div>
          </div>
        </div>
      </td>
      <td className="px-3 py-2.5 text-[11px] text-[var(--muted)]">{host ?? '—'}</td>
      <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--muted)]">
        {node.ip ?? '—'}
        {ports[0]?.port ? <span className="text-[var(--amber)]">:{ports[0].port}</span> : null}
      </td>
      <td className="px-3 py-2.5">
        <div className="flex flex-wrap gap-1">
          {ports.slice(0, 3).map((port) => (
            <span key={`${port.port}-${port.protocol}`} className="chip h-[20px] px-1.5 text-[9px]">
              {port.port}/{PROTOCOL_LABELS[port.protocol]}
            </span>
          ))}
          {ports.length > 3 && (
            <span className="chip h-[20px] px-1.5 text-[9px] text-[var(--amber)]">
              +{ports.length - 3}
            </span>
          )}
          {!ports.length && <span className="font-mono text-[10px] text-[var(--dim)]">—</span>}
        </div>
      </td>
      <td className="px-3 py-2.5">
        {proxies.length ? (
          <a
            href={`${proxies[0].scheme ?? 'https'}://${proxies[0].domain}`}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--amber)] hover:underline"
          >
            {proxies[0].domain}
            <ExternalLink size={9} />
          </a>
        ) : (
          <span className="font-mono text-[10px] text-[var(--dim)]">—</span>
        )}
        {proxies.length > 1 && (
          <span className="ml-1 font-mono text-[9px] text-[var(--dim)]">+{proxies.length - 1}</span>
        )}
      </td>
      <td className="px-3 py-2.5">
        <span className="flex items-center gap-1.5 text-[10px] text-[var(--muted)]">
          <span
            className="h-[5px] w-[5px] rounded-full"
            style={{ background: statusColor[node.status ?? 'unknown'] }}
          />
          {STATUS_LABELS[node.status ?? 'unknown']}
        </span>
      </td>
      <td className="px-3 py-2.5">
        <div className="flex gap-1">
          {(node.tags ?? []).slice(0, 2).map((tag) => (
            <span key={tag} className="chip h-[18px] px-1.5 text-[9px]">
              {tag}
            </span>
          ))}
        </div>
      </td>
    </tr>
  );
}
