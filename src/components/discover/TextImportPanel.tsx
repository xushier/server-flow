import { useEffect, useState } from 'react';
import { ClipboardPaste, Loader2, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { useTopologyStore } from '@/store/useTopologyStore';
import type { ParsedImportItem, ProxyImportItem } from '../../../shared/types';
import ParentPicker from './ParentPicker';

const SAMPLE_DOCKER = `jellyfin|0.0.0.0:8096->8096/tcp|Up 3 days
immich_server|0.0.0.0:2283->2283/tcp|Up 12 hours
npm|0.0.0.0:81->81/tcp, 0.0.0.0:443->443/tcp|Up 8 days`;

const SAMPLE_PROXY = `Jellyfin,192.168.1.10:8096,jellyfin.example.com,影音
Immich,192.168.1.10:2283,immich.example.com:8443,相册
qBittorrent,192.168.1.10:8080,qb.example.com,下载
Home Assistant,192.168.1.12:8123,ha.example.com,智能家居`;

type Mode = 'docker' | 'proxy';

export default function TextImportPanel() {
  const nodes = useTopologyStore((state) => state.nodes);
  const bulkAdd = useTopologyStore((state) => state.bulkAdd);
  const saving = useTopologyStore((state) => state.saving);

  const [mode, setMode] = useState<Mode>('docker');
  const [text, setText] = useState('');
  const [items, setItems] = useState<ParsedImportItem[]>([]);
  const [proxies, setProxies] = useState<ProxyImportItem[]>([]);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [parentId, setParentId] = useState('');
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState('');

  const groups = nodes.filter((node) => node.kind === 'dockerGroup');
  useEffect(() => {
    if (mode !== 'docker') return;
    if (!parentId && groups.length) setParentId(groups[0].id);
  }, [groups, parentId, mode]);

  const parent = nodes.find((node) => node.id === parentId);
  const targetKind = parent?.kind === 'dockerGroup' ? 'docker' : 'device';

  const scope = parentId ?? '';
  const existingNames = new Set(
    nodes
      .filter((node) => (node.parentId ?? '') === scope && node.kind !== 'dockerGroup')
      .map((node) => node.name.toLowerCase()),
  );
  const proxyKey = (item: ProxyImportItem) => `${item.name}::${item.domain ?? ''}`;
  const importableProxies = proxies.filter(
    (item) => !existingNames.has(item.name.toLowerCase()),
  );
  const importableProxyCount = importableProxies.filter(
    (item) => !excluded.has(proxyKey(item)),
  ).length;

  const switchMode = (next: Mode) => {
    setMode(next);
    setParentId('');
    setItems([]);
    setProxies([]);
    setExcluded(new Set());
    setError('');
  };

  const parse = async () => {
    setParsing(true);
    setError('');
    try {
      if (mode === 'docker') {
        const data = await api.parseImportText(text);
        setItems(data.items);
        setProxies([]);
      } else {
        const data = await api.parseProxyList(text);
        setProxies(data.items);
        setItems([]);
      }
      setExcluded(new Set());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setParsing(false);
    }
  };

  const importDocker = async () => {
    const picked = items.filter((item) => !excluded.has(item.name));
    if (!picked.length) return;
    await bulkAdd(
      picked.map((item) => ({
        name: item.name,
        kind: targetKind,
        ip: item.ip ?? parent?.ip,
        status: (item.status?.toLowerCase().includes('up') ? 'online' : 'unknown') as
          | 'online'
          | 'unknown',
        ports: item.port ? [{ port: item.port, protocol: 'tcp' as const }] : [],
        tags: ['批量导入'],
        notes: item.image ? `镜像：${item.image}` : undefined,
      })),
      parentId || null,
    );
    setItems([]);
  };

  const importProxies = async () => {
    const picked = importableProxies.filter((item) => !excluded.has(proxyKey(item)));
    if (!picked.length) return;
    await bulkAdd(
      picked.map((item) => {
        const scheme = item.scheme ?? (item.domainPort === 80 ? 'http' : 'https');
        const defaultPort = scheme === 'https' ? 443 : 80;
        const domainHost =
          item.domain && item.domainPort && item.domainPort !== defaultPort
            ? `${item.domain}:${item.domainPort}`
            : item.domain;
        return {
          name: item.name,
          kind: 'device' as const,
          ip: item.targetIp ?? parent?.ip,
          status: 'online' as const,
          ports: item.targetPort
            ? [{ port: item.targetPort, protocol: 'tcp' as const }]
            : [],
          proxies:
            item.domain && item.targetIp
              ? [
                  {
                    domain: domainHost ?? item.domain,
                    targetIp: item.targetIp,
                    targetPort: item.targetPort ?? 0,
                    scheme,
                    provider: 'Lucky',
                    enabled: true,
                  },
                ]
              : [],
          tags: ['反代导入', 'Lucky'],
          notes: item.notes,
        };
      }),
      parentId || null,
    );
    setProxies([]);
  };

  const toggle = (key: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const previewCount = mode === 'docker' ? items.length : proxies.length;
  const importCount = mode === 'docker' ? items.length - excluded.size : importableProxyCount;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="panel flex flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-display text-[13px] font-semibold">
              {mode === 'docker' ? '粘贴容器清单' : '粘贴反向代理清单'}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
              {mode === 'docker' ? (
                <>
                  支持 <span className="font-mono text-[10px]">docker ps --format</span>{' '}
                  的竖线格式、默认表格输出，或用{' '}
                  <span className="font-mono text-[10px]">名称,IP,端口,标签</span> 手写清单。
                </>
              ) : (
                <>
                  每行 <span className="font-mono text-[10px]">服务名, 内网IP:端口, 反代域名[:端口], 备注</span>
                  ，逗号 / Tab / 竖线 / 箭头分隔。Lucky 暂无 API，可在规则列表全选复制后直接粘贴。
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost h-[26px] shrink-0"
            onClick={() => setText(mode === 'docker' ? SAMPLE_DOCKER : SAMPLE_PROXY)}
            title="填入示例"
          >
            <Sparkles size={12} /> 示例
          </button>
        </div>

        <div className="mt-3 flex overflow-hidden rounded-[2px] border border-[var(--line)]">
          {(
            [
              { key: 'docker' as const, label: '容器清单' },
              { key: 'proxy' as const, label: '反代服务清单' },
            ]
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => switchMode(item.key)}
              className={`flex-1 py-2 text-[11px] transition-colors ${
                mode === item.key
                  ? 'bg-[rgba(var(--amber-rgb),0.1)] text-[var(--amber)]'
                  : 'text-[var(--muted)] hover:bg-[var(--hover-bg)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={12}
          placeholder={mode === 'docker' ? SAMPLE_DOCKER : SAMPLE_PROXY}
          className="field mt-3 flex-1 font-mono text-[11px] leading-relaxed"
        />

        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <ParentPicker
            value={parentId}
            onChange={setParentId}
            label={mode === 'docker' ? '导入到' : '导入到（可选）'}
          />
          <button
            type="button"
            className="btn"
            onClick={() => void parse()}
            disabled={!text.trim() || parsing}
          >
            {parsing ? <Loader2 size={13} className="animate-spin" /> : <ClipboardPaste size={13} />}
            解析预览
          </button>
        </div>

        {error && <p className="mt-2 font-mono text-[10px] text-[var(--red)]">{error}</p>}
      </div>

      <div className="panel flex min-w-0 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-2.5">
          <span className="font-display text-[12px] font-semibold">
            解析结果{' '}
            <span className="ml-1 font-mono text-[10px] text-[var(--dim)]">{previewCount}</span>
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[9px] text-[var(--dim)]">
              {mode === 'docker'
                ? `将创建 ${targetKind === 'docker' ? 'Docker 容器' : '设备'} 节点`
                : '将创建带反代地址的服务节点'}
            </span>
            <button
              type="button"
              className="btn btn-primary h-[26px]"
              disabled={!importCount || saving}
              onClick={() => void (mode === 'docker' ? importDocker() : importProxies())}
            >
              导入 {Math.max(0, importCount)} 项
            </button>
          </div>
        </div>

        <div className="max-h-[420px] overflow-auto">
          {mode === 'docker' ? (
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 bg-[var(--panel-2)] font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--dim)]">
                <tr>
                  <th className="w-9 px-3 py-2" />
                  <th className="px-2 py-2 font-normal">名称</th>
                  <th className="px-2 py-2 font-normal">IP</th>
                  <th className="px-2 py-2 font-normal">端口</th>
                  <th className="px-2 py-2 font-normal">镜像 / 状态</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.name}
                    className="cursor-pointer border-b border-[var(--line-hair)] hover:bg-[var(--hover-bg-soft)]"
                    onClick={() => toggle(item.name)}
                  >
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={!excluded.has(item.name)}
                        onChange={() => undefined}
                        className="h-3 w-3 accent-[var(--amber)]"
                      />
                    </td>
                    <td className="max-w-[180px] truncate px-2 py-2 text-[11px] text-[var(--text)]">
                      {item.name}
                    </td>
                    <td className="px-2 py-2 font-mono text-[10px] text-[var(--muted)]">
                      {item.ip ?? parent?.ip ?? '—'}
                    </td>
                    <td className="px-2 py-2 font-mono text-[10px] text-[var(--amber)]">
                      {item.port ?? '—'}
                    </td>
                    <td className="max-w-[160px] truncate px-2 py-2 font-mono text-[9px] text-[var(--dim)]">
                      {item.image ?? item.status ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[620px] border-collapse text-left">
              <thead className="sticky top-0 bg-[var(--panel-2)] font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--dim)]">
                <tr>
                  <th className="w-9 px-3 py-2" />
                  <th className="px-2 py-2 font-normal">服务名</th>
                  <th className="px-2 py-2 font-normal">内网目标</th>
                  <th className="px-2 py-2 font-normal">反代地址</th>
                  <th className="px-2 py-2 font-normal">备注</th>
                </tr>
              </thead>
              <tbody>
                {proxies.map((item) => {
                  const key = proxyKey(item);
                  const existing = existingNames.has(item.name.toLowerCase());
                  return (
                    <tr
                      key={key}
                      className={`border-b border-[var(--line-hair)] hover:bg-[var(--hover-bg-soft)] ${
                        existing ? 'opacity-45' : 'cursor-pointer'
                      }`}
                      onClick={() => {
                        if (!existing) toggle(key);
                      }}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={!existing && !excluded.has(key)}
                          disabled={existing}
                          onChange={() => undefined}
                          className="h-3 w-3 accent-[var(--amber)]"
                        />
                      </td>
                      <td className="max-w-[150px] truncate px-2 py-2 text-[11px] text-[var(--text)]">
                        {item.name}
                        {existing && (
                          <span className="ml-1.5 font-mono text-[8px] text-[var(--dim)]">
                            已存在
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 font-mono text-[10px] text-[var(--muted)]">
                        {item.targetIp ? `${item.targetIp}${item.targetPort ? `:${item.targetPort}` : ''}` : '—'}
                      </td>
                      <td className="max-w-[180px] truncate px-2 py-2 font-mono text-[10px] text-[var(--amber)]">
                        {item.domain
                          ? `${item.scheme ?? (item.domainPort === 80 ? 'http' : 'https')}://${item.domain}${
                              item.domainPort ? `:${item.domainPort}` : ''
                            }`
                          : '—'}
                      </td>
                      <td className="max-w-[150px] truncate px-2 py-2 font-mono text-[9px] text-[var(--dim)]">
                        {item.notes ?? '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {!previewCount && (
            <div className="px-4 py-12 text-center font-mono text-[10px] text-[var(--dim)]">
              粘贴内容后点击「解析预览」
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
