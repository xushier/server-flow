import { useRef, useState } from 'react';
import { GripVertical, LogOut } from 'lucide-react';
import { kindMeta } from '@/lib/kinds';
import type { Rack, TopoNode } from '../../../shared/types';
import { nodesInRack } from '@/utils/racks';

const ROW_HEIGHT = 22;

interface RackElevationProps {
  rack: Rack;
  nodes: TopoNode[];
  onSelect: (id: string) => void;
  onPlace: (nodeId: string, unit: number) => void;
  onUnmount: (nodeId: string) => void;
}

export default function RackElevation({
  rack,
  nodes,
  onSelect,
  onPlace,
  onUnmount,
}: RackElevationProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [hoverUnit, setHoverUnit] = useState<number | null>(null);
  const mounted = nodesInRack(nodes, rack.id).sort(
    (a, b) => (b.location?.rackUnit ?? 0) - (a.location?.rackUnit ?? 0),
  );

  const unitAt = (clientY: number) => {
    const rect = bodyRef.current?.getBoundingClientRect();
    if (!rect) return 1;
    const row = Math.floor((clientY - rect.top) / ROW_HEIGHT);
    return Math.min(rack.heightU, Math.max(1, rack.heightU - row));
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    const nodeId = event.dataTransfer.getData('text/plain');
    const node = nodes.find((item) => item.id === nodeId);
    setHoverUnit(null);
    if (!node) return;
    const height = node.location?.heightU ?? 1;
    const top = unitAt(event.clientY);
    const unit = Math.min(Math.max(1, top - height + 1), rack.heightU - height + 1);
    onPlace(nodeId, unit);
  };

  return (
    <div className="mx-auto w-full max-w-[680px]">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.12em] text-[var(--dim)]">
          <span className="h-[6px] w-[6px] rounded-full bg-[var(--amber)]" />
          FRONT VIEW · {rack.heightU}U
        </div>
        <div className="font-mono text-[10px] text-[var(--dim)]">
          {mounted.length} 台设备已上架
        </div>
      </div>

      <div className="flex gap-2">
        <div className="w-10 shrink-0 pt-[6px]">
          {Array.from({ length: rack.heightU }).map((_, index) => (
            <div
              key={index}
              className="flex items-start justify-end pr-1.5 font-mono text-[9px] text-[var(--dim)]"
              style={{ height: ROW_HEIGHT }}
            >
              {rack.heightU - index}
            </div>
          ))}
        </div>

        <div className="min-w-0 flex-1 overflow-hidden rounded-[3px] border border-[var(--line-strong)] bg-[var(--surface-sunken)] shadow-[inset_0_0_40px_rgba(0,0,0,0.45)]">
          <div
            ref={bodyRef}
            className="relative"
            style={{ height: rack.heightU * ROW_HEIGHT }}
            onDragOver={(event) => {
              event.preventDefault();
              setHoverUnit(unitAt(event.clientY));
            }}
            onDragLeave={() => setHoverUnit(null)}
            onDrop={handleDrop}
          >
            {Array.from({ length: rack.heightU }).map((_, index) => (
              <div
                key={index}
                className="absolute inset-x-0 border-b border-[var(--line-hair)]"
                style={{ top: index * ROW_HEIGHT, height: ROW_HEIGHT }}
              />
            ))}

            {hoverUnit !== null && (
              <div
                className="pointer-events-none absolute inset-x-2 z-20 rounded-[2px] border border-[var(--amber)] bg-[rgba(var(--amber-rgb),0.12)]"
                style={{ bottom: (hoverUnit - 1) * ROW_HEIGHT, height: ROW_HEIGHT - 2 }}
              />
            )}

            {mounted.map((node) => {
              const meta = kindMeta(node.kind);
              const start = node.location?.rackUnit ?? 1;
              const height = node.location?.heightU ?? 1;
              const childCount = nodes.filter((item) => item.parentId === node.id).length;
              return (
                <button
                  key={node.id}
                  type="button"
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/plain', node.id);
                    event.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => onSelect(node.id)}
                  className="group absolute inset-x-2 z-10 flex items-stretch overflow-hidden rounded-[2px] border text-left transition-shadow hover:z-30 hover:shadow-[0_0_0_1px_rgba(var(--amber-rgb),0.45)]"
                  style={{
                    bottom: (start - 1) * ROW_HEIGHT + 2,
                    height: height * ROW_HEIGHT - 4,
                    borderColor: `${meta.color}55`,
                    background: `linear-gradient(90deg, ${meta.color}22, rgba(255,255,255,0.02))`,
                  }}
                  title={`${node.name} · ${meta.label} · U${start}${
                    height > 1 ? `–U${start + height - 1}` : ''
                  }`}
                >
                  <span
                    className="w-[3px] shrink-0"
                    style={{ background: meta.color }}
                  />
                  <span className="flex min-w-0 flex-1 items-center gap-2 px-2">
                    <span className="truncate font-display text-[10px] font-medium text-[var(--text)]">
                      {node.name}
                    </span>
                    <span className="ml-auto shrink-0 font-mono text-[8px] text-[var(--dim)]">
                      {node.ip ?? '—'}
                    </span>
                    <span
                      className="shrink-0 rounded-[1px] border px-1 font-mono text-[8px]"
                      style={{ borderColor: `${meta.color}44`, color: meta.color }}
                    >
                      {meta.short}
                    </span>
                    {height >= 2 && childCount > 0 && (
                      <span className="shrink-0 font-mono text-[8px] text-[var(--dim)]">
                        {childCount} 子设备
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 pr-1.5">
                    <span className="cursor-grab text-[var(--dim)] opacity-0 group-hover:opacity-100">
                      <GripVertical size={11} />
                    </span>
                    <span
                      role="button"
                      tabIndex={0}
                      title="下架"
                      className="rounded-[1px] p-[2px] text-[var(--dim)] opacity-0 hover:bg-[rgba(228,106,82,0.15)] hover:text-[var(--red)] group-hover:opacity-100"
                      onClick={(event) => {
                        event.stopPropagation();
                        onUnmount(node.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter') return;
                        event.stopPropagation();
                        onUnmount(node.id);
                      }}
                    >
                      <LogOut size={10} />
                    </span>
                  </span>
                </button>
              );
            })}

            {mounted.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="text-center">
                  <div className="font-mono text-[10px] tracking-[0.16em] text-[var(--dim)]">
                    EMPTY RACK
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--muted)]">
                    从右侧拖拽硬件到任意 U 位
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between font-mono text-[9px] tracking-[0.08em] text-[var(--dim)]">
        <span>U1</span>
        <span>拖拽设备可调整 U 位 · 点击设备查看详情</span>
        <span>U{rack.heightU}</span>
      </div>
    </div>
  );
}
