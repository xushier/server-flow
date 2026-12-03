import { ChevronRight } from 'lucide-react';
import { kindMeta } from '@/lib/kinds';
import type { TopoNode } from '../../../../shared/types';

interface ChildListProps {
  children: TopoNode[];
  onSelect: (id: string) => void;
}

export default function ChildList({ children, onSelect }: ChildListProps) {
  if (!children.length) {
    return <p className="font-mono text-[10px] text-[var(--dim)]">没有子设备或服务</p>;
  }
  return (
    <div className="flex flex-col">
      {children.map((child) => {
        const meta = kindMeta(child.kind);
        const Icon = meta.icon;
        return (
          <button
            key={child.id}
            type="button"
            onClick={() => onSelect(child.id)}
            className="group flex items-center gap-2 border-b border-[var(--line-soft)] py-1.5 text-left last:border-none"
          >
            <Icon size={12} style={{ color: meta.color }} strokeWidth={1.7} />
            <span className="flex-1 truncate text-[11px] text-[var(--muted)] group-hover:text-[var(--text)]">
              {child.name}
            </span>
            <span className="font-mono text-[9px] text-[var(--dim)]">{child.ip ?? '—'}</span>
            <ChevronRight size={12} className="text-[var(--dim)] group-hover:text-[var(--amber)]" />
          </button>
        );
      })}
    </div>
  );
}
