import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Database,
  Download,
  GitBranch,
  HardDrive,
  Loader2,
  Pencil,
  Plus,
  Save,
  Settings2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import AppShell from '@/components/layout/AppShell';
import { SliderSelect } from '@/components/ui/Select';
import { api, type AppSettings, type SessionUser, type SettingsPayload } from '@/lib/api';
import { APP_VERSION, CHANGELOG } from '@/lib/version';
import { useAuthStore } from '@/store/useAuthStore';

type Tab = 'general' | 'users';
type UserDraft = SessionUser & { password?: string };

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(2)} MB`;
}

function formatUptime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)} 天 ${hours % 24} 小时`;
  return `${hours} 小时 ${minutes} 分`;
}

export default function SettingsPage() {
  const sessionUser = useAuthStore((state) => state.user);
  const authRequired = useAuthStore((state) => state.authRequired);
  const refreshAuth = useAuthStore((state) => state.refresh);
  const [tab, setTab] = useState<Tab>('general');
  const [payload, setPayload] = useState<SettingsPayload | null>(null);
  const [form, setForm] = useState<AppSettings | null>(null);
  const [users, setUsers] = useState<SessionUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<UserDraft | null>(null);
  const [creating, setCreating] = useState(false);
  const [newUser, setNewUser] = useState({
    username: '',
    displayName: '',
    password: '',
    role: 'viewer' as 'admin' | 'viewer',
  });

  const notify = (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(''), 2600);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [settingsRes, usersRes] = await Promise.all([api.getSettings(), api.listUsers()]);
      setPayload(settingsRes);
      setForm(settingsRes.settings);
      setUsers(usersRes.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取设置失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveGeneral = async () => {
    if (!form) return;
    setPending('general');
    setError('');
    try {
      const days = Math.max(1, Math.min(30, Number(form.sessionDays) || 7));
      const res = await api.saveSettings({
        siteName: form.siteName.trim() || 'ServerFlow',
        siteSubtitle: form.siteSubtitle.trim(),
        sessionDays: String(days),
      });
      setForm(res.settings);
      setPayload((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      await refreshAuth();
      notify('站点信息已保存');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setPending(null);
    }
  };

  const toggleAuth = async () => {
    const next = !authRequired;
    if (
      next &&
      !window.confirm('开启后所有页面都需要登录，请确认已记住管理员密码。确定继续？')
    ) {
      return;
    }
    setPending('auth');
    setError('');
    try {
      const res = await api.saveSettings({ authRequired: String(next) });
      setForm(res.settings);
      setPayload((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      await refreshAuth();
      notify(next ? '已开启登录校验' : '已关闭登录校验');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setPending(null);
    }
  };

  const createUser = async () => {
    if (!newUser.username.trim() || newUser.password.length < 6) {
      setError('用户名不能为空，密码至少 6 位');
      return;
    }
    setPending('create');
    setError('');
    try {
      await api.createUser({
        username: newUser.username.trim(),
        password: newUser.password,
        displayName: newUser.displayName.trim() || undefined,
        role: newUser.role,
      });
      setCreating(false);
      setNewUser({ username: '', displayName: '', password: '', role: 'viewer' });
      await load();
      notify('用户已创建');
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setPending(null);
    }
  };

  const saveUser = async () => {
    if (!editing) return;
    setPending('edit');
    setError('');
    try {
      const patch: { displayName?: string; role?: 'admin' | 'viewer'; password?: string } = {
        displayName: editing.displayName,
        role: editing.role,
      };
      if (editing.password) patch.password = editing.password;
      await api.updateUser(editing.id, patch);
      setEditing(null);
      await load();
      notify('用户已更新');
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新失败');
    } finally {
      setPending(null);
    }
  };

  const removeUser = async (user: SessionUser) => {
    if (!window.confirm(`确定删除用户「${user.username}」？`)) return;
    setPending(user.id);
    setError('');
    try {
      await api.deleteUser(user.id);
      await load();
      notify('用户已删除');
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败');
    } finally {
      setPending(null);
    }
  };

  const readOnly = sessionUser ? sessionUser.role !== 'admin' : false;

  return (
    <AppShell
      title="系统设置"
      subtitle="站点信息、访问安全与数据持久化"
      crumb="HOME LAB / SETTINGS"
    >
      <div className="h-full overflow-y-auto px-6 py-5">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1 rounded-[3px] border border-[var(--line)] bg-[var(--surface-fill)] p-1">
            {(
              [
                { key: 'general', label: '常规设置', icon: Settings2 },
                { key: 'users', label: '用户管理', icon: Users },
              ] as const
            ).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-[11px] transition-colors ${
                  tab === key
                    ? 'bg-[rgba(var(--amber-rgb),0.12)] text-[var(--amber)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon size={13} strokeWidth={1.7} />
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-[10px] text-[var(--dim)]">
            <ShieldCheck size={12} className="text-[var(--green)]" />
            {authRequired ? '登录校验已开启' : '本地模式（未开启登录）'}
          </div>
        </div>

        {message && (
          <div className="mb-4 rounded-[3px] border border-[rgba(122,215,141,0.35)] bg-[rgba(122,215,141,0.08)] px-3 py-2 text-[11px] text-[var(--text)]">
            {message}
          </div>
        )}
        {error && (
          <div className="mb-4 rounded-[3px] border border-[rgba(228,106,82,0.4)] bg-[var(--danger-surface)] px-3 py-2 text-[11px] text-[var(--text)]">
            {error}
          </div>
        )}

        {loading || !payload || !form ? (
          <div className="flex h-[240px] items-center justify-center text-[var(--dim)]">
            <Loader2 size={18} className="animate-spin" />
          </div>
        ) : tab === 'general' ? (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section className="panel p-5">
              <div className="flex items-center gap-2">
                <Settings2 size={15} className="text-[var(--amber)]" />
                <span className="font-display text-[13px] font-semibold text-[var(--text)]">
                  站点信息
                </span>
              </div>
              <div className="mt-4 space-y-3">
                <label className="block">
                  <span className="label-xs">站点名称</span>
                  <input
                    className="field mt-1.5 w-full px-3 py-2"
                    value={form.siteName}
                    disabled={readOnly}
                    onChange={(event) =>
                      setForm({ ...form, siteName: event.target.value })
                    }
                  />
                </label>
                <label className="block">
                  <span className="label-xs">副标题</span>
                  <input
                    className="field mt-1.5 w-full px-3 py-2"
                    value={form.siteSubtitle}
                    disabled={readOnly}
                    onChange={(event) =>
                      setForm({ ...form, siteSubtitle: event.target.value })
                    }
                  />
                </label>
                <label className="block">
                  <span className="label-xs">会话有效期（天）</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    className="field mt-1.5 w-full px-3 py-2"
                    value={form.sessionDays}
                    disabled={readOnly}
                    onChange={(event) =>
                      setForm({ ...form, sessionDays: event.target.value })
                    }
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => void saveGeneral()}
                disabled={readOnly || pending === 'general'}
                className="btn btn-primary mt-4 flex h-[32px] items-center gap-1.5 px-3 text-[11px] disabled:opacity-50"
              >
                {pending === 'general' ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Save size={13} strokeWidth={1.8} />
                )}
                保存修改
              </button>
            </section>

            <section className="panel p-5">
              <div className="flex items-center gap-2">
                <ShieldCheck size={15} className="text-[var(--green)]" />
                <span className="font-display text-[13px] font-semibold text-[var(--text)]">
                  访问安全
                </span>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-[var(--muted)]">
                开启后，拓扑、机柜、服务与发现接口都需要登录；用户管理仅管理员可用。
                首次运行的默认管理员为 <span className="font-mono text-[var(--text)]">admin</span>，
                密码可在「用户管理」中重置。
              </p>
              <div className="mt-4 flex items-center justify-between rounded-[3px] border border-[var(--line)] bg-[var(--surface-fill)] px-3 py-2.5">
                <div>
                  <div className="text-[11px] text-[var(--text)]">登录校验</div>
                  <div className="mt-0.5 text-[10px] text-[var(--dim)]">
                    HttpOnly Cookie · 7 天有效
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleAuth()}
                  disabled={readOnly || pending === 'auth'}
                  className={`relative h-[22px] w-[40px] rounded-full border transition-colors disabled:opacity-50 ${
                    authRequired
                      ? 'border-[rgba(var(--amber-rgb),0.6)] bg-[rgba(var(--amber-rgb),0.28)]'
                      : 'border-[var(--line-strong)] bg-[var(--surface-fill-strong)]'
                  }`}
                  aria-pressed={authRequired}
                >
                  <span
                    className={`absolute top-[2px] h-[16px] w-[16px] rounded-full transition-all ${
                      authRequired
                        ? 'left-[20px] bg-[var(--amber)]'
                        : 'left-[2px] bg-[var(--dim)]'
                    }`}
                  />
                </button>
              </div>
              {!authRequired && (
                <div className="mt-3 text-[10px] leading-relaxed text-[var(--dim)]">
                  当前为本地模式：API 不校验登录，仅适合在内网或本机使用。
                </div>
              )}
            </section>

            <section className="panel p-5">
              <div className="flex items-center gap-2">
                <Database size={15} className="text-[var(--amber)]" />
                <span className="font-display text-[13px] font-semibold text-[var(--text)]">
                  数据持久化
                </span>
              </div>
              <dl className="mt-4 space-y-2.5 text-[11px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--dim)]">存储引擎</dt>
                  <dd className="font-mono text-[var(--text)]">{payload.storage.driver}</dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="shrink-0 text-[var(--dim)]">数据库文件</dt>
                  <dd className="break-all text-right font-mono text-[10px] text-[var(--muted)]">
                    {payload.storage.file}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--dim)]">文件大小</dt>
                  <dd className="font-mono text-[var(--text)]">
                    {formatBytes(payload.storage.sizeBytes)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--dim)]">数据量</dt>
                  <dd className="font-mono text-[var(--text)]">
                    {payload.storage.counts.nodes ?? 0} 节点 / {payload.storage.counts.edges ?? 0} 连线
                    / {payload.storage.counts.racks ?? 0} 机柜
                  </dd>
                </div>
              </dl>
              <a
                className="btn mt-4 flex h-[30px] w-fit items-center gap-1.5 px-3"
                href={api.exportUrl}
                download
              >
                <Download size={13} strokeWidth={1.7} />
                导出数据备份
              </a>
              <div className="mt-4 flex items-start gap-2 rounded-[3px] border border-[var(--line)] bg-[var(--surface-fill)] px-3 py-2 text-[10px] leading-relaxed text-[var(--muted)]">
                <HardDrive size={13} className="mt-[1px] shrink-0 text-[var(--dim)]" />
                Docker 部署时请把 <span className="font-mono text-[var(--text)]">/app/data</span>{' '}
                挂载到宿主机目录；旧版 db.json 会在首次启动时自动迁入 SQLite。
              </div>
            </section>

            <section className="panel p-5">
              <div className="flex items-center gap-2">
                <Database size={15} className="text-[var(--teal)]" />
                <span className="font-display text-[13px] font-semibold text-[var(--text)]">
                  运行环境
                </span>
              </div>
              <dl className="mt-4 space-y-2.5 text-[11px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--dim)]">Node.js</dt>
                  <dd className="font-mono text-[var(--text)]">{payload.server.node}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--dim)]">运行时长</dt>
                  <dd className="font-mono text-[var(--text)]">
                    {formatUptime(payload.server.uptime)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--dim)]">内存占用</dt>
                  <dd className="font-mono text-[var(--text)]">{payload.server.memoryMb} MB</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--dim)]">当前身份</dt>
                  <dd className="font-mono text-[var(--text)]">
                    {sessionUser
                      ? `${sessionUser.username}（${sessionUser.role === 'admin' ? '管理员' : '只读'}）`
                      : '本地管理员'}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="panel p-5 xl:col-span-2">
              <div className="flex items-center gap-2">
                <GitBranch size={15} className="text-[var(--amber)]" />
                <span className="font-display text-[13px] font-semibold text-[var(--text)]">
                  版本与更新
                </span>
                <span className="ml-auto rounded-[2px] border border-[rgba(var(--amber-rgb),0.35)] bg-[rgba(var(--amber-rgb),0.08)] px-2 py-0.5 font-mono text-[10px] text-[var(--amber)]">
                  v{APP_VERSION}
                </span>
              </div>
              <div className="mt-4 space-y-4">
                {CHANGELOG.map((entry) => (
                  <div key={`${entry.version}-${entry.date}`}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-[11px] text-[var(--text)]">
                        v{entry.version}
                      </span>
                      <span className="text-[11px] text-[var(--muted)]">{entry.title}</span>
                      <span className="ml-auto font-mono text-[10px] text-[var(--dim)]">
                        {entry.date}
                      </span>
                    </div>
                    <ul className="mt-1.5 space-y-1 text-[10px] leading-relaxed text-[var(--muted)]">
                      {entry.notes.map((note) => (
                        <li key={note} className="flex gap-1.5">
                          <span className="text-[var(--amber)]">·</span>
                          <span>{note}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <section className="panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Users size={15} className="text-[var(--amber)]" />
                <span className="font-display text-[13px] font-semibold text-[var(--text)]">
                  用户列表
                </span>
                <span className="font-mono text-[10px] text-[var(--dim)]">{users.length}</span>
              </div>
              <button
                type="button"
                onClick={() => setCreating(true)}
                disabled={readOnly}
                className="btn btn-primary flex h-[30px] items-center gap-1.5 px-3 text-[11px] disabled:opacity-50"
              >
                <UserPlus size={13} strokeWidth={1.8} />
                新增用户
              </button>
            </div>

            <table className="w-full text-left text-[11px]">
              <thead className="bg-[var(--surface-fill)] text-[10px] text-[var(--dim)]">
                <tr>
                  <th className="px-5 py-2.5 font-normal tracking-wide">用户名</th>
                  <th className="px-3 py-2.5 font-normal tracking-wide">显示名称</th>
                  <th className="px-3 py-2.5 font-normal tracking-wide">角色</th>
                  <th className="px-3 py-2.5 font-normal tracking-wide">最近登录</th>
                  <th className="px-5 py-2.5 text-right font-normal tracking-wide">操作</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr
                    key={user.id}
                    className="border-t border-[var(--line-hair)] transition-colors hover:bg-[var(--hover-bg-soft)]"
                  >
                    <td className="px-5 py-3 font-mono text-[var(--text)]">
                      {user.username}
                      {sessionUser?.id === user.id && (
                        <span className="ml-2 rounded-full border border-[rgba(var(--amber-rgb),0.4)] px-1.5 py-[1px] text-[9px] text-[var(--amber)]">
                          当前
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-[var(--muted)]">{user.displayName}</td>
                    <td className="px-3 py-3">
                      <span
                        className={`badge ${
                          user.role === 'admin'
                            ? 'badge-amber'
                            : 'badge-muted'
                        }`}
                      >
                        {user.role === 'admin' ? '管理员' : '只读'}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-[10px] text-[var(--dim)]">
                      {user.lastLoginAt
                        ? new Date(user.lastLoginAt).toLocaleString('zh-CN')
                        : '从未登录'}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          title="编辑"
                          onClick={() => setEditing({ ...user, password: '' })}
                          disabled={readOnly}
                          className="rounded-[2px] border border-transparent p-1.5 text-[var(--muted)] hover:border-[var(--line)] hover:text-[var(--text)] disabled:opacity-40"
                        >
                          <Pencil size={12} strokeWidth={1.8} />
                        </button>
                        <button
                          type="button"
                          title="删除"
                          onClick={() => void removeUser(user)}
                          disabled={readOnly || pending === user.id}
                          className="rounded-[2px] border border-transparent p-1.5 text-[var(--muted)] hover:border-[rgba(228,106,82,0.4)] hover:text-[var(--red)] disabled:opacity-40"
                        >
                          <Trash2 size={12} strokeWidth={1.8} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="border-t border-[var(--line)] px-5 py-3 text-[10px] text-[var(--dim)]">
              提示：只读用户可以查看全部数据，但不能修改拓扑、设置或用户。
            </div>
          </section>
        )}
      </div>

      {creating && (
        <Modal title="新增用户" onClose={() => setCreating(false)}>
          <div className="space-y-3">
            <label className="block">
              <span className="label-xs">用户名</span>
              <input
                className="field mt-1.5 w-full px-3 py-2"
                value={newUser.username}
                onChange={(event) => setNewUser({ ...newUser, username: event.target.value })}
                placeholder="viewer"
              />
            </label>
            <label className="block">
              <span className="label-xs">显示名称</span>
              <input
                className="field mt-1.5 w-full px-3 py-2"
                value={newUser.displayName}
                onChange={(event) => setNewUser({ ...newUser, displayName: event.target.value })}
                placeholder="可选"
              />
            </label>
            <label className="block">
              <span className="label-xs">初始密码（至少 6 位）</span>
              <input
                type="password"
                className="field mt-1.5 w-full px-3 py-2"
                value={newUser.password}
                onChange={(event) => setNewUser({ ...newUser, password: event.target.value })}
              />
            </label>
            <div className="block">
              <span className="label-xs">角色</span>
              <SliderSelect
                value={newUser.role}
                options={[
                  { value: 'viewer', label: '只读' },
                  { value: 'admin', label: '管理员' },
                ]}
                onChange={(role) =>
                  setNewUser({ ...newUser, role: role as 'admin' | 'viewer' })
                }
                className="mt-1.5 w-full"
              />
            </div>
            <button
              type="button"
              onClick={() => void createUser()}
              disabled={pending === 'create'}
              className="btn btn-primary flex h-[32px] w-full items-center justify-center gap-1.5 text-[11px] disabled:opacity-60"
            >
              {pending === 'create' ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Plus size={13} strokeWidth={1.8} />
              )}
              创建用户
            </button>
          </div>
        </Modal>
      )}

      {editing && (
        <Modal title={`编辑用户 · ${editing.username}`} onClose={() => setEditing(null)}>
          <div className="space-y-3">
            <label className="block">
              <span className="label-xs">显示名称</span>
              <input
                className="field mt-1.5 w-full px-3 py-2"
                value={editing.displayName}
                onChange={(event) => setEditing({ ...editing, displayName: event.target.value })}
              />
            </label>
            <div className="block">
              <span className="label-xs">角色</span>
              <SliderSelect
                value={editing.role}
                options={[
                  { value: 'viewer', label: '只读' },
                  { value: 'admin', label: '管理员' },
                ]}
                onChange={(role) =>
                  setEditing({ ...editing, role: role as 'admin' | 'viewer' })
                }
                className="mt-1.5 w-full"
              />
            </div>
            <label className="block">
              <span className="label-xs">重置密码（留空则不修改）</span>
              <input
                type="password"
                className="field mt-1.5 w-full px-3 py-2"
                value={editing.password ?? ''}
                onChange={(event) =>
                  setEditing({ ...editing, password: event.target.value })
                }
              />
            </label>
            <button
              type="button"
              onClick={() => void saveUser()}
              disabled={pending === 'edit'}
              className="btn btn-primary flex h-[32px] w-full items-center justify-center gap-1.5 text-[11px] disabled:opacity-60"
            >
              {pending === 'edit' ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Save size={13} strokeWidth={1.8} />
              )}
              保存用户
            </button>
          </div>
        </Modal>
      )}
    </AppShell>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[var(--overlay)] px-4 backdrop-blur-sm">
      <div className="w-[min(92vw,360px)] rounded-[3px] border border-[var(--line-strong)] bg-[var(--surface-popover)] p-5 shadow-[0_30px_60px_-24px_rgba(0,0,0,0.9)]">
        <div className="mb-4 flex items-center justify-between">
          <span className="font-display text-[13px] font-semibold text-[var(--text)]">
            {title}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--dim)] hover:text-[var(--text)]"
          >
            <X size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
