import { Download, LogOut, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTopologyStore } from '@/store/useTopologyStore';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/lib/api';
import AppearanceMenu from './AppearanceMenu';

interface TopBarProps {
  title: string;
  subtitle: string;
  crumb: string;
}

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export default function TopBar({ title, subtitle, crumb }: TopBarProps) {
  const nodes = useTopologyStore((state) => state.nodes);
  const undo = useTopologyStore((state) => state.undo);
  const history = useTopologyStore((state) => state.history);
  const saving = useTopologyStore((state) => state.saving);
  const user = useAuthStore((state) => state.user);
  const authRequired = useAuthStore((state) => state.authRequired);
  const logout = useAuthStore((state) => state.logout);
  const now = useClock();

  const online = nodes.filter((node) => node.status === 'online').length;
  const proxies = nodes.reduce((acc, node) => acc + (node.proxies?.length ?? 0), 0);
  const time = now.toLocaleTimeString('zh-CN', { hour12: false });

  return (
    <header className="relative z-40 flex h-[64px] shrink-0 items-center justify-between border-b border-[var(--line)] bg-[var(--surface-topbar)] px-6 backdrop-blur">
      <div className="flex min-w-0 items-baseline gap-3">
        <span className="hidden font-mono text-[10px] tracking-[0.22em] text-[var(--dim)] md:inline">
          {crumb}
        </span>
        <span className="hidden h-3 w-[1px] bg-[var(--line-strong)] md:inline-block" />
        <h1 className="truncate font-display text-[19px] font-semibold leading-none text-[var(--text)]">
          {title}
        </h1>
        <p className="hidden truncate text-[11px] text-[var(--muted)] lg:block">{subtitle}</p>
      </div>

      <div className="flex items-center gap-4">
        <div className="hidden items-center gap-4 xl:flex">
          <Metric label="节点" value={nodes.length} />
          <Metric label="在线" value={online} tone="green" />
          <Metric label="反代" value={proxies} tone="amber" />
        </div>
        <span className="hidden h-4 w-[1px] bg-[var(--line)] xl:block" />
        <span className="hidden font-mono text-[11px] tabular-nums text-[var(--muted)] md:block">
          {time}
        </span>
        {authRequired && user && (
          <div className="flex items-center gap-1.5">
            <span className="hidden max-w-[120px] truncate font-mono text-[10px] tracking-[0.08em] text-[var(--muted)] md:block">
              {user.displayName || user.username}
            </span>
            <button
              type="button"
              className="btn btn-ghost h-[30px] px-2"
              onClick={() => void logout()}
              title="退出登录"
            >
              <LogOut size={13} strokeWidth={1.7} />
            </button>
          </div>
        )}
        <AppearanceMenu />
        <button
          type="button"
          className="btn btn-ghost h-[30px] px-2"
          onClick={() => void undo()}
          disabled={!history.length}
          title="撤销上一步"
        >
          <Undo2 size={14} strokeWidth={1.7} />
        </button>
        <a className="btn h-[30px] px-3" href={api.exportUrl} download>
          <Download size={13} strokeWidth={1.7} />
          导出
        </a>
        <span
          className={`hidden h-[6px] w-[6px] rounded-full md:block ${
            saving ? 'bg-[var(--amber)]' : 'bg-[var(--green)]'
          }`}
          title={saving ? '正在保存' : '所有改动已保存'}
        />
      </div>
    </header>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: 'green' | 'amber';
}) {
  const color =
    tone === 'green'
      ? 'text-[var(--green)]'
      : tone === 'amber'
        ? 'text-[var(--amber)]'
        : 'text-[var(--text)]';
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="font-mono text-[9px] tracking-[0.16em] text-[var(--dim)]">{label}</span>
      <span className={`font-display text-[15px] font-semibold tabular-nums ${color}`}>{value}</span>
    </div>
  );
}
