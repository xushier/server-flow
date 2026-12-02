import { Plus, Trash2 } from 'lucide-react';
import type { PortEntry } from '../../../../shared/types';

interface PortsEditorProps {
  ports: PortEntry[];
  onChange: (ports: PortEntry[]) => void;
}

export default function PortsEditor({ ports, onChange }: PortsEditorProps) {
  const update = (index: number, patch: Partial<PortEntry>) => {
    onChange(ports.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  return (
    <div className="flex flex-col gap-2">
      {ports.length === 0 && (
        <p className="font-mono text-[10px] text-[var(--dim)]">暂无端口记录</p>
      )}
      {ports.map((port, index) => (
        <div key={`${port.port}-${index}`} className="flex items-center gap-1.5">
          <input
            value={port.port || ''}
            onChange={(event) =>
              update(index, { port: Number(event.target.value.replace(/[^\d]/g, '')) })
            }
            placeholder="端口"
            className="field h-[28px] w-[62px] text-center"
          />
          <select
            value={port.protocol}
            onChange={(event) => update(index, { protocol: event.target.value as PortEntry['protocol'] })}
            className="field h-[28px] w-[64px] px-1 text-[10px]"
          >
            <option value="tcp">TCP</option>
            <option value="udp">UDP</option>
          </select>
          <input
            value={port.service ?? ''}
            onChange={(event) => update(index, { service: event.target.value })}
            placeholder="用途说明"
            className="field h-[28px] flex-1"
          />
          <button
            type="button"
            className="flex h-[28px] w-[26px] shrink-0 items-center justify-center text-[var(--dim)] transition-colors hover:text-[var(--red)]"
            onClick={() => onChange(ports.filter((_, i) => i !== index))}
          >
            <Trash2 size={12} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="flex h-[26px] w-fit items-center gap-1 rounded-[2px] border border-dashed border-[var(--line-strong)] px-2 font-mono text-[10px] text-[var(--dim)] transition-colors hover:border-[var(--amber)] hover:text-[var(--amber)]"
        onClick={() => onChange([...ports, { port: 0, protocol: 'tcp', service: '' }])}
      >
        <Plus size={11} /> 添加端口
      </button>
    </div>
  );
}
