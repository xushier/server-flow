import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, MapPin, Save, Trash2, X } from 'lucide-react';
import { KIND_OPTIONS, STATUS_LABELS, kindMeta } from '@/lib/kinds';
import { useTopologyStore } from '@/store/useTopologyStore';
import type { NodeLocation, TopoNode } from '../../../shared/types';
import { isRackable, locationLabel, resolveNodeLocation } from '@/utils/racks';
import PortsEditor from './drawer/PortsEditor';
import ProxiesEditor, { proxyUrlOf } from './drawer/ProxiesEditor';
import ChildList from './drawer/ChildList';

interface NodeDrawerProps {
  node: TopoNode | null;
  onClose: () => void;
}

export default function NodeDrawer({ node, onClose }: NodeDrawerProps) {
  const nodes = useTopologyStore((state) => state.nodes);
  const rooms = useTopologyStore((state) => state.rooms);
  const racks = useTopologyStore((state) => state.racks);
  const patchNode = useTopologyStore((state) => state.patchNode);
  const deleteNode = useTopologyStore((state) => state.deleteNode);
  const select = useTopologyStore((state) => state.select);
  const saving = useTopologyStore((state) => state.saving);
  const navigate = useNavigate();
  const [draft, setDraft] = useState<TopoNode | null>(node);

  useEffect(() => {
    setDraft(node);
  }, [node]);

  useEffect(() => {
    if (!node) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [node, onClose]);

  const children = useMemo(
    () => nodes.filter((item) => item.parentId === node?.id),
    [nodes, node?.id],
  );

  const inheritedLocation = useMemo(
    () => (node ? resolveNodeLocation(node, nodes) : null),
    [node, nodes],
  );

  const parentOptions = useMemo(() => {
    if (!node) return [];
    const blocked = new Set<string>([node.id]);
    let grew = true;
    while (grew) {
      grew = false;
      nodes.forEach((item) => {
        if (item.parentId && blocked.has(item.parentId) && !blocked.has(item.id)) {
          blocked.add(item.id);
          grew = true;
        }
      });
    }
    return nodes.filter((item) => !blocked.has(item.id));
  }, [nodes, node]);

  if (!node || !draft) return null;

  const meta = kindMeta(draft.kind);
  const Icon = meta.icon;
  const dirty = JSON.stringify(draft) !== JSON.stringify(node);
  const update = <K extends keyof TopoNode>(key: K, value: TopoNode[K]) =>
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  const rackable = isRackable(draft);
  const selectedRack = racks.find((rack) => rack.id === draft.location?.rackId);
  const roomRacks = draft.location?.roomId
    ? racks.filter((rack) => rack.roomId === draft.location?.roomId)
    : racks;
  const effectiveRackId = selectedRack?.id ?? inheritedLocation?.location.rackId;
  const effectiveRack = effectiveRackId
    ? racks.find((rack) => rack.id === effectiveRackId)
    : undefined;

  const updateLocation = (patch: Partial<NodeLocation>) =>
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            location: {
              ...(prev.location ?? {}),
              ...patch,
            },
          }
        : prev,
    );

  const links = [
    ...(draft.ip && draft.ip !== '—'
      ? (draft.ports ?? [])
          .filter((port) => port.port > 0)
          .map((port) => ({
            label: `http://${draft.ip}:${port.port}`,
            href: `http://${draft.ip}:${port.port}`,
          }))
      : []),
    ...(draft.proxies ?? [])
      .filter((proxy) => proxy.domain)
      .map((proxy) => ({
        label: proxyUrlOf(proxy),
        href: proxyUrlOf(proxy),
      })),
  ];

  const save = async () => {
    const patch: Partial<TopoNode> = {
      name: draft.name,
      kind: draft.kind,
      parentId: draft.parentId ?? null,
      ip: draft.ip,
      mac: draft.mac,
      os: draft.os,
      status: draft.status,
      notes: draft.notes,
      ports: draft.ports,
      proxies: draft.proxies,
      tags: draft.tags,
    };
    if (rackable) patch.location = draft.location ?? null;
    await patchNode(draft.id, patch);
  };

  const goToRack = () => {
    if (!effectiveRack) return;
    navigate(`/racks?rack=${encodeURIComponent(effectiveRack.id)}&node=${encodeURIComponent(draft.id)}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex animate-[modal-fade_180ms_ease] items-center justify-center bg-[rgba(4,6,5,0.62)] p-4 backdrop-blur-[2px] sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`编辑 ${draft.name}`}
        className="flex max-h-[88vh] w-full max-w-[1000px] animate-[modal-in_240ms_cubic-bezier(0.22,1,0.36,1)] flex-col overflow-hidden rounded-[3px] border border-[var(--line-strong)] bg-[var(--surface-drawer)] shadow-[0_36px_90px_-20px_rgba(0,0,0,0.85)]"
        onClick={(event) => event.stopPropagation()}
      >
      <div className="flex items-start justify-between border-b border-[var(--line)] px-5 py-4">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className="mt-[2px] flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border"
            style={{
              borderColor: `${meta.color}55`,
              background: `${meta.color}14`,
              color: meta.color,
            }}
          >
            <Icon size={17} strokeWidth={1.6} />
          </span>
          <div className="min-w-0">
            <div className="truncate font-display text-[16px] font-semibold leading-tight">
              {draft.name}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span
                className="badge"
                style={{ borderColor: `${meta.color}44`, color: meta.color, background: `${meta.color}12` }}
              >
                {meta.short}
              </span>
              <span className={`badge badge-status-${draft.status ?? 'unknown'}`}>
                {STATUS_LABELS[draft.status ?? 'unknown']}
              </span>
              {draft.ip && <span className="badge badge-muted max-w-[120px] truncate">{draft.ip}</span>}
              {draft.os && (
                <span className="badge badge-blue max-w-[150px] truncate" title={draft.os}>
                  {draft.os}
                </span>
              )}
            </div>
          </div>
        </div>
        <button type="button" className="text-[var(--dim)] hover:text-[var(--text)]" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="grid items-start gap-x-6 lg:grid-cols-2">
        <Section index="01" title="网络与身份">
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="名称" className="col-span-2">
              <input
                value={draft.name}
                onChange={(event) => update('name', event.target.value)}
                className="field"
              />
            </Field>
            <Field label="类型">
              <select
                value={draft.kind}
                onChange={(event) => update('kind', event.target.value as TopoNode['kind'])}
                className="field"
              >
                {KIND_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="状态">
              <select
                value={draft.status ?? 'unknown'}
                onChange={(event) => update('status', event.target.value as TopoNode['status'])}
                className="field"
              >
                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="内网 IP">
              <input
                value={draft.ip ?? ''}
                onChange={(event) => update('ip', event.target.value)}
                className="field"
              />
            </Field>
            <Field label="MAC">
              <input
                value={draft.mac ?? ''}
                onChange={(event) => update('mac', event.target.value)}
                placeholder="可选"
                className="field"
              />
            </Field>
            <Field label="系统 / 版本">
              <input
                value={draft.os ?? ''}
                onChange={(event) => update('os', event.target.value)}
                className="field"
              />
            </Field>
            <Field label="所属父设备">
              <select
                value={draft.parentId ?? ''}
                onChange={(event) => update('parentId', event.target.value || null)}
                className="field"
              >
                <option value="">无（顶层）</option>
                {parentOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Section>

        <Section index="02" title="物理位置" badge={rackable ? undefined : '继承'}>
          {rackable ? (
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="房间" className="col-span-2">
                <select
                  value={draft.location?.roomId ?? ''}
                  onChange={(event) => {
                    const roomId = event.target.value || undefined;
                    const currentRack = racks.find((rack) => rack.id === draft.location?.rackId);
                    const keepRack = !!currentRack && currentRack.roomId === roomId;
                    updateLocation({
                      roomId,
                      ...(keepRack ? {} : { rackId: undefined, rackUnit: undefined }),
                    });
                  }}
                  className="field"
                >
                  <option value="">未分配房间</option>
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="机柜" className="col-span-2">
                <select
                  value={draft.location?.rackId ?? ''}
                  onChange={(event) => {
                    const rackId = event.target.value || undefined;
                    const rack = racks.find((item) => item.id === rackId);
                    updateLocation({
                      rackId,
                      roomId: rack?.roomId ?? draft.location?.roomId,
                      rackUnit: rackId ? draft.location?.rackUnit ?? 1 : undefined,
                      heightU: rackId ? draft.location?.heightU ?? 1 : undefined,
                    });
                  }}
                  className="field"
                >
                  <option value="">未上架</option>
                  {roomRacks.map((rack) => (
                    <option key={rack.id} value={rack.id}>
                      {rack.name}（{rack.heightU}U）
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="起始 U 位">
                <input
                  type="number"
                  min={1}
                  max={selectedRack?.heightU ?? 42}
                  value={draft.location?.rackUnit ?? ''}
                  disabled={!draft.location?.rackId}
                  onChange={(event) =>
                    updateLocation({
                      rackUnit: Math.max(1, Number(event.target.value) || 1),
                    })
                  }
                  placeholder="1"
                  className="field"
                />
              </Field>
              <Field label="占用高度 (U)">
                <input
                  type="number"
                  min={1}
                  max={selectedRack?.heightU ?? 42}
                  value={draft.location?.heightU ?? ''}
                  disabled={!draft.location?.rackId}
                  onChange={(event) =>
                    updateLocation({
                      heightU: Math.max(1, Number(event.target.value) || 1),
                    })
                  }
                  placeholder="1"
                  className="field"
                />
              </Field>
              <div className="col-span-2 flex items-center justify-between gap-2 rounded-[2px] border border-[var(--line)] bg-[var(--surface-fill)] px-2.5 py-2">
                <span className="badge badge-accent max-w-[260px] truncate">
                  {locationLabel(draft.location, rooms, racks)}
                </span>
                {effectiveRack && (
                  <button
                    type="button"
                    onClick={goToRack}
                    className="shrink-0 font-mono text-[10px] text-[var(--amber)] hover:underline"
                  >
                    定位机柜
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-[2px] border border-[var(--line)] bg-[var(--surface-fill)] px-2.5 py-2">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
                <MapPin size={11} className="text-[var(--dim)]" />
                {inheritedLocation
                  ? locationLabel(inheritedLocation.location, rooms, racks)
                  : '宿主尚未设置物理位置'}
              </div>
              <div className="mt-1 font-mono text-[9px] text-[var(--dim)]">
                {inheritedLocation
                  ? `继承自「${inheritedLocation.source.name}」，虚拟机与容器不单独占用 U 位`
                  : '请先在宿主机上设置房间与机柜'}
              </div>
              {effectiveRack && (
                <button
                  type="button"
                  onClick={goToRack}
                  className="mt-1.5 font-mono text-[10px] text-[var(--amber)] hover:underline"
                >
                  定位机柜
                </button>
              )}
            </div>
          )}
        </Section>

        <Section index="03" title="端口映射" badge={String(draft.ports?.length ?? 0)}>
          <PortsEditor ports={draft.ports ?? []} onChange={(ports) => update('ports', ports)} />
        </Section>

        <Section index="04" title="反向代理" badge={String(draft.proxies?.length ?? 0)}>
          <ProxiesEditor
            proxies={draft.proxies ?? []}
            defaultIp={draft.ip}
            defaultPort={draft.ports?.[0]?.port}
            onChange={(proxies) => update('proxies', proxies)}
          />
        </Section>

        <Section index="05" title="子设备" badge={String(children.length)}>
          <ChildList children={children} onSelect={(id) => select(id)} />
        </Section>

        {links.length > 0 && (
          <Section index="06" title="快捷访问" badge={String(links.length)}>
            <div className="flex flex-col gap-1">
              {links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="badge badge-accent h-[20px] max-w-full gap-1.5 hover:border-[var(--amber)] hover:text-[var(--text)]"
                >
                  <ExternalLink size={10} className="shrink-0 text-[var(--dim)] group-hover:text-[var(--amber)]" />
                  <span className="truncate">{link.label}</span>
                </a>
              ))}
            </div>
          </Section>
        )}

        <Section index="07" title="备注与标签">
          <textarea
            rows={3}
            value={draft.notes ?? ''}
            onChange={(event) => update('notes', event.target.value)}
            placeholder="记录这台设备的作用、注意事项"
            className="field"
          />
          <input
            value={(draft.tags ?? []).join(', ')}
            onChange={(event) =>
              update(
                'tags',
                event.target.value
                  .split(',')
                  .map((tag) => tag.trim())
                  .filter(Boolean),
              )
            }
            placeholder="标签，用逗号分隔"
            className="field mt-2"
          />
          {(draft.tags ?? []).length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {(draft.tags ?? []).map((tag) => (
                <span key={tag} className="badge badge-muted">
                  {tag}
                </span>
              ))}
            </div>
          )}
        </Section>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-[var(--line)] px-5 py-3">
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            if (window.confirm(`删除「${draft.name}」及其 ${children.length} 个子设备？`)) {
              void deleteNode(draft.id);
            }
          }}
        >
          <Trash2 size={13} /> 删除
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!dirty}
            onClick={() => setDraft(node)}
          >
            重置
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!dirty || saving || !draft.name.trim()}
            onClick={() => void save()}
          >
            <Save size={13} /> 保存
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}

function Section({
  index,
  title,
  badge,
  children,
}: {
  index: string;
  title: string;
  badge?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-5">
      <div className="mb-2.5 flex items-center gap-2">
        <span className="font-mono text-[9px] text-[var(--amber)]">{index}</span>
        <span className="font-display text-[12px] font-semibold text-[var(--text)]">{title}</span>
        {badge && (
          <span className="rounded-[2px] bg-[var(--surface-fill-strong)] px-1.5 font-mono text-[9px] text-[var(--dim)]">
            {badge}
          </span>
        )}
        <span className="ml-1 h-[1px] flex-1 bg-[var(--line)]" />
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`flex flex-col gap-1 ${className ?? ''}`}>
      <span className="label-xs">{label}</span>
      {children}
    </label>
  );
}
