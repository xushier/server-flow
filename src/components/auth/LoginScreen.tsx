import { useState } from 'react';
import { Loader2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';

export default function LoginScreen() {
  const login = useAuthStore((state) => state.login);
  const siteName = useAuthStore((state) => state.siteName);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError('请输入用户名和密码');
      return;
    }
    setPending(true);
    setError('');
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-[var(--ink)] px-6">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -right-[18%] -top-[22%] h-[60vw] w-[60vw] rounded-full bg-[radial-gradient(circle,var(--glow-teal),transparent_62%)]" />
        <div className="absolute -bottom-[26%] -left-[14%] h-[52vw] w-[52vw] rounded-full bg-[radial-gradient(circle,var(--glow-amber),transparent_64%)]" />
        <div className="absolute inset-0 opacity-[0.16] [background-image:linear-gradient(var(--grid-color)_1px,transparent_1px),linear-gradient(90deg,var(--grid-color)_1px,transparent_1px)] [background-size:64px_64px]" />
      </div>

      <form
        onSubmit={submit}
        className="panel relative z-10 w-[min(92vw,380px)] animate-fade-up px-7 py-8 shadow-[0_30px_70px_-30px_rgba(0,0,0,0.9)]"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-[3px] border border-[rgba(var(--amber-rgb),0.55)] bg-[rgba(var(--amber-rgb),0.08)]">
            <span className="font-display text-[15px] font-bold text-[var(--amber)]">SF</span>
          </div>
          <div>
            <div className="font-display text-[17px] font-semibold text-[var(--text)]">
              {siteName}
            </div>
            <div className="font-mono text-[9px] tracking-[0.2em] text-[var(--dim)]">
              SIGN IN REQUIRED
            </div>
          </div>
        </div>

        <div className="mt-7 space-y-3">
          <label className="block">
            <span className="label-xs">用户名</span>
            <input
              className="field mt-1.5 w-full px-3 py-2"
              value={username}
              autoFocus
              autoComplete="username"
              onChange={(event) => setUsername(event.target.value)}
              placeholder="admin"
            />
          </label>
          <label className="block">
            <span className="label-xs">密码</span>
            <input
              type="password"
              className="field mt-1.5 w-full px-3 py-2"
              value={password}
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
            />
          </label>
        </div>

        {error && (
          <div className="mt-4 rounded-[2px] border border-[rgba(228,106,82,0.4)] bg-[var(--danger-surface)] px-3 py-2 text-[11px] text-[var(--text)]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={pending}
          className="btn btn-primary mt-5 flex h-[36px] w-full items-center justify-center gap-2 text-[12px] disabled:opacity-60"
        >
          {pending ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <LockKeyhole size={14} strokeWidth={1.8} />
          )}
          {pending ? '正在登录' : '登录'}
        </button>

        <div className="mt-5 flex items-center gap-1.5 text-[10px] text-[var(--dim)]">
          <ShieldCheck size={12} className="text-[var(--green)]" />
          会话通过 HttpOnly Cookie 保存，默认 7 天有效
        </div>
      </form>
    </div>
  );
}
