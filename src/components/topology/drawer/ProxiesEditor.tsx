import { Plus, Trash2 } from 'lucide-react';
import type { ProxyRule } from '../../../../shared/types';

interface ProxiesEditorProps {
  proxies: ProxyRule[];
  defaultIp?: string;
  defaultPort?: number;
  onChange: (proxies: ProxyRule[]) => void;
}

export default function ProxiesEditor({
  proxies,
  defaultIp,
  defaultPort,
  onChange,
}: ProxiesEditorProps) {
  const update = (index: number, patch: Partial<ProxyRule>) => {
    onChange(proxies.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  return (
    <div className="flex flex-col gap-2.5">
      {proxies.length === 0 && (
        <p className="font-mono text-[10px] text-[var(--dim)]">暂无反向代理规则</p>
      )}
      {proxies.map((proxy, index) => (
        <div
          key={`${proxy.domain}-${index}`}
          className="rounded-[2px] border border-[var(--line)] bg-[var(--surface-fill)] p-2"
        >
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[9px] tracking-[0.1em] text-[var(--amber)]">URL</span>
            <input
              value={proxy.domain}
              onChange={(event) => update(index, { domain: event.target.value })}
              placeholder="service.home.lab"
              className="field h-[26px] flex-1 text-[11px]"
            />
            <button
              type="button"
              className="flex h-[26px] w-[24px] items-center justify-center text-[var(--dim)] hover:text-[var(--red)]"
              onClick={() => onChange(proxies.filter((_, i) => i !== index))}
            >
              <Trash2 size={12} />
            </button>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <select
              value={proxy.scheme ?? 'https'}
              onChange={(event) => update(index, { scheme: event.target.value as ProxyRule['scheme'] })}
              className="field h-[26px] w-[68px] px-1 text-[10px]"
            >
              <option value="https">HTTPS</option>
              <option value="http">HTTP</option>
            </select>
            <input
              value={proxy.targetIp}
              onChange={(event) => update(index, { targetIp: event.target.value })}
              placeholder="目标 IP"
              className="field h-[26px] flex-1 text-[11px]"
            />
            <span className="text-[var(--dim)]">:</span>
            <input
              value={proxy.targetPort || ''}
              onChange={(event) =>
                update(index, { targetPort: Number(event.target.value.replace(/[^\d]/g, '')) })
              }
              placeholder="端口"
              className="field h-[26px] w-[58px] text-center text-[11px]"
            />
          </div>
        </div>
      ))}
      <button
        type="button"
        className="flex h-[26px] w-fit items-center gap-1 rounded-[2px] border border-dashed border-[var(--line-strong)] px-2 font-mono text-[10px] text-[var(--dim)] transition-colors hover:border-[var(--amber)] hover:text-[var(--amber)]"
        onClick={() =>
          onChange([
            ...proxies,
            {
              domain: '',
              targetIp: defaultIp ?? '',
              targetPort: defaultPort ?? 0,
              scheme: 'https',
              provider: 'NPM',
              enabled: true,
            },
          ])
        }
      >
        <Plus size={11} /> 添加反代规则
      </button>
    </div>
  );
}
