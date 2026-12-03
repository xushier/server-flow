import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, MapPin, Plus, Server, ServerCog, Trash2 } from 'lucide-react';
import AppShell from '@/components/layout/AppShell';
import NodeDrawer from '@/components/topology/NodeDrawer';
import RackElevation from '@/components/racks/RackElevation';
import RackDialog from '@/components/racks/RackDialog';
import { useTopologyStore } from '@/store/useTopologyStore';
import { kindMeta } from '@/lib/kinds';
import type { Rack, TopoNode } from '../../shared/types';
import {
  findFreeUnit,
  hasConflict,
  isRackable,
  nodesInRack,
  rackUsage,
} from '@/utils/racks';

export default function RacksPage() {
  const nodes = useTopologyStore((state) => state.nodes);
  const rooms = useTopologyStore((state) => state.rooms);
  const racks = useTopologyStore((state) => state.racks);
  const selectedId = useTopologyStore((state) => state.selectedId);
  const select = useTopologyStore((state) => state.select);
  const patchNode = useTopologyStore((state) => state.patchNode);
  const deleteRack = useTopologyStore((state) => state.deleteRack);

  const [searchParams, setSearchParams] = useSearchParams();
  const [dialog, setDialog] = useState<{ open: boolean; rack: Rack | null }>({
    open: false,
    rack: null,
  });
  const [localError, setLocalError] = useState<string | null>(null);
  const handledNodeRef = useRef<string | null>(null);

  const rackParam = searchParams.get('rack');
  const nodeParam = searchParams.get('node');
  const selectedRack = racks.find((rack) => rack.id === rackParam) ?? racks[0] ?? null;

  useEffect(() => {
    if (!nodeParam || handledNodeRef.current === nodeParam) return;
    if (!nodes.some((node) => node.id === nodeParam)) return;
    select(nodeParam);
    handledNodeRef.current = nodeParam;
  }, [nodeParam, nodes, select]);

  const selectedNode = nodes.find((node) => node.id === selectedId) ?? null;

  const mounted = selectedRack ? nodesInRack(nodes, selectedRack.id) : [];
  const used = selectedRack ? rackUsage(nodes, selectedRack.id) : 0;
  const unassigned = useMemo(
    () =>
      nodes
        .filter((node) => isRackable(node) && !node.location?.rackId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [nodes],
  );

  const roomGroups = rooms.map((room) => ({
    room,
    racks: racks.filter((rack) => rack.roomId === room.id),
  }));
  const orphanRacks = racks.filter(
    (rack) => !rack.roomId || !rooms.some((room) => room.id === rack.roomId),
  );

  const selectRack = (rackId: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('rack', rackId);
      next.delete('node');
      return next;
    });
  };

  const place = async (nodeId: string, unit: number) => {
    if (!selectedRack) return;
    const node = nodes.find((item) => item.id === nodeId);
    if (!node) return;
    const height = node.location?.heightU ?? 1;
    if (unit + height - 1 > selectedRack.heightU) {
      setLocalError(`「${node.name}」需要 ${height}U，超出机柜范围`);
      return;
    }
    const conflict = hasConflict(nodes, selectedRack.id, unit, height, node.id);
    if (conflict) {
      setLocalError(`U${unit}–U${unit + height - 1} 与「${conflict.name}」冲突`);
      return;
    }
    setLocalError(null);
    await patchNode(nodeId, {
      location: {
        roomId: selectedRack.roomId,
        rackId: selectedRack.id,
        rackUnit: unit,
        heightU: height,
        face: node.location?.face ?? 'front',
      },
    });
  };

  const autoPlace = (node: TopoNode) => {
    if (!selectedRack) return;
    const height = node.location?.heightU ?? 1;
    const unit = findFreeUnit(nodes, selectedRack, height, node.id);
    if (!unit) {
      setLocalError(`「${selectedRack.name}」没有 ${height}U 的连续空位`);
      return;
    }
    void place(node.id, unit);
  };

  const unmount = (nodeId: string) => {
    const node = nodes.find((item) => item.id === nodeId);
    if (!node) return;
    const roomId = node.location?.roomId;
    void patchNode(nodeId, {
      location: roomId ? { roomId, face: node.location?.face ?? 'front' } : null,
    });
  };

  const removeRack = async () => {
    if (!selectedRack) return;
    if (!window.confirm(`删除「${selectedRack.name}」？设备会保留并变为待上架状态。`)) return;
    await deleteRack(selectedRack.id);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('rack');
      next.delete('node');
      return next;
    });
  };

  const selectedRoom = selectedRack?.roomId
    ? rooms.find((room) => room.id === selectedRack.roomId)
    : undefined;

  return (
    <AppShell
      title="机柜视图"
      subtitle="房间 / 机柜 / U 位与硬件落点"
      crumb="HOME LAB / RACKS"
    >
      <div className="flex h-full min-h-0">
        <aside className="hidden w-[232px] shrink-0 flex-col border-r border-[var(--line)] bg-[var(--surface-panel-soft)] lg:flex">
          <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
            <div>
              <div className="label-xs">RACKS</div>
              <div className="mt-0.5 font-display text-[13px]">机柜目录</div>
            </div>
            <button
              type="button"
              className="btn h-[26px] px-2"
              onClick={() => setDialog({ open: true, rack: null })}
              title="新建机柜"
            >
              <Plus size={12} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-3">
            {roomGroups.map(({ room, racks: roomRacks }) => (
              <div key={room.id} className="mb-4">
                <div className="flex items-center justify-between px-2 pb-1.5">
                  <span className="truncate font-mono text-[9px] tracking-[0.12em] text-[var(--dim)]">
                    {room.name}
                  </span>
                  {room.floor && (
                    <span className="font-mono text-[9px] text-[var(--dim)]">{room.floor}</span>
                  )}
                </div>
                {roomRacks.map((rack) => (
                  <RackListItem
                    key={rack.id}
                    rack={rack}
                    nodes={nodes}
                    active={rack.id === selectedRack?.id}
                    onClick={() => selectRack(rack.id)}
                  />
                ))}
                {roomRacks.length === 0 && (
                  <div className="px-2 py-1 text-[10px] text-[var(--dim)]">暂无机柜</div>
                )}
              </div>
            ))}

            {orphanRacks.length > 0 && (
              <div className="mb-4">
                <div className="px-2 pb-1.5 font-mono text-[9px] tracking-[0.12em] text-[var(--dim)]">
                  未分配房间
                </div>
                {orphanRacks.map((rack) => (
                  <RackListItem
                    key={rack.id}
                    rack={rack}
                    nodes={nodes}
                    active={rack.id === selectedRack?.id}
                    onClick={() => selectRack(rack.id)}
                  />
                ))}
              </div>
            )}

            {racks.length === 0 && (
              <div className="rounded-[2px] border border-dashed border-[var(--line-strong)] px-3 py-4 text-center text-[10px] leading-relaxed text-[var(--dim)]">
                还没有机柜
                <br />
                点击右上角 + 创建
              </div>
            )}
          </div>

          <div className="border-t border-[var(--line)] px-4 py-3 text-[10px] leading-relaxed text-[var(--dim)]">
            在拓扑节点详情中设置房间与机柜，或把右侧硬件拖入当前机柜。
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2 border-b border-[var(--line)] px-4 py-2 lg:hidden">
            <Server size={13} className="shrink-0 text-[var(--dim)]" />
            <select
              value={selectedRack?.id ?? ''}
              onChange={(event) => selectRack(event.target.value)}
              className="field h-[30px] min-w-0 flex-1"
            >
              {racks.length === 0 && <option value="">暂无机柜</option>}
              {roomGroups.map(({ room, racks: roomRacks }) => (
                <optgroup key={room.id} label={room.name}>
                  {roomRacks.map((rack) => (
                    <option key={rack.id} value={rack.id}>
                      {rack.name} · {rack.heightU}U
                    </option>
                  ))}
                </optgroup>
              ))}
              {orphanRacks.length > 0 && (
                <optgroup label="未分配房间">
                  {orphanRacks.map((rack) => (
                    <option key={rack.id} value={rack.id}>
                      {rack.name} · {rack.heightU}U
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <button
              type="button"
              className="btn h-[30px] shrink-0 px-2"
              onClick={() => setDialog({ open: true, rack: null })}
              title="新建机柜"
            >
              <Plus size={12} />
            </button>
          </div>

          {selectedRack ? (
            <>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-[var(--line)] px-5 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="truncate font-display text-[17px] font-semibold">
                      {selectedRack.name}
                    </h1>
                    <span className="chip">
                      {selectedRoom?.name ?? '未分配房间'}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[var(--dim)]">
                    {selectedRack.heightU}U · 已用 {used}U · 空闲 {selectedRack.heightU - used}U ·{' '}
                    {mounted.length} 台硬件
                  </div>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    className="btn px-2.5"
                    onClick={() => setDialog({ open: true, rack: selectedRack })}
                  >
                    <ServerCog size={12} />
                    编辑机柜
                  </button>
                  <button type="button" className="btn px-2.5" onClick={() => void removeRack()}>
                    <Trash2 size={12} />
                    删除
                  </button>
                </div>
              </div>

              {localError && (
                <div className="mx-4 mt-3 flex items-start gap-2 rounded-[2px] border border-[rgba(228,106,82,0.4)] bg-[var(--danger-surface)] px-3 py-2 text-[11px] text-[var(--text)] sm:mx-5">
                  <AlertTriangle size={13} className="mt-[1px] shrink-0 text-[var(--red)]" />
                  <span className="flex-1">{localError}</span>
                  <button
                    type="button"
                    className="text-[10px] text-[var(--muted)] hover:text-[var(--text)]"
                    onClick={() => setLocalError(null)}
                  >
                    关闭
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-auto px-4 py-5 sm:px-6">
                <RackElevation
                  rack={selectedRack}
                  nodes={nodes}
                  onSelect={(id) => select(id)}
                  onPlace={(nodeId, unit) => void place(nodeId, unit)}
                  onUnmount={unmount}
                />

                <div className="mx-auto mt-6 grid max-w-[680px] gap-2 sm:grid-cols-2">
                  <InfoCard label="房间" value={selectedRoom?.name ?? '未分配'} icon={<MapPin size={11} />} />
                  <InfoCard label="供电" value={selectedRack.power ?? '未填写'} icon={<Server size={11} />} />
                  <InfoCard
                    label="备注"
                    value={selectedRack.notes ?? '暂无备注'}
                    className="sm:col-span-2"
                  />
                </div>

                <div className="mx-auto mt-4 max-w-[680px] xl:hidden">
                  <div className="rounded-[2px] border border-[var(--line)] bg-[var(--surface-fill)]">
                    <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="label-xs">UNMOUNTED</span>
                        <span className="font-display text-[12px]">待上架硬件</span>
                      </div>
                      <span className="chip">{unassigned.length}</span>
                    </div>
                    <div className="grid gap-2 p-3 sm:grid-cols-2">
                      {unassigned.map((node) => (
                        <PaletteItem
                          key={node.id}
                          node={node}
                          disabled={!selectedRack}
                          onAutoPlace={() => autoPlace(node)}
                          onSelect={() => select(node.id)}
                        />
                      ))}
                      {unassigned.length === 0 && (
                        <div className="rounded-[2px] border border-dashed border-[var(--line-strong)] px-3 py-4 text-center text-[10px] text-[var(--dim)] sm:col-span-2">
                          所有硬件都已上架
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-[3px] border border-[rgba(var(--amber-rgb),0.35)] bg-[rgba(var(--amber-rgb),0.08)] text-[var(--amber)]">
                <Server size={20} />
              </div>
              <div className="font-display text-[15px]">还没有机柜</div>
              <p className="max-w-[360px] text-[11px] leading-relaxed text-[var(--muted)]">
                创建机柜并选择所在房间，然后把 PVE 主机、交换机、AP 等硬件拖入 U 位。
              </p>
              <button
                type="button"
                className="btn btn-primary px-3"
                onClick={() => setDialog({ open: true, rack: null })}
              >
                <Plus size={12} />
                新建机柜
              </button>
            </div>
          )}
        </section>

        <aside className="hidden w-[280px] shrink-0 flex-col border-l border-[var(--line)] bg-[var(--surface-panel-soft)] xl:flex">
          <div className="border-b border-[var(--line)] px-4 py-3">
            <div className="label-xs">UNMOUNTED</div>
            <div className="mt-0.5 flex items-center justify-between">
              <span className="font-display text-[13px]">待上架硬件</span>
              <span className="chip">{unassigned.length}</span>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-[var(--dim)]">
              拖到机柜 U 位，或点击自动上架。
            </p>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            <div className="flex flex-col gap-2">
              {unassigned.map((node) => (
                <PaletteItem
                  key={node.id}
                  node={node}
                  disabled={!selectedRack}
                  onAutoPlace={() => autoPlace(node)}
                  onSelect={() => select(node.id)}
                />
              ))}
            </div>
            {unassigned.length === 0 && (
              <div className="rounded-[2px] border border-dashed border-[var(--line-strong)] px-3 py-5 text-center text-[10px] leading-relaxed text-[var(--dim)]">
                所有硬件都已上架
                <br />
                可在拓扑抽屉中添加新硬件
              </div>
            )}
          </div>
        </aside>
      </div>

      <NodeDrawer
        key={selectedNode?.id ?? 'none'}
        node={selectedNode}
        onClose={() => select(null)}
      />
      <RackDialog
        open={dialog.open}
        rack={dialog.rack}
        onClose={() => setDialog({ open: false, rack: null })}
        onSaved={(rack) => selectRack(rack.id)}
      />
    </AppShell>
  );
}

function RackListItem({
  rack,
  nodes,
  active,
  onClick,
}: {
  rack: Rack;
  nodes: TopoNode[];
  active: boolean;
  onClick: () => void;
}) {
  const used = rackUsage(nodes, rack.id);
  const count = nodesInRack(nodes, rack.id).length;
  const percent = Math.min(100, Math.round((used / rack.heightU) * 100));
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'mb-1 w-full rounded-[2px] border px-2.5 py-2 text-left transition-colors',
        active
          ? 'border-[rgba(var(--amber-rgb),0.45)] bg-[rgba(var(--amber-rgb),0.08)]'
          : 'border-transparent hover:border-[var(--line)] hover:bg-[var(--hover-bg-soft)]',
      ].join(' ')}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`truncate text-[11px] ${active ? 'text-[var(--amber)]' : 'text-[var(--text)]'}`}
        >
          {rack.name}
        </span>
        <span className="shrink-0 font-mono text-[9px] text-[var(--dim)]">
          {count} 台
        </span>
      </div>
      <div className="mt-1.5 h-[2px] w-full bg-[var(--line-soft)]">
        <div
          className="h-full bg-[var(--amber)] transition-[width]"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="mt-1 flex items-center justify-between font-mono text-[8px] text-[var(--dim)]">
        <span>{rack.heightU}U</span>
        <span>{used}U 已用</span>
      </div>
    </button>
  );
}

function PaletteItem({
  node,
  disabled,
  onAutoPlace,
  onSelect,
}: {
  node: TopoNode;
  disabled: boolean;
  onAutoPlace: () => void;
  onSelect: () => void;
}) {
  const meta = kindMeta(node.kind);
  const Icon = meta.icon;
  return (
    <div
      draggable={!disabled}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', node.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      className="group cursor-grab rounded-[2px] border border-[var(--line)] bg-[var(--surface-fill)] p-2.5 transition-colors hover:border-[var(--line-strong)]"
    >
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={onSelect}>
        <span style={{ color: meta.color }}>
          <Icon size={13} strokeWidth={1.7} />
        </span>
        <span className="truncate text-[11px] text-[var(--text)]">{node.name}</span>
        <span className="ml-auto shrink-0 font-mono text-[8px] text-[var(--dim)]">
          {node.ip ?? '—'}
        </span>
      </button>
      <div className="mt-1.5 flex items-center justify-between font-mono text-[8px] text-[var(--dim)]">
        <span>
          {meta.short} · {node.location?.heightU ?? 1}U
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={onAutoPlace}
          className="text-[var(--amber)] hover:underline disabled:opacity-40"
        >
          自动上架
        </button>
      </div>
    </div>
  );
}

function InfoCard({
  label,
  value,
  icon,
  className = '',
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-[2px] border border-[var(--line)] bg-[var(--surface-fill)] px-3 py-2 ${className}`}>
      <div className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.12em] text-[var(--dim)]">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">{value}</div>
    </div>
  );
}
