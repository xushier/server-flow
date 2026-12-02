import { useEffect, useMemo, useState } from 'react';
import { KeyRound, Loader2, Server, ShieldAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { useTopologyStore } from '@/store/useTopologyStore';
import type { PveGuest } from '../../../shared/types';
import ParentPicker from './ParentPicker';

interface PveNodeInfo {
  node: string;
  status: string;
  maxcpu?: number;
  maxmem?: number;
}

export default function PvePanel() {
  const nodes = useTopologyStore((state) => state.nodes);
  const bulkAdd = useTopologyStore((state) => state.bulkAdd);
  const saving = useTopologyStore((state) => state.saving);

  const [host, setHost] = useState('https://192.168.1.20:8006');
  const [tokenId, setTokenId] = useState('');
  const [tokenSecret, setTokenSecret] = useState('');
  const [allowInsecure, setAllowInsecure] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pveNodes, setPveNodes] = useState<PveNodeInfo[]>([]);
  const [guests, setGuests] = useState<PveGuest[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [parentId, setParentId] = useState('');

  const hosts = useMemo(() => nodes.filter((node) => node.kind === 'host'), [nodes]);

  useEffect(() => {
    if (!parentId && hosts.length) setParentId(hosts[0].id);
  }, [hosts, parentId]);

  const connect = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.fetchPve({ host, tokenId, tokenSecret, allowInsecure });
      setPveNodes(data.nodes);
      setGuests(data.guests);
      setSelected(new Set(data.guests.filter((guest) => guest.status === 'running').map((g) => g.vmid)));
    } catch (err) {
      setError((err as Error).message);
      setGuests([]);
      setPveNodes([]);
    } finally {
      setLoading(false);
    }
  };

  const importSelected = async () => {
    const picked = guests.filter((guest) => selected.has(guest.vmid));
    if (!picked.length) return;
    await bulkAdd(
      picked.map((guest) => ({
        name: guest.name,
        kind: guest.type === 'qemu' ? ('vm' as const) : ('lxc' as const),
        status: (guest.status === 'running' ? 'online' : 'offline') as 'online' | 'offline',
        meta: {
          vmid: guest.vmid,
          node: guest.node,
          ...(guest.cpus ? { vcpu: `${guest.cpus} vCPU` } : {}),
          ...(guest.maxmem ? { mem: `${Math.round(guest.maxmem / 1024 / 1024 / 1024)} GB` } : {}),
        },
        tags: ['PVE', guest.node],
        notes: `由 PVE API 导入 · 节点 ${guest.node} · VMID ${guest.vmid}`,
      })),
      parentId || null,
    );
    setSelected(new Set());
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
      <div className="panel flex flex-col gap-3 p-4">
        <div>
          <div className="font-display text-[13px] font-semibold">连接 Proxmox VE</div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
            用 API Token 读取节点、虚拟机与 LXC 列表，导入后自动挂到对应的 PVE 主机下。
          </p>
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="label-xs">PVE 地址</span>
          <input value={host} onChange={(event) => setHost(event.target.value)} className="field" />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="label-xs">Token 名称</span>
          <input
            value={tokenId}
            onChange={(event) => setTokenId(event.target.value)}
            placeholder="root@pam!serverflow"
            className="field"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="label-xs">Token 密钥</span>
          <input
            type="password"
            value={tokenSecret}
            onChange={(event) => setTokenSecret(event.target.value)}
            placeholder="xxxxxxxx-xxxx-xxxx"
            className="field"
          />
        </label>

        <label className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
          <input
            type="checkbox"
            checked={allowInsecure}
            onChange={(event) => setAllowInsecure(event.target.checked)}
            className="h-3 w-3 accent-[var(--amber)]"
          />
          允许自签证书（PVE 默认）
        </label>

        <ParentPicker value={parentId} onChange={setParentId} kinds={['host']} label="归入 PVE 主机" />

        <button type="button" className="btn btn-primary mt-1" onClick={() => void connect()} disabled={loading}>
          {loading ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />}
          连接并读取
        </button>

        {error && (
          <div className="flex items-start gap-2 rounded-[2px] border border-[rgba(228,106,82,0.35)] bg-[rgba(228,106,82,0.06)] px-2.5 py-2 text-[10px] leading-relaxed text-[var(--red)]">
            <ShieldAlert size={12} className="mt-[1px] shrink-0" />
            {error}
          </div>
        )}

        <div className="mt-1 border-t border-[var(--line)] pt-3 font-mono text-[9px] leading-relaxed text-[var(--dim)]">
          在 PVE 中创建 Token：数据中心 → 权限 → API Tokens，取消勾选「特权分离」后复制密钥。
        </div>
      </div>

      <div className="panel flex min-w-0 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-2.5">
          <span className="flex items-center gap-2 font-display text-[12px] font-semibold">
            <Server size={13} className="text-[var(--amber)]" /> 节点与来宾
          </span>
          <div className="ml-2 flex gap-1">
            {pveNodes.map((item) => (
              <span key={item.node} className="chip h-[20px] px-1.5 text-[9px]">
                {item.node} · {item.status}
              </span>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="font-mono text-[9px] text-[var(--dim)]">
              {selected.size} / {guests.length} 已选
            </span>
            <button
              type="button"
              className="btn btn-primary h-[26px]"
              disabled={!selected.size || saving}
              onClick={() => void importSelected()}
            >
              导入选中
            </button>
          </div>
        </div>

        <div className="max-h-[440px] overflow-auto">
          <table className="w-full min-w-[560px] border-collapse text-left">
            <thead className="sticky top-0 bg-[var(--panel-2)] font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--dim)]">
              <tr>
                <th className="w-9 px-3 py-2" />
                <th className="px-2 py-2 font-normal">VMID</th>
                <th className="px-2 py-2 font-normal">名称</th>
                <th className="px-2 py-2 font-normal">类型</th>
                <th className="px-2 py-2 font-normal">状态</th>
                <th className="px-2 py-2 font-normal">宿主节点</th>
                <th className="px-2 py-2 font-normal">配置</th>
              </tr>
            </thead>
            <tbody>
              {guests.map((guest) => (
                <tr
                  key={guest.vmid}
                  className="cursor-pointer border-b border-[var(--line-hair)] hover:bg-[var(--hover-bg-soft)]"
                  onClick={() =>
                    setSelected((prev) => {
                      const next = new Set(prev);
                      if (next.has(guest.vmid)) next.delete(guest.vmid);
                      else next.add(guest.vmid);
                      return next;
                    })
                  }
                >
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selected.has(guest.vmid)}
                      onChange={() => undefined}
                      className="h-3 w-3 accent-[var(--amber)]"
                    />
                  </td>
                  <td className="px-2 py-2 font-mono text-[10px] text-[var(--dim)]">{guest.vmid}</td>
                  <td className="px-2 py-2 text-[11px] text-[var(--text)]">{guest.name}</td>
                  <td className="px-2 py-2 font-mono text-[9px] uppercase text-[var(--muted)]">
                    {guest.type}
                  </td>
                  <td className="px-2 py-2">
                    <span className="flex items-center gap-1.5 text-[10px] text-[var(--muted)]">
                      <span
                        className="h-[5px] w-[5px] rounded-full"
                        style={{
                          background: guest.status === 'running' ? 'var(--green)' : 'var(--dim)',
                        }}
                      />
                      {guest.status}
                    </span>
                  </td>
                  <td className="px-2 py-2 font-mono text-[10px] text-[var(--muted)]">{guest.node}</td>
                  <td className="px-2 py-2 font-mono text-[9px] text-[var(--dim)]">
                    {guest.cpus ? `${guest.cpus}C` : ''}
                    {guest.maxmem ? ` / ${Math.round(guest.maxmem / 1024 / 1024 / 1024)}G` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!guests.length && (
            <div className="px-4 py-12 text-center font-mono text-[10px] text-[var(--dim)]">
              {loading ? '正在读取 PVE 清单…' : '尚未连接，填写 Token 后读取'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
