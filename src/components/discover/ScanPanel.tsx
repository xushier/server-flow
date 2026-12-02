import { Fragment, useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, Play, Square, Waypoints } from 'lucide-react';
import { api, startScan } from '@/lib/api';
import { kindMeta } from '@/lib/kinds';
import { useTopologyStore } from '@/store/useTopologyStore';
import type { ScanResult } from '../../../shared/types';
import ParentPicker from './ParentPicker';

interface LogLine {
  id: number;
  time: string;
  text: string;
  tone: 'info' | 'hit' | 'error';
}

let logSeed = 0;

export default function ScanPanel() {
  const nodes = useTopologyStore((state) => state.nodes);
  const bulkAdd = useTopologyStore((state) => state.bulkAdd);
  const saving = useTopologyStore((state) => state.saving);

  const [cidr, setCidr] = useState('10.10.10.0/24');
  const [portText, setPortText] = useState('');
  const [timeoutMs, setTimeoutMs] = useState(800);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState<ScanResult[]>([]);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [addMode, setAddMode] = useState<'host' | 'service'>('host');
  const [parentId, setParentId] = useState('');
  const closer = useRef<null | (() => void)>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .discoverInfo()
      .then((info) => {
        setPortText(info.ports.join(','));
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logs]);

  useEffect(() => () => closer.current?.(), []);

  const pushLog = (text: string, tone: LogLine['tone'] = 'info') => {
    logSeed += 1;
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setLogs((prev) => [...prev.slice(-160), { id: logSeed, time, text, tone }]);
  };

  const start = () => {
    if (running) return;
    setResults([]);
    setSelected(new Set());
    setExpanded(new Set());
    setProgress({ done: 0, total: 0 });
    setLogs([]);
    setRunning(true);
    pushLog(`开始扫描 ${cidr}，端口 ${portText.trim() || '默认'}`);
    closer.current = startScan(
      {
        cidr,
        ports: portText.trim(),
        timeout: timeoutMs,
      },
      {
        onProgress: (done, total) => setProgress({ done, total }),
        onHost: (host) => {
          setResults((prev) => [...prev, host]);
          const groups = host.serviceGroups ?? [];
          const serviceText = groups.length
            ? `${groups
                .slice(0, 4)
                .map((group) => group.name)
                .join(' / ')}${groups.length > 4 ? ` 等 ${groups.length} 个服务` : ''}`
            : host.openPorts.join('/') || '无开放端口';
          pushLog(
            `发现 ${host.ip}${host.hostname ? ` · ${host.hostname}` : ''} · ${serviceText}`,
            'hit',
          );
        },
        onDone: (list) => {
          setRunning(false);
          setResults(list);
          pushLog(`扫描完成，命中 ${list.length} 台设备`, 'hit');
        },
        onError: (message) => {
          setRunning(false);
          pushLog(message, 'error');
        },
      },
    );
  };

  const stop = () => {
    closer.current?.();
    setRunning(false);
    pushLog('已手动停止扫描', 'error');
  };

  const deviceNameOf = (item: ScanResult) =>
    item.hostname ? item.hostname.split('.')[0] : `host-${item.ip.split('.').pop()}`;

  const portsOf = (item: ScanResult, ports: number[]) =>
    ports.map((port) => ({
      port,
      protocol: 'tcp' as const,
      service: item.services?.find((service) => service.port === port)?.name,
    }));

  const groupSummary = (item: ScanResult) => {
    const groups = item.serviceGroups ?? [];
    if (!groups.length) return '—';
    const names = groups.slice(0, 2).map((group) => group.name).join(' · ');
    return groups.length > 2 ? `${names} +${groups.length - 2}` : names;
  };

  const addSelected = async () => {
    const picked = results.filter((item) => selected.has(item.ip));
    if (!picked.length) return;
    const inputs = picked.map((item) => {
      const base = {
        name: deviceNameOf(item),
        kind: item.guessedKind,
        ip: item.ip,
        mac: item.mac,
        status: 'online' as const,
        ports: portsOf(item, item.openPorts),
        tags: ['自动发现'],
        notes: `扫描发现于 ${new Date().toLocaleString('zh-CN')}`,
      };
      if (addMode === 'host') return base;
      return {
        ...base,
        children: (item.serviceGroups ?? []).map((group) => ({
          name: group.name,
          kind: group.kind,
          ip: item.ip,
          status: 'online' as const,
          ports: portsOf(item, group.ports),
          tags: ['自动发现', '服务'],
          notes: `扫描识别端口：${group.ports.join(', ')}`,
        })),
      };
    });
    await bulkAdd(inputs, parentId || null);
    setSelected(new Set());
  };

  const toggleAll = () => {
    if (selected.size === results.length) setSelected(new Set());
    else setSelected(new Set(results.map((item) => item.ip)));
  };

  const hostCount = nodes.filter((node) => node.kind === 'host').length;
  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      <div className="panel flex flex-col gap-3 p-4">
        <div>
          <div className="font-display text-[13px] font-semibold">扫描参数</div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
            ICMP 与 TCP 端口双重探测，屏蔽 ping 的设备也能被发现；同一 IP 的端口会按服务自动聚合。
          </p>
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="label-xs">扫描范围（CIDR / 单个 IP）</span>
          <input
            value={cidr}
            onChange={(event) => setCidr(event.target.value)}
            placeholder="192.168.1.0/24 或 192.168.1.10"
            className="field"
          />
          <span className="text-[10px] leading-relaxed text-[var(--dim)]">
            只填 IP 时按单机扫描；扫描网段需带掩码，如 192.168.1.0/24。
          </span>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="label-xs">探测端口（逗号 / 范围）</span>
          <input
            value={portText}
            onChange={(event) => setPortText(event.target.value)}
            placeholder="22,80,443,8000-8100 或 all"
            className="field"
          />
          <span className="text-[10px] leading-relaxed text-[var(--dim)]">
            8000-8100 表示连续范围，all 表示 1-65535；全端口建议配合 /32 单机扫描。
          </span>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="label-xs">单机超时（毫秒）</span>
          <input
            value={timeoutMs}
            onChange={(event) => setTimeoutMs(Number(event.target.value.replace(/[^\d]/g, '')) || 800)}
            className="field"
          />
        </label>

        <ParentPicker value={parentId} onChange={setParentId} label="新设备归入" />

        <div className="flex flex-col gap-1.5">
          <span className="label-xs">添加方式</span>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              aria-pressed={addMode === 'host'}
              onClick={() => setAddMode('host')}
              className={`rounded-[2px] border px-2 py-1.5 font-mono text-[10px] transition-colors ${
                addMode === 'host'
                  ? 'border-[var(--amber)] bg-[rgba(var(--amber-rgb),0.1)] text-[var(--amber)]'
                  : 'border-[var(--line)] text-[var(--muted)] hover:border-[var(--line-strong)]'
              }`}
            >
              合并设备
            </button>
            <button
              type="button"
              aria-pressed={addMode === 'service'}
              onClick={() => setAddMode('service')}
              className={`rounded-[2px] border px-2 py-1.5 font-mono text-[10px] transition-colors ${
                addMode === 'service'
                  ? 'border-[var(--amber)] bg-[rgba(var(--amber-rgb),0.1)] text-[var(--amber)]'
                  : 'border-[var(--line)] text-[var(--muted)] hover:border-[var(--line-strong)]'
              }`}
            >
              按服务拆分
            </button>
          </div>
          <span className="text-[10px] leading-relaxed text-[var(--dim)]">
            {addMode === 'host'
              ? '每台主机生成一个节点，所有开放端口记录在该节点上。'
              : '每台主机生成父节点，每个服务生成独立子节点；多端口服务已自动合并。'}
          </span>
        </div>

        <div className="mt-1 flex gap-2">
          {running ? (
            <button type="button" className="btn flex-1" onClick={stop}>
              <Square size={12} /> 停止扫描
            </button>
          ) : (
            <button type="button" className="btn btn-primary flex-1" onClick={start}>
              <Play size={13} /> 开始扫描
            </button>
          )}
        </div>

        <div className="mt-2 border-t border-[var(--line)] pt-3">
          <div className="flex items-center justify-between font-mono text-[9px] text-[var(--dim)]">
            <span>PROGRESS</span>
            <span>{percent}%</span>
          </div>
          <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-[var(--line)]">
            <div
              className="h-full bg-[var(--amber)] transition-all duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="mt-1.5 font-mono text-[9px] text-[var(--dim)]">
            {progress.done} / {progress.total || '—'} hosts
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-2.5">
            <span className="flex items-center gap-2 font-display text-[12px] font-semibold">
              <Waypoints size={13} className="text-[var(--teal)]" /> 扫描日志
            </span>
            {running && (
              <span className="flex items-center gap-1.5 font-mono text-[9px] text-[var(--amber)]">
                <Loader2 size={10} className="animate-spin" /> SCANNING
              </span>
            )}
          </div>
          <div ref={logRef} className="scan-log h-[168px] overflow-y-auto bg-[var(--surface-sunken)] px-4 py-3">
            {logs.length === 0 && (
              <div className="text-[var(--dim)]">
                等待扫描… 本机网段会自动填入，默认端口覆盖 PVE / NAS / Docker 常用服务。
              </div>
            )}
            {logs.map((line) => (
              <div key={line.id} className="flex gap-2">
                <span className="shrink-0 text-[var(--dim)]">{line.time}</span>
                <span
                  className={
                    line.tone === 'hit'
                      ? 'text-[var(--green)]'
                      : line.tone === 'error'
                        ? 'text-[var(--red)]'
                        : 'text-[var(--muted)]'
                  }
                >
                  {line.text}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-2.5">
            <span className="font-display text-[12px] font-semibold">
              发现结果 <span className="ml-1 font-mono text-[10px] text-[var(--dim)]">{results.length}</span>
            </span>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-ghost h-[26px]" onClick={toggleAll} disabled={!results.length}>
                全选
              </button>
              <button
                type="button"
                className="btn btn-primary h-[26px]"
                disabled={!selected.size || saving}
                onClick={() => void addSelected()}
              >
                加入拓扑 {selected.size ? `(${selected.size})` : ''}
              </button>
            </div>
          </div>

          <div className="max-h-[300px] overflow-auto">
            <table className="w-full min-w-[860px] border-collapse text-left">
              <thead className="sticky top-0 bg-[var(--panel-2)] font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--dim)]">
                <tr>
                  <th className="w-9 px-3 py-2" />
                  <th className="px-2 py-2 font-normal">IP</th>
                  <th className="px-2 py-2 font-normal">主机名</th>
                  <th className="px-2 py-2 font-normal">推断类型</th>
                  <th className="px-2 py-2 font-normal">服务分组</th>
                  <th className="px-2 py-2 font-normal">开放端口</th>
                  <th className="px-2 py-2 font-normal">MAC</th>
                  <th className="px-2 py-2 font-normal">延迟</th>
                </tr>
              </thead>
              <tbody>
                {results.map((item) => {
                  const meta = kindMeta(item.guessedKind);
                  const groups = item.serviceGroups ?? [];
                  const isExpanded = expanded.has(item.ip);
                  return (
                    <Fragment key={item.ip}>
                      <tr
                        className="cursor-pointer border-b border-[var(--line-hair)] hover:bg-[var(--hover-bg-soft)]"
                        onClick={() =>
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.ip)) next.delete(item.ip);
                            else next.add(item.ip);
                            return next;
                          })
                        }
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={selected.has(item.ip)}
                            onChange={() => undefined}
                            className="h-3 w-3 accent-[var(--amber)]"
                          />
                        </td>
                        <td className="px-2 py-2 font-mono text-[11px] text-[var(--text)]">
                          {item.ip}
                        </td>
                        <td className="max-w-[160px] truncate px-2 py-2 text-[11px] text-[var(--muted)]">
                          {item.hostname ?? '—'}
                        </td>
                        <td className="px-2 py-2">
                          <span
                            className="chip h-[20px] px-1.5 text-[9px]"
                            style={{ color: meta.color }}
                            title={meta.label}
                          >
                            {meta.short}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-[10px] text-[var(--muted)]">
                          {groups.length ? (
                            <button
                              type="button"
                              className="flex max-w-[200px] items-center gap-1 text-left hover:text-[var(--amber)]"
                              title="展开服务分组"
                              onClick={(event) => {
                                event.stopPropagation();
                                setExpanded((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(item.ip)) next.delete(item.ip);
                                  else next.add(item.ip);
                                  return next;
                                });
                              }}
                            >
                              <span className="truncate">{groupSummary(item)}</span>
                              <ChevronDown
                                size={11}
                                className={`shrink-0 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                              />
                            </button>
                          ) : (
                            item.services?.map((service) => service.name).join(' · ') || '—'
                          )}
                        </td>
                        <td className="px-2 py-2 font-mono text-[10px] text-[var(--muted)]">
                          {item.openPorts.join(', ') || '—'}
                        </td>
                        <td className="px-2 py-2 font-mono text-[10px] text-[var(--dim)]">
                          {item.mac ?? '—'}
                        </td>
                        <td className="px-2 py-2 font-mono text-[10px] text-[var(--dim)]">
                          {item.latencyMs ? `${item.latencyMs}ms` : '—'}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="border-b border-[var(--line-hair)] bg-[var(--surface-sunken)]">
                          <td colSpan={8} className="px-3 py-2.5">
                            {groups.length ? (
                              <>
                                <div className="flex flex-wrap gap-1.5">
                                  {groups.map((group) => (
                                    <span key={group.id} className="chip h-[22px] px-2 text-[10px]">
                                      <span className="text-[var(--text)]">{group.name}</span>
                                      <span className="text-[var(--amber)]">
                                        :{group.ports.join('/')}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                                <div className="mt-1.5 font-mono text-[9px] text-[var(--dim)]">
                                  共 {groups.length} 个服务 · 选择「按服务拆分」添加时，每个服务会生成该设备下的子节点
                                </div>
                              </>
                            ) : (
                              <span className="font-mono text-[10px] text-[var(--dim)]">
                                未发现开放端口，仅通过存活探测识别
                              </span>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {!results.length && (
              <div className="px-4 py-10 text-center font-mono text-[10px] text-[var(--dim)]">
                {running ? '正在探测主机…' : '暂无结果，先运行一次扫描'}
              </div>
            )}
          </div>
          <div className="border-t border-[var(--line)] px-4 py-2 font-mono text-[9px] text-[var(--dim)]">
            已建模 {hostCount} 台 PVE 主机 · 扫描结果默认标记「在线」
          </div>
        </div>
      </div>
    </div>
  );
}
