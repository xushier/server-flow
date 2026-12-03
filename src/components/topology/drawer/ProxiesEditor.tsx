import { Plus, Trash2 } from 'lucide-react';
import type { ProxyRule } from '../../../../shared/types';
import { SliderSelect } from '@/components/ui/Select';

interface ProxiesEditorProps {
  proxies: ProxyRule[];
  defaultIp?: string;
  defaultPort?: number;
  onChange: (proxies: ProxyRule[]) => void;
}

/** 解析粘贴或输入的完整 URL，返回协议、主机名与端口 */
export function parseProxyUrl(raw: string): Partial<ProxyRule> | null {
  const text = raw.trim();
  if (!text || !/[:\/]/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return {
      domain: url.hostname,
      urlScheme: url.protocol === 'https:' ? 'https' : 'http',
      urlPort: url.port ? Number(url.port) : 0,
    };
  } catch {
    return null;
  }
}

function proxyUrlOf(proxy: ProxyRule): string {
  const scheme = proxy.urlScheme ?? proxy.scheme ?? 'https';
  const defaultPort = scheme === 'https' ? 443 : 80;
  const port = proxy.urlPort && proxy.urlPort !== defaultPort ? `:${proxy.urlPort}` : '';
  return `${scheme}://${proxy.domain}${port}`;
}

export { proxyUrlOf };

export default function ProxiesEditor({
  proxies,
  defaultIp,
  defaultPort,
  onChange,
}: ProxiesEditorProps) {
  const update = (index: number, patch: Partial<ProxyRule>) => {
    onChange(proxies.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const applyPastedUrl = (index: number, raw: string): boolean => {
    const parsed = parseProxyUrl(raw);
    if (!parsed) return false;
    update(index, parsed);
    return true;
  };

  return (
    <div className="flex flex-col gap-2.5">
      {proxies.length === 0 && (
        <p className="font-mono text-[10px] text-[var(--dim)]">暂无反向代理规则</p>
      )}
      {proxies.map((proxy, index) => (
        <div
          key={index}
          className="rounded-[2px] border border-[var(--line)] bg-[var(--surface-fill)] p-2"
        >
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[9px] tracking-[0.1em] text-[var(--amber)]">URL</span>
            <SliderSelect
              value={proxy.urlScheme ?? proxy.scheme ?? 'https'}
              options={[
                { value: 'https', label: 'HTTPS' },
                { value: 'http', label: 'HTTP' },
              ]}
              onChange={(urlScheme) => update(index, { urlScheme })}
              size="xs"
              className="w-[82px] shrink-0"
            />
            <input
              value={proxy.domain}
              onChange={(event) => update(index, { domain: event.target.value })}
              onPaste={(event) => {
                const text = event.clipboardData.getData('text');
                if (applyPastedUrl(index, text)) event.preventDefault();
              }}
              onBlur={(event) => {
                if (event.target.value.includes('://')) applyPastedUrl(index, event.target.value);
              }}
              placeholder="service.home.lab"
              className="field h-[26px] flex-1 text-[11px]"
            />
            <span className="text-[var(--dim)]">:</span>
            <input
              value={proxy.urlPort || ''}
              onChange={(event) =>
                update(index, { urlPort: Number(event.target.value.replace(/[^\d]/g, '')) })
              }
              placeholder="端口"
              className="field h-[26px] w-[52px] text-center text-[11px]"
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
            <span className="w-[24px] shrink-0 font-mono text-[9px] text-[var(--dim)]">目标</span>
            <SliderSelect
              value={proxy.scheme ?? 'https'}
              options={[
                { value: 'https', label: 'HTTPS' },
                { value: 'http', label: 'HTTP' },
              ]}
              onChange={(scheme) => update(index, { scheme })}
              size="xs"
              className="w-[82px] shrink-0"
            />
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
              className="field h-[26px] w-[52px] text-center text-[11px]"
            />
          </div>
          <p className="mt-1.5 truncate font-mono text-[9px] text-[var(--dim)]" title={proxyUrlOf(proxy)}>
            {proxy.domain ? proxyUrlOf(proxy) : '粘贴完整 URL 可自动拆分协议、主机与端口'}
          </p>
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
              urlScheme: 'https',
              urlPort: 0,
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
