import { useState, type Dispatch, type SetStateAction } from 'react';
import {
  Boxes,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Server,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useTopologyStore } from '@/store/useTopologyStore';
import type { SshDiscoveryResult } from '../../../shared/types';
import ParentPicker from './ParentPicker';

type AuthMode = 'password' | 'key';

export default function SshPanel() {
  const nodes = useTopologyStore((state) => state.nodes);
  const bulkAdd = useTopologyStore((state) => state.bulkAdd);
  const saving = useTopologyStore((state) => state.saving);

  const [host, setHost] = useState('192.168.1.10');
  const [port, setPort] = useState(22);
  const [username, setUsername] = useState('root');
  const [authMode, setAuthMode] = useState<AuthMode>('password');
  const [password, setPassword] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [parentId, setParentId] = useState('');
  const [result, setResult] = useState<SshDiscoveryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedContainers, setSelectedContainers] = useState<Set<string>>(new Set());
  const [selectedServices, setSelectedServices] = useState<Set<string>>(new Set());

  const scope = parentId ?? '';
  const existingContainers = new Set(
    nodes
      .filter((node) => node.kind === 'docker' && (node.parentId ?? '') === scope)
      .map((node) => node.name.toLowerCase()),
  );
  const existingServices = new Set(
    nodes
      .filter(
        (node) =>
          node.kind === 'device' &&
          (node.parentId ?? '') === scope &&
          (node.tags?.includes('systemd') || node.meta?.systemd === true),
      )
      .map((node) => node.name.toLowerCase()),
  );

  const containers = result?.containers ?? [];
  const services = result?.services ?? [];
  const importableContainers = containers.filter(
    (item) => !existingContainers.has(item.name.toLowerCase()),
  );
  const importableServices = services.filter(
    (item) => !existingServices.has(item.name.toLowerCase()),
  );

  const connect = async () => {
    setError('');
    if (!host.trim() || !username.trim()) {
      setError('请填写主机地址与用户名');
      return;
    }
    if (authMode === 'password' && !password) {
      setError('请填写登录密码');
      return;
    }
    if (authMode === 'key' && !privateKey.trim()) {
      setError('请粘贴私钥内容');
      return;
    }
    setLoading(true);
    try {
      const data = await api.discoverSsh({
        host: host.trim(),
        port: Number(port) || 22,
        username: username.trim(),
        password: authMode === 'password' ? password : undefined,
        privateKey: authMode === 'key' ? privateKey : undefined,
        passphrase: authMode === 'key' && passphrase ? passphrase : undefined,
      });
      setResult(data);
      setSelectedContainers(
        new Set(
          data.containers
            .filter(
              (item) =>
                item.state === 'running' && !existingContainers.has(item.name.toLowerCase()),
            )
            .map((item) => item.id || item.name),
        ),
      );
      setSelectedServices(
        new Set(
          data.services
            .filter((item) => !existingServices.has(item.name.toLowerCase()))
            .map((item) => item.name),
        ),
      );
    } catch (err) {
      setError((err as Error).message);
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const importSelected = async () => {
    if (!result) return;
    const pickedContainers = result.containers.filter(
      (item) =>
        selectedContainers.has(item.id || item.name) &&
        !existingContainers.has(item.name.toLowerCase()),
    );
    const pickedServices = result.services.filter(
      (item) =>
        selectedServices.has(item.name) && !existingServices.has(item.name.toLowerCase()),
    );
    if (!pickedContainers.length && !pickedServices.length) return;

    const hostLabel = result.host.hostname || host;
    await bulkAdd(
      [
        ...pickedContainers.map((container) => ({
          name: container.name,
          kind: 'docker' as const,
          status: (container.state === 'running' ? 'online' : 'offline') as 'online' | 'offline',
          ports: container.ports.map((item) => ({
            port: item.privatePort,
            protocol: (item.type === 'udp' ? 'udp' : 'tcp') as 'tcp' | 'udp',
            service: item.publicPort ? `宿主 ${item.publicPort}` : undefined,
          })),
          tags: ['Docker', 'SSH', ...(container.composeProject ? [container.composeProject] : [])],
          notes: [
            `SSH 导入（${hostLabel}:${port}）· ${container.image}`,
            container.status,
            container.composeProject
              ? `Compose ${container.composeProject}/${container.composeService ?? ''}`
              : '',
          ]
            .filter(Boolean)
            .join(' · '),
          meta: {
            image: container.image,
            state: container.state,
            ...(container.composeProject ? { compose: container.composeProject } : {}),
          },
        })),
        ...pickedServices.map((service) => ({
          name: service.name,
          kind: 'device' as const,
          status: 'online' as const,
          tags: ['systemd', '服务', 'SSH'],
          notes: [`SSH 导入（${hostLabel}:${port}）· systemd 服务`, service.description ?? '']
            .filter(Boolean)
            .join(' · '),
          meta: {
            systemd: true,
            host: hostLabel,
          },
        })),
      ],
      parentId || null,
    );
    setSelectedContainers(new Set());
    setSelectedServices(new Set());
  };

  const toggle = (
    setter: Dispatch<SetStateAction<Set<string>>>,
    key: string,
  ) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const toggleAllContainers = () => {
    if (selectedContainers.size === importableContainers.length) setSelectedContainers(new Set());
    else setSelectedContainers(new Set(importableContainers.map((item) => item.id || item.name)));
  };

  const toggleAllServices = () => {
    if (selectedServices.size === importableServices.length) setSelectedServices(new Set());
    else setSelectedServices(new Set(importableServices.map((item) => item.name)));
  };

  const selectedCount =
    importableContainers.filter((item) => selectedContainers.has(item.id || item.name)).length +
    importableServices.filter((item) => selectedServices.has(item.name)).length;

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
      <div className="panel flex flex-col gap-3 p-4">
        <div>
          <div className="font-display text-[13px] font-semibold">通用 Linux SSH 登录</div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
            兼容任意发行版：通过 SSH 读取主机信息、Docker 容器、systemd 服务与监听端口。
          </p>
        </div>

        <div className="grid grid-cols-[1fr_78px] gap-2">
          <label className="flex flex-col gap-1.5">
            <span className="label-xs">主机地址</span>
            <input
              value={host}
              onChange={(event) => setHost(event.target.value)}
              placeholder="192.168.1.10"
              className="field"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="label-xs">端口</span>
            <input
              value={port}
              onChange={(event) =>
                setPort(Number(event.target.value.replace(/[^\d]/g, '')) || 22)
              }
              className="field"
            />
          </label>
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="label-xs">用户名</span>
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="root / ubuntu / debian"
            className="field"
          />
        </label>

        <div className="flex overflow-hidden rounded-[2px] border border-[var(--line)]">
          {(
            [
              { key: 'password' as const, label: '密码登录', icon: Lock },
              { key: 'key' as const, label: '私钥登录', icon: KeyRound },
            ]
          ).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setAuthMode(key)}
              className={`flex flex-1 items-center justify-center gap-1.5 py-2 text-[11px] transition-colors ${
                authMode === key
                  ? 'bg-[rgba(var(--amber-rgb),0.1)] text-[var(--amber)]'
                  : 'text-[var(--muted)] hover:bg-[var(--hover-bg)]'
              }`}
            >
              <Icon size={12} />
              {label}
            </button>
          ))}
        </div>

        {authMode === 'password' ? (
          <label className="flex flex-col gap-1.5">
            <span className="label-xs">密码</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="SSH 登录密码"
              className="field"
            />
          </label>
        ) : (
          <>
            <label className="flex flex-col gap-1.5">
              <span className="label-xs">私钥内容</span>
              <textarea
                value={privateKey}
                onChange={(event) => setPrivateKey(event.target.value)}
                placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                rows={5}
                className="field resize-y font-mono text-[9px]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="label-xs">私钥口令（可选）</span>
              <input
                type="password"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
                className="field"
              />
            </label>
          </>
        )}

        <ParentPicker
          value={parentId}
          onChange={setParentId}
          kinds={['host', 'vm', 'lxc', 'nas', 'device', 'switch', 'router']}
          label="归入宿主（可选）"
        />

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void connect()}
          disabled={loading}
        >
          {loading ? <Loader2 size={12} className="animate-spin" /> : <Terminal size={12} />}
          {loading ? '正在读取…' : 'SSH 连接并读取'}
        </button>

        {error && (
          <div className="flex items-start gap-2 rounded-[2px] border border-[rgba(228,106,82,0.35)] bg-[rgba(228,106,82,0.06)] px-2.5 py-2 text-[10px] leading-relaxed text-[var(--red)]">
            <ShieldAlert size={12} className="mt-[1px] shrink-0" />
            {error}
          </div>
        )}

        <div className="mt-1 border-t border-[var(--line)] pt-3 font-mono text-[9px] leading-relaxed text-[var(--dim)]">
          需要远端开启 SSH，并允许读取 docker ps / systemctl / ss。
          非 Debian 系（Alpine、OpenWrt 等）会跳过缺失命令，仍可导入其余结果。
        </div>
      </div>

      <div className="panel flex min-w-0 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-2.5">
          <span className="flex items-center gap-2 font-display text-[12px] font-semibold">
            <Server size={13} className="text-[var(--teal)]" /> 远端清单
          </span>
          {result && (
            <>
              <span className="badge badge-accent">{result.host.hostname || host}</span>
              {result.host.os && (
                <span className="badge badge-blue max-w-[190px] truncate" title={result.host.os}>
                  {result.host.os}
                </span>
              )}
              {result.host.arch && <span className="badge badge-muted">{result.host.arch}</span>}
              {result.host.docker ? (
                <span className="badge badge-green">Docker {result.host.dockerVersion ?? ''}</span>
              ) : (
                <span className="badge badge-muted">未检测到 Docker</span>
              )}
              <span className="badge badge-teal">{result.listeningPorts.length} 监听端口</span>
            </>
          )}
          <div className="ml-auto flex items-center gap-2">
            <span className="font-mono text-[9px] text-[var(--dim)]">
              {selectedCount} 已选
            </span>
            <button
              type="button"
              className="btn btn-primary h-[26px]"
              disabled={!selectedCount || saving}
              onClick={() => void importSelected()}
            >
              导入选中
            </button>
          </div>
        </div>

        <div className="max-h-[520px] overflow-auto">
          {!result && (
            <div className="px-4 py-14 text-center font-mono text-[10px] text-[var(--dim)]">
              {loading ? '正在通过 SSH 读取远端信息…' : '填写主机信息后点击「SSH 连接并读取」'}
            </div>
          )}

          {result && (
            <>
              <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[var(--panel-2)] px-4 py-2">
                <Boxes size={12} className="text-[var(--amber)]" />
                <span className="font-display text-[11px] font-semibold">Docker 容器</span>
                <span className="badge badge-muted">{containers.length}</span>
                <button
                  type="button"
                  className="ml-auto font-mono text-[9px] text-[var(--muted)] hover:text-[var(--amber)]"
                  onClick={toggleAllContainers}
                  disabled={!importableContainers.length}
                >
                  全选可导入
                </button>
              </div>
              <table className="w-full min-w-[640px] border-collapse text-left">
                <thead className="bg-[var(--surface-fill)] font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--dim)]">
                  <tr>
                    <th className="w-9 px-3 py-2" />
                    <th className="px-2 py-2 font-normal">容器名</th>
                    <th className="px-2 py-2 font-normal">镜像</th>
                    <th className="px-2 py-2 font-normal">状态</th>
                    <th className="px-2 py-2 font-normal">端口</th>
                  </tr>
                </thead>
                <tbody>
                  {containers.map((container) => {
                    const key = container.id || container.name;
                    const existing = existingContainers.has(container.name.toLowerCase());
                    return (
                      <tr
                        key={key}
                        className={`border-b border-[var(--line-hair)] hover:bg-[var(--hover-bg-soft)] ${
                          existing ? 'opacity-45' : 'cursor-pointer'
                        }`}
                        onClick={() => {
                          if (!existing) toggle(setSelectedContainers, key);
                        }}
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={selectedContainers.has(key)}
                            disabled={existing}
                            onChange={() => undefined}
                            className="h-3 w-3 accent-[var(--amber)]"
                          />
                        </td>
                        <td className="max-w-[180px] truncate px-2 py-2 text-[11px] text-[var(--text)]">
                          {container.name}
                          {existing && (
                            <span className="ml-1.5 font-mono text-[8px] text-[var(--dim)]">
                              已存在
                            </span>
                          )}
                        </td>
                        <td className="max-w-[200px] truncate px-2 py-2 font-mono text-[9px] text-[var(--muted)]">
                          {container.image || '—'}
                        </td>
                        <td className="px-2 py-2">
                          <span
                            className={`badge ${
                              container.state === 'running'
                                ? 'badge-status-online'
                                : 'badge-status-offline'
                            }`}
                          >
                            {container.state || 'unknown'}
                          </span>
                        </td>
                        <td className="max-w-[170px] truncate px-2 py-2 font-mono text-[9px] text-[var(--muted)]">
                          {container.ports
                            .map((item) =>
                              item.publicPort
                                ? `${item.publicPort}→${item.privatePort}`
                                : `${item.privatePort}`,
                            )
                            .join(', ') || '—'}
                        </td>
                      </tr>
                    );
                  })}
                  {!containers.length && (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center font-mono text-[10px] text-[var(--dim)]">
                        未读取到容器
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              <div className="flex items-center gap-2 border-y border-[var(--line)] bg-[var(--panel-2)] px-4 py-2">
                <CheckCircle2 size={12} className="text-[var(--teal)]" />
                <span className="font-display text-[11px] font-semibold">systemd 运行中服务</span>
                <span className="badge badge-muted">{services.length}</span>
                <button
                  type="button"
                  className="ml-auto font-mono text-[9px] text-[var(--muted)] hover:text-[var(--amber)]"
                  onClick={toggleAllServices}
                  disabled={!importableServices.length}
                >
                  全选可导入
                </button>
              </div>
              <table className="w-full min-w-[560px] border-collapse text-left">
                <thead className="bg-[var(--surface-fill)] font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--dim)]">
                  <tr>
                    <th className="w-9 px-3 py-2" />
                    <th className="px-2 py-2 font-normal">服务名</th>
                    <th className="px-2 py-2 font-normal">说明</th>
                  </tr>
                </thead>
                <tbody>
                  {services.map((service) => {
                    const existing = existingServices.has(service.name.toLowerCase());
                    return (
                      <tr
                        key={service.name}
                        className={`border-b border-[var(--line-hair)] hover:bg-[var(--hover-bg-soft)] ${
                          existing ? 'opacity-45' : 'cursor-pointer'
                        }`}
                        onClick={() => {
                          if (!existing) toggle(setSelectedServices, service.name);
                        }}
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={selectedServices.has(service.name)}
                            disabled={existing}
                            onChange={() => undefined}
                            className="h-3 w-3 accent-[var(--amber)]"
                          />
                        </td>
                        <td className="px-2 py-2 font-mono text-[10px] text-[var(--text)]">
                          {service.name}
                          {existing && (
                            <span className="ml-1.5 font-mono text-[8px] text-[var(--dim)]">
                              已存在
                            </span>
                          )}
                        </td>
                        <td className="max-w-[320px] truncate px-2 py-2 text-[10px] text-[var(--muted)]">
                          {service.description ?? '—'}
                        </td>
                      </tr>
                    );
                  })}
                  {!services.length && (
                    <tr>
                      <td colSpan={3} className="px-4 py-6 text-center font-mono text-[10px] text-[var(--dim)]">
                        未读取到 systemd 服务
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {result.listeningPorts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 px-4 py-3">
                  <span className="label-xs mr-1">监听端口</span>
                  {result.listeningPorts.map((listenPort) => (
                    <span key={listenPort} className="badge badge-teal">
                      {listenPort}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
