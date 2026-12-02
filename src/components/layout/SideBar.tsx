import { NavLink } from 'react-router-dom';
import { ListTree, Network, Radar, Server, Settings } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { APP_VERSION } from '@/lib/version';

const items = [
  { to: '/', label: '拓扑', icon: Network, hint: 'TOPOLOGY' },
  { to: '/racks', label: '机柜', icon: Server, hint: 'RACKS' },
  { to: '/services', label: '服务', icon: ListTree, hint: 'SERVICES' },
  { to: '/discover', label: '发现', icon: Radar, hint: 'DISCOVERY' },
  { to: '/settings', label: '设置', icon: Settings, hint: 'SETTINGS' },
];

export default function SideBar() {
  const user = useAuthStore((state) => state.user);
  const authRequired = useAuthStore((state) => state.authRequired);
  const canSettings = !authRequired || !user || user.role === 'admin';
  const visibleItems = canSettings
    ? items
    : items.filter((item) => item.to !== '/settings');

  return (
    <aside className="flex h-full w-[76px] shrink-0 flex-col items-center border-r border-[var(--line)] bg-[var(--surface-sidebar)]">
      <div className="flex h-[64px] w-full items-center justify-center border-b border-[var(--line)]">
        <div className="relative flex h-9 w-9 items-center justify-center rounded-[3px] border border-[rgba(var(--amber-rgb),0.55)] bg-[rgba(var(--amber-rgb),0.08)]">
          <span className="font-display text-[15px] font-bold tracking-tight text-[var(--amber)]">
            SF
          </span>
          <span className="absolute -right-[3px] -top-[3px] h-[6px] w-[6px] rounded-full bg-[var(--green)]" />
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-2 py-5">
        {visibleItems.map(({ to, label, icon: Icon, hint }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              [
                'group relative flex h-[62px] w-[60px] flex-col items-center justify-center gap-1 rounded-[3px] transition-colors',
                isActive
                  ? 'text-[var(--amber)]'
                  : 'text-[var(--dim)] hover:bg-[var(--hover-bg)] hover:text-[var(--muted)]',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute left-0 top-1/2 h-6 w-[2px] -translate-y-1/2 bg-[var(--amber)]" />
                )}
                <Icon size={18} strokeWidth={1.6} />
                <span className="text-[10px] tracking-wide">{label}</span>
                <span className="pointer-events-none absolute left-[68px] z-30 hidden whitespace-nowrap rounded-[2px] border border-[var(--line)] bg-[var(--panel-2)] px-2 py-1 font-mono text-[9px] tracking-[0.2em] text-[var(--muted)] group-hover:block">
                  {hint}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="flex w-full flex-col items-center gap-2 border-t border-[var(--line)] py-4">
        <span className="font-mono text-[9px] tracking-[0.2em] text-[var(--dim)]">
          V{APP_VERSION}
        </span>
        <span className="h-[1px] w-6 bg-[var(--line)]" />
        <span className="font-mono text-[9px] text-[var(--dim)]">LOCAL</span>
      </div>
    </aside>
  );
}
