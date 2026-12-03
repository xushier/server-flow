import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { PROTOCOL_LABELS } from '../../../../shared/types';
import type { PortEntry, ProxyRule } from '../../../../shared/types';
import ProxiesEditor, { parseProxyUrl, proxyUrlOf } from './ProxiesEditor';

interface ServicesEditorProps {
  ports: PortEntry[];
  proxies: ProxyRule[];
  ip?: string;
  onPortsChange: (ports: PortEntry[]) => void;
  onProxiesChange: (proxies: ProxyRule[]) => void;
}

/**
 * 以「端口服务」为中心合并端口映射、反向代理与快捷访问：
 * 每个端口展示内网地址、与之关联的反代规则以及最终外网访问地址。
 */
export default function ServicesEditor({
  ports,
  proxies,
  ip,
  onPortsChange,
  onProxiesChange,
}: ServicesEditorProps) {
  const updatePort = (index: number, patch: Partial<PortEntry>) => {
    onPortsChange(ports.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const updateProxy = (index: number, patch: Partial<ProxyRule>) => {
    onProxiesChange(proxies.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const removeProxy = (index: number) => {
    onProxiesChange(proxies.filter((_, i) => i !== index));
  };

  const applyPastedUrl = (index: number, raw: string): boolean => {
    const parsed = parseProxyUrl(raw);
    if (!parsed) return false;
    updateProxy(index, parsed);
    return true;
  };

  const addProxyForPort = (port: PortEntry) => {
    onProxiesChange([
      ...proxies,
      {
        domain: '',
        urlScheme: 'https',
        urlPort: 0,
        targetIp: ip ?? '',
        targetPort: port.port,
        scheme: 'http',
        provider: 'NPM',
        enabled: true,
      },
    ]);
  };

  const unmatched = proxies
    .map((proxy, index) => ({ proxy, index }))
    .filter(({ proxy }) => !ports.some((port) => port.port > 0 && port.port === proxy.targetPort));
  const unmatchedIndexes = new Set(unmatched.map(({ index }) => index));
  const matchedProxies = proxies.filter((_, index) => !unmatchedIndexes.has(index));

  return (
    <div className="flex flex-col gap-2.5">
      {ports.length === 0 && (
        <p className="font-mono text-[10px] text-[var(--dim)]">
          暂无端口服务，添加端口后可关联反向代理与外网访问
        </p>
      )}

      {ports.map((port, index) => {
        const related = proxies
          .map((proxy, proxyIndex) => ({ proxy, proxyIndex }))
          .filter(({ proxy }) => port.port > 0 && proxy.targetPort === port.port);
        const internal =
          ip && ip !== '—' && port.port > 0 ? `http://${ip}:${port.port}` : null;

        return (
          <div
            key={index}
            className="rounded-[2px] border border-[var(--line)] bg-[var(--surface-fill)] p-2"
          >
            <div className="flex items-center gap-1.5">
              <input
                value={port.port || ''}
                onChange={(event) =>
                  updatePort(index, { port: Number(event.target.value.replace(/[^\d]/g, '')) })
                }
                placeholder="端口"
                className="field h-[28px] w-[60px] text-center"
              />
              <select
                value={port.protocol}
                onChange={(event) =>
                  updatePort(index, { protocol: event.target.value as PortEntry['protocol'] })
                }
                className="field h-[28px] w-[80px] px-1 text-[10px]"
              >
                {(Object.keys(PROTOCOL_LABELS) as PortEntry['protocol'][]).map((value) => (
                  <option key={value} value={value}>
                    {PROTOCOL_LABELS[value]}
                  </option>
                ))}
              </select>
              <input
                value={port.service ?? ''}
                onChange={(event) => updatePort(index, { service: event.target.value })}
                placeholder="用途说明"
                className="field h-[28px] min-w-0 flex-1"
              />
              <div
                className="flex shrink-0 items-center gap-1"
                title="在拓扑中显示该端口的服务卡片，并在「子设备或服务」中列出；关闭后仅保留端口记录"
              >
                <span className="font-mono text-[9px] text-[var(--dim)]">卡片</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!!port.card}
                  aria-label="显示服务卡片"
                  disabled={port.port <= 0}
                  onClick={() => updatePort(index, { card: !port.card })}
                  className={`relative h-[16px] w-[28px] shrink-0 rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    port.card
                      ? 'border-[var(--amber)] bg-[rgba(var(--amber-rgb),0.28)]'
                      : 'border-[var(--line-strong)] bg-[var(--surface-fill-strong)]'
                  }`}
                >
                  <span
                    className={`absolute top-[2px] h-[10px] w-[10px] rounded-full transition-all ${
                      port.card ? 'left-[14px] bg-[var(--amber)]' : 'left-[2px] bg-[var(--dim)]'
                    }`}
                  />
                </button>
              </div>
              <button
                type="button"
                className="flex h-[28px] w-[24px] shrink-0 items-center justify-center text-[var(--dim)] transition-colors hover:text-[var(--red)]"
                onClick={() => onPortsChange(ports.filter((_, i) => i !== index))}
              >
                <Trash2 size={12} />
              </button>
            </div>

            {port.port > 0 && (
              <div className="mt-2 flex flex-col gap-1.5 border-t border-[var(--line-soft)] pt-2">
                {internal ? (
                  <div className="flex items-center gap-1.5">
                    <span className="shrink-0 font-mono text-[9px] tracking-[0.08em] text-[var(--dim)]">
                      内网
                    </span>
                    <a
                      href={internal}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-0 flex-1 truncate font-mono text-[10px] text-[var(--muted)] hover:text-[var(--amber)] hover:underline"
                    >
                      {internal}
                    </a>
                  </div>
                ) : (
                  <p className="font-mono text-[9px] text-[var(--dim)]">
                    填写内网 IP 后显示内网访问地址
                  </p>
                )}

                {related.map(({ proxy, proxyIndex }) => (
                  <div
                    key={proxyIndex}
                    className="rounded-[2px] border border-[var(--line-soft)] bg-[var(--surface-fill-strong)] p-1.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="w-[24px] shrink-0 font-mono text-[9px] text-[var(--amber)]">
                        外网
                      </span>
                      <select
                        value={proxy.urlScheme ?? proxy.scheme ?? 'https'}
                        onChange={(event) =>
                          updateProxy(proxyIndex, {
                            urlScheme: event.target.value as ProxyRule['urlScheme'],
                          })
                        }
                        className="field h-[26px] w-[66px] px-1 text-[10px]"
                      >
                        <option value="https">HTTPS</option>
                        <option value="http">HTTP</option>
                      </select>
                      <input
                        value={proxy.domain}
                        onChange={(event) =>
                          updateProxy(proxyIndex, { domain: event.target.value })
                        }
                        onPaste={(event) => {
                          const text = event.clipboardData.getData('text');
                          if (applyPastedUrl(proxyIndex, text)) event.preventDefault();
                        }}
                        onBlur={(event) => {
                          if (event.target.value.includes('://')) {
                            applyPastedUrl(proxyIndex, event.target.value);
                          }
                        }}
                        placeholder="service.home.lab"
                        className="field h-[26px] min-w-0 flex-1 text-[11px]"
                      />
                      <span className="text-[var(--dim)]">:</span>
                      <input
                        value={proxy.urlPort || ''}
                        onChange={(event) =>
                          updateProxy(proxyIndex, {
                            urlPort: Number(event.target.value.replace(/[^\d]/g, '')),
                          })
                        }
                        placeholder="端口"
                        className="field h-[26px] w-[50px] text-center text-[11px]"
                      />
                      <button
                        type="button"
                        className="flex h-[26px] w-[22px] shrink-0 items-center justify-center text-[var(--dim)] hover:text-[var(--red)]"
                        onClick={() => removeProxy(proxyIndex)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span className="w-[24px] shrink-0 font-mono text-[9px] text-[var(--dim)]">
                        目标
                      </span>
                      <select
                        value={proxy.scheme ?? 'http'}
                        onChange={(event) =>
                          updateProxy(proxyIndex, {
                            scheme: event.target.value as ProxyRule['scheme'],
                          })
                        }
                        className="field h-[26px] w-[66px] px-1 text-[10px]"
                      >
                        <option value="http">HTTP</option>
                        <option value="https">HTTPS</option>
                      </select>
                      <input
                        value={proxy.targetIp}
                        onChange={(event) =>
                          updateProxy(proxyIndex, { targetIp: event.target.value })
                        }
                        placeholder="目标 IP"
                        className="field h-[26px] min-w-0 flex-1 text-[11px]"
                      />
                      <span className="text-[var(--dim)]">:</span>
                      <input
                        value={proxy.targetPort || ''}
                        onChange={(event) =>
                          updateProxy(proxyIndex, {
                            targetPort: Number(event.target.value.replace(/[^\d]/g, '')),
                          })
                        }
                        placeholder="端口"
                        className="field h-[26px] w-[50px] text-center text-[11px]"
                      />
                      <span className="w-[22px] shrink-0" />
                    </div>
                    <p className="mt-1.5 truncate font-mono text-[9px] text-[var(--dim)]">
                      {proxy.domain ? (
                        <a
                          href={proxyUrlOf(proxy)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-full items-center gap-1 text-[var(--amber)] hover:underline"
                        >
                          <ExternalLink size={9} className="shrink-0" />
                          <span className="truncate">{proxyUrlOf(proxy)}</span>
                        </a>
                      ) : (
                        '粘贴完整 URL 可自动拆分协议、主机与端口'
                      )}
                    </p>
                  </div>
                ))}

                <button
                  type="button"
                  className="flex h-[24px] w-fit items-center gap-1 rounded-[2px] border border-dashed border-[var(--line-strong)] px-2 font-mono text-[9px] text-[var(--dim)] transition-colors hover:border-[var(--amber)] hover:text-[var(--amber)]"
                  onClick={() => addProxyForPort(port)}
                >
                  <Plus size={10} /> 反向代理
                </button>
              </div>
            )}
          </div>
        );
      })}

      <button
        type="button"
        className="flex h-[26px] w-fit items-center gap-1 rounded-[2px] border border-dashed border-[var(--line-strong)] px-2 font-mono text-[10px] text-[var(--dim)] transition-colors hover:border-[var(--amber)] hover:text-[var(--amber)]"
        onClick={() =>
          onPortsChange([...ports, { port: 0, protocol: 'tcp', service: '', card: false }])
        }
      >
        <Plus size={11} /> 添加端口服务
      </button>

      {unmatched.length > 0 && (
        <div className="rounded-[2px] border border-dashed border-[var(--line)] p-2">
          <p className="mb-1.5 font-mono text-[9px] tracking-[0.08em] text-[var(--dim)]">
            未关联端口的反向代理
          </p>
          <ProxiesEditor
            proxies={unmatched.map(({ proxy }) => proxy)}
            defaultIp={ip}
            defaultPort={ports[0]?.port}
            onChange={(next) => onProxiesChange([...matchedProxies, ...next])}
          />
        </div>
      )}
    </div>
  );
}
