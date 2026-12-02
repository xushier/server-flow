import type { Node, NodeProps } from '@xyflow/react';
import type { RackViewBand } from '@/utils/rackView';

export interface RackBandData extends Record<string, unknown> {
  band: RackViewBand;
  rackId?: string;
}

export type RackBandFlowNode = Node<RackBandData, 'rackBand'>;

export default function RackBand({ data }: NodeProps<RackBandFlowNode>) {
  const { band } = data;
  const percent = band.heightU ? Math.min(100, Math.round((band.used / band.heightU) * 100)) : 0;
  return (
    <div
      className={`h-full w-full rounded-[3px] border ${
        band.unassigned
          ? 'border-dashed border-[var(--line)] bg-[rgba(255,255,255,0.012)]'
          : 'border-[var(--line-strong)] bg-[rgba(255,255,255,0.018)]'
      }`}
    >
      <div className="px-3 pb-2 pt-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`h-[6px] w-[6px] rounded-full ${
              band.unassigned ? 'bg-[var(--dim)]' : 'bg-[var(--amber)]'
            }`}
          />
          <span className="truncate font-display text-[12px] font-medium text-[var(--text)]">
            {band.title}
          </span>
          <span className="ml-auto shrink-0 font-mono text-[9px] text-[var(--dim)]">
            {band.count}
          </span>
        </div>
        <div className="mt-1 truncate font-mono text-[9px] text-[var(--dim)]">{band.subtitle}</div>
        {!band.unassigned && band.heightU && (
          <div className="mt-2">
            <div className="h-[2px] w-full bg-[var(--line-soft)]">
              <div className="h-full bg-[var(--amber)]" style={{ width: `${percent}%` }} />
            </div>
            <div className="mt-1 font-mono text-[8px] text-[var(--dim)]">
              {band.used}U / {band.heightU}U 已用
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
