import { useEffect, useMemo, useState } from 'react';
import { Boxes, Cable, Loader2, Plus, ShieldAlert, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useTopologyStore } from '@/store/useTopologyStore';
import type { DockerContainerInfo, DockerDiscoveryResult } from '../../../shared/types';
import ParentPicker from './ParentPicker';

interface DockerSource {
  id: string;
  mode: 'socket' | 'tcp';
  socketPath?: string;
  host?: string;
  port?: number;
  secure?: boolean;
  parentId: string;
}

interface ContainerRow {
  key: string;
  source: DockerSource;
  container: DockerContainerInfo;
}

const newSourceId = () =>
  `ds-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

const sourceKey = (source: DockerSource) =>
  source.mode === 'socket'
    ? `socket:${source.socketPath}`
    : `tcp:${source.host}:${source.port}:${source.secure ? 1 : 0}`;

const sourceLabel = (source: DockerSource) =>
  source.mode === 'socket' ? source.socketPath ?? '' : `${source.host}:${source.port}`;

export default function DockerPanel() {
  const nodes = useTopologyStore((state) => state.nodes);
  const bulkAdd = useTopologyStore((state) => state.bulkAdd);
  const saving = useTopologyStore((state) => state.saving);

  const [mode, setMode] = useState<'socket' | 'tcp'>('socket');
  const [socketPath, setSocketPath] = useState('/var/run/docker.sock');
  const [host, setHost] = useState('127.0.0.1');
  const [port, setPort] = useState(2375);
  const [secure, setSecure] = useState(false);
  const [parentId, setParentId] = useState('');
  const [sources, setSources] = useState<DockerSource[]>([]);
  const [results, setResults] = useState<Record<string, DockerDiscoveryResult>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loadingAll, setLoadingAll] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const parents = useMemo(
    () => nodes.filter((node) => ['lxc', 'vm', 'nas'].includes(node.kind)),
    [nodes],
  );

  useEffect(() => {
    if (parentId || !parents.length) return;
    const preferred = parents.find((node) => /fnos|飞牛/i.test(node.name)) ?? parents[0];
    setParentId(preferred.id);
  }, [parents, parentId]);

  /** 同一宿主下的同名 Docker 节点视为已存在，不同宿主允许重名 */
  const existingKeys = useMemo(
    () =>
      new Set(
        nodes
          .filter((node) => node.kind === 'docker')
          .map((node) => `${node.parentId ?? ''}::${node.name.toLowerCase()}`),
      ),
    [nodes],
  );
  const isExisting = (source: DockerSource, container: DockerContainerInfo) =>
    existingKeys.has(`${source.parentId ?? ''}::${container.name.toLowerCase()}`);

  const rows = useMemo<ContainerRow[]>(() => {
    const list: ContainerRow[] = [];
    sources.forEach((source) => {
      (results[source.id]?.containers ?? []).forEach((container) => {
        list.push({ key: `${source.id}::${container.id}`, source, container });
      });
    });
    return list;
  }, [sources, results]);

  const importable = useMemo(
    () => rows.filter((row) => !isExisting(row.source, row.container)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, existingKeys],
  );

  const buildCurrent = (): DockerSource | null => {
    if (mode === 'socket') {
      const path = socketPath.trim();
      if (!path) {
        setError('请填写 Socket 路径');
        return null;
      }
      return { id: newSourceId(), mode, socketPath: path, parentId };
    }
    const address = host.trim();
    if (!address) {
      setError('请填写 Docker API 地址');
      return null;
    }
    return {
      id: newSourceId(),
      mode,
      host: address,
      port: Number(port) || 2375,
      secure,
      parentId,
    };
  };

  const addSource = () => {
    setError('');
    const source = buildCurrent();
    if (!source) return;
    if (sources.some((item) => sourceKey(item) === sourceKey(source))) {
      setError('该接入源已在列表中');
      return;
    }
    setSources((prev) => [...prev, source]);
  };

  const removeSource = (id: string) => {
    setSources((prev) => prev.filter((item) => item.id !== id));
    setResults((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setSelected((prev) => new Set([...prev].filter((key) => !key.startsWith(`${id}::`))));
  };

  const connectAll = async () => {
    setError('');
    let list = sources;
    if (!list.length) {
      const source = buildCurrent();
      if (!source) return;
      list = [source];
      setSources(list);
    }
    setLoadingAll(true);
    const nextResults: Record<string, DockerDiscoveryResult> = {};
    const nextErrors: Record<string, string> = {};
    await Promise.all(
      list.map(async (source) => {
        try {
          nextResults[source.id] = await api.discoverDocker({
            mode: source.mode,
            socketPath: source.mode === 'socket' ? source.socketPath : undefined,
            host: source.mode === 'tcp' ? source.host : undefined,
            port: source.mode === 'tcp' ? source.port : undefined,
            secure: source.mode === 'tcp' ? source.secure : undefined,
          });
        } catch (err) {
          nextErrors[source.id] = (err as Error).message;
        }
      }),
    );
    setResults(nextResults);
    setErrors(nextErrors);
    const defaults = new Set<string>();
    list.forEach((source) => {
      (nextResults[source.id]?.containers ?? []).forEach((container) => {
        if (container.state !== 'running') return;
        if (existingKeys.has(`${source.parentId ?? ''}::${container.name.toLowerCase()}`)) return;
        defaults.add(`${source.id}::${container.id}`);
      });
    });
    setSelected(defaults);
    setLoadingAll(false);
  };

  const importSelected = async () => {
    const picked = rows.filter(
      (row) => selected.has(row.key) && !isExisting(row.source, row.container),
    );
    if (!picked.length) return;
    const groups = new Map<string, { source: DockerSource; containers: DockerContainerInfo[] }>();
    picked.forEach((row) => {
      const group = groups.get(row.source.id) ?? { source: row.source, containers: [] };
      group.containers.push(row.container);
      groups.set(row.source.id, group);
    });
    for (const { source, containers } of groups.values()) {
      const label = sourceLabel(source);
      await bulkAdd(
        containers.map((container) => ({
          name: container.name,
          kind: 'docker' as const,
          status: (container.state === 'running' ? 'online' : 'offline') as 'online' | 'offline',
          ports: container.ports.map((item) => ({
            port: item.privatePort,
            protocol: (item.type === 'udp' ? 'udp' : 'tcp') as 'tcp' | 'udp',
            service: item.publicPort ? `宿主 ${item.publicPort}` : undefined,
          })),
          tags: ['Docker', ...(container.composeProject ? [container.composeProject] : [])],
          notes: [
            `Docker 导入（${label}） · ${container.image}`,
            container.status,
            container.composeProject
              ? `Compose ${container.composeProject}/${container.composeService ?? ''}`
              : '',
            container.networks.length ? `网络 ${container.networks.join(' / ')}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
          meta: {
            image: container.image,
            state: container.state,
            ...(container.composeProject ? { compose: container.composeProject } : {}),
            ...(container.networks.length ? { network: container.networks.join(',') } : {}),
          },
        })),
        source.parentId || null,
      );
    }
    setSelected(new Set());
  };

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const toggleAll = () => {
    if (selected.size === importable.length) setSelected(new Set());
    else setSelected(new Set(importable.map((row) => row.key)));
  };

  const importableSelected = importable.filter((row) => selected.has(row.key)).length;
  const connectedSources = sources.filter((source) => results[source.id]);
  const totalRunning = connectedSources.reduce(
    (total, source) => total + (results[source.id]?.info.running ?? 0),
    0,
  );
  const totalContainers = connectedSources.reduce(
    (total, source) => total + (results[source.id]?.info.containers ?? 0),
    0,
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
      <div className="panel flex flex-col gap-3 p-4">
        <div>
          <div className="font-display text-[13px] font-semibold">连接 Docker 守护进程</div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
            可添加多个 Socket / TCP 源，一次性读取并合并容器清单，按各自宿主导入拓扑。
          </p>
        </div>

        <div className="flex overflow-hidden rounded-[2px] border border-[var(--line)]">
          {(
            [
              { key: 'socket' as const, label: 'Socket', icon: Boxes },
              { key: 'tcp' as const, label: 'TCP API', icon: Cable },
            ]
          ).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setMode(key)}
              className={`flex flex-1 items-center justify-center gap-1.5 py-2 text-[11px] transition-colors ${
                mode === key
                  ? 'bg-[rgba(var(--amber-rgb),0.1)] text-[var(--amber)]'
                  : 'text-[var(--muted)] hover:bg-[var(--hover-bg)]'
              }`}
            >
              <Icon size={12} />
              {label}
            </button>
          ))}
        </div>

        {mode === 'socket' ? (
          <label className="flex flex-col gap-1.5">
            <span className="label-xs">Socket 路径</span>
            <input
              value={socketPath}
              onChange={(event) => setSocketPath(event.target.value)}
              placeholder="/var/run/docker.sock"
              className="field"
            />
          </label>
        ) : (
          <div className="grid grid-cols-[1fr_88px] gap-2">
            <label className="flex flex-col gap-1.5">
              <span className="label-xs">Docker API 地址</span>
              <input
                value={host}
                onChange={(event) => setHost(event.target.value)}
                placeholder="192.168.1.33"
                className="field"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="label-xs">端口</span>
              <input
                value={port}
                onChange={(event) =>
                  setPort(Number(event.target.value.replace(/[^\d]/g, '')) || 2375)
                }
                className="field"
              />
            </label>
          </div>
        )}

        {mode === 'tcp' && (
          <label className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
            <input
              type="checkbox"
              checked={secure}
              onChange={(event) => {
                setSecure(event.target.checked);
                setPort(event.target.checked ? 2376 : 2375);
              }}
              className="h-3 w-3 accent-[var(--amber)]"
            />
            使用 TLS（自签证书不校验）
          </label>
        )}

        <ParentPicker
          value={parentId}
          onChange={setParentId}
          kinds={['lxc', 'vm', 'nas']}
          label="归入 Docker 宿主"
        />

        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-ghost flex-1"
            onClick={addSource}
            disabled={loadingAll}
          >
            <Plus size={12} />
            添加接入源
          </button>
          <button
            type="button"
            className="btn btn-primary flex-1"
            onClick={() => void connectAll()}
            disabled={loadingAll}
          >
            {loadingAll ? <Loader2 size={12} className="animate-spin" /> : <Cable size={12} />}
            {sources.length > 1 ? `连接 ${sources.length} 个源` : '连接并读取'}
          </button>
        </div>

        {sources.length > 0 && (
          <div className="flex flex-col gap-1.5 rounded-[2px] border border-[var(--line)] p-2">
            <div className="label-xs">已添加接入源 · {sources.length}</div>
            {sources.map((source) => {
              const info = results[source.id]?.info;
              const sourceError = errors[source.id];
              const parent = nodes.find((node) => node.id === source.parentId);
              return (
                <div key={source.id} className="flex items-start gap-2">
                  <span
                    className={`mt-[3px] h-[5px] w-[5px] shrink-0 rounded-full ${
                      info ? 'bg-[var(--green)]' : sourceError ? 'bg-[var(--red)]' : 'bg-[var(--dim)]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-[9px] text-[var(--text)]">
                      {sourceLabel(source)}
                      {source.secure ? ' · TLS' : ''}
                    </div>
                    <div
                      className={`truncate text-[9px] ${sourceError ? 'text-[var(--red)]' : 'text-[var(--dim)]'}`}
                      title={sourceError ?? undefined}
                    >
                      {parent?.name ?? '未指定宿主'}
                      {info ? ` · 运行 ${info.running}/${info.containers}` : ''}
                      {sourceError ? ` · ${sourceError}` : info ? '' : ' · 待连接'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeSource(source.id)}
                    className="text-[var(--dim)] transition-colors hover:text-[var(--red)]"
                    title="移除接入源"
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-[2px] border border-[rgba(228,106,82,0.35)] bg-[rgba(228,106,82,0.06)] px-2.5 py-2 text-[10px] leading-relaxed text-[var(--red)]">
            <ShieldAlert size={12} className="mt-[1px] shrink-0" />
            {error}
          </div>
        )}

        <div className="mt-1 border-t border-[var(--line)] pt-3 font-mono text-[9px] leading-relaxed text-[var(--dim)]">
          Linux 默认 /var/run/docker.sock；Windows Docker Desktop 使用
          //./pipe/docker_engine。TCP 需在宿主机开启 2375/2376 端口。
        </div>
      </div>

      <div className="panel flex min-w-0 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-2.5">
          <span className="flex items-center gap-2 font-display text-[12px] font-semibold">
            <Boxes size={13} className="text-[var(--teal)]" /> 容器清单
          </span>
          {sources.length > 0 && (
            <span className="chip h-[20px] px-1.5 text-[9px]">源 {sources.length}</span>
          )}
          {connectedSources.length > 0 && (
            <span className="font-mono text-[9px] text-[var(--dim)]">
              运行中 {totalRunning} / 共 {totalContainers}
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <span className="font-mono text-[9px] text-[var(--dim)]">
              {importableSelected} / {importable.length} 可导入
            </span>
            <button
              type="button"
              className="btn btn-ghost h-[26px]"
              onClick={toggleAll}
              disabled={!importable.length}
            >
              全选
            </button>
            <button
              type="button"
              className="btn btn-primary h-[26px]"
              disabled={!importableSelected || saving}
              onClick={() => void importSelected()}
            >
              导入选中
            </button>
          </div>
        </div>

        <div className="max-h-[440px] overflow-auto">
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead className="sticky top-0 bg-[var(--panel-2)] font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--dim)]">
              <tr>
                <th className="w-9 px-3 py-2" />
                <th className="px-2 py-2 font-normal">来源</th>
                <th className="px-2 py-2 font-normal">容器名</th>
                <th className="px-2 py-2 font-normal">镜像</th>
                <th className="px-2 py-2 font-normal">状态</th>
                <th className="px-2 py-2 font-normal">端口</th>
                <th className="px-2 py-2 font-normal">网络</th>
                <th className="px-2 py-2 font-normal">Compose</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, source, container }) => {
                const existing = isExisting(source, container);
                const checked = selected.has(key);
                return (
                  <tr
                    key={key}
                    className={`cursor-pointer border-b border-[var(--line-hair)] hover:bg-[var(--hover-bg-soft)] ${
                      existing ? 'opacity-45' : ''
                    }`}
                    onClick={() => {
                      if (!existing) toggle(key);
                    }}
                  >
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={existing}
                        onChange={() => undefined}
                        className="h-3 w-3 accent-[var(--amber)]"
                      />
                    </td>
                    <td
                      className="max-w-[120px] truncate px-2 py-2 font-mono text-[9px] text-[var(--dim)]"
                      title={sourceLabel(source)}
                    >
                      {sourceLabel(source)}
                    </td>
                    <td className="max-w-[180px] truncate px-2 py-2 text-[11px] text-[var(--text)]">
                      {container.name}
                      {existing && (
                        <span className="ml-1.5 font-mono text-[8px] text-[var(--dim)]">
                          已存在
                        </span>
                      )}
                    </td>
                    <td className="max-w-[180px] truncate px-2 py-2 font-mono text-[9px] text-[var(--muted)]">
                      {container.image}
                    </td>
                    <td className="px-2 py-2">
                      <span className="flex items-center gap-1.5 text-[10px] text-[var(--muted)]">
                        <span
                          className="h-[5px] w-[5px] rounded-full"
                          style={{
                            background:
                              container.state === 'running' ? 'var(--green)' : 'var(--dim)',
                          }}
                        />
                        {container.state}
                      </span>
                    </td>
                    <td className="max-w-[160px] truncate px-2 py-2 font-mono text-[9px] text-[var(--muted)]">
                      {container.ports
                        .map((item) =>
                          item.publicPort
                            ? `${item.publicPort}→${item.privatePort}`
                            : `${item.privatePort}`,
                        )
                        .join(', ') || '—'}
                    </td>
                    <td className="max-w-[140px] truncate px-2 py-2 font-mono text-[9px] text-[var(--dim)]">
                      {container.networks.join(', ') || '—'}
                    </td>
                    <td className="max-w-[120px] truncate px-2 py-2 font-mono text-[9px] text-[var(--dim)]">
                      {container.composeProject ?? '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && (
            <div className="px-4 py-12 text-center font-mono text-[10px] text-[var(--dim)]">
              {loadingAll
                ? '正在读取 Docker 容器…'
                : sources.length
                  ? '点击「连接并读取」获取各源容器清单'
                  : '尚未连接，选择 Socket 或 TCP 后读取'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
