import type { ReactNode } from 'react';
import SideBar from './SideBar';
import TopBar from './TopBar';
import { useTopologyStore } from '@/store/useTopologyStore';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

interface AppShellProps {
  title: string;
  subtitle: string;
  crumb: string;
  children: ReactNode;
}

export default function AppShell({ title, subtitle, crumb, children }: AppShellProps) {
  const error = useTopologyStore((state) => state.error);
  const toast = useTopologyStore((state) => state.toast);
  const clearError = useTopologyStore((state) => state.clearError);

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[var(--ink)]">
      {/* 氛围层：径向辉光 + 细网格 */}
      <div className="pointer-events-none absolute inset-0 z-0">
        <div className="absolute -right-[18%] -top-[22%] h-[60vw] w-[60vw] rounded-full bg-[radial-gradient(circle,var(--glow-teal),transparent_62%)]" />
        <div className="absolute -bottom-[26%] -left-[14%] h-[52vw] w-[52vw] rounded-full bg-[radial-gradient(circle,var(--glow-amber),transparent_64%)]" />
        <div className="absolute inset-0 opacity-[0.16] [background-image:linear-gradient(var(--grid-color)_1px,transparent_1px),linear-gradient(90deg,var(--grid-color)_1px,transparent_1px)] [background-size:64px_64px]" />
      </div>

      <div className="relative z-10 flex h-full w-full">
        <SideBar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar title={title} subtitle={subtitle} crumb={crumb} />
          <main className="relative isolate min-h-0 flex-1 overflow-hidden">{children}</main>
        </div>
      </div>

      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 animate-fade-up">
          <div className="flex items-center gap-2 rounded-[3px] border border-[rgba(122,215,141,0.35)] bg-[var(--surface-popover)] px-4 py-2 text-[12px] text-[var(--text)] shadow-[0_18px_40px_-20px_rgba(0,0,0,0.9)]">
            <CheckCircle2 size={14} className="text-[var(--green)]" />
            {toast}
          </div>
        </div>
      )}

      {error && (
        <div className="fixed bottom-6 left-1/2 z-[60] w-[min(92vw,460px)] -translate-x-1/2 animate-fade-up">
          <div className="flex items-start gap-3 rounded-[3px] border border-[rgba(228,106,82,0.4)] bg-[var(--danger-surface)] px-4 py-3">
            <AlertTriangle size={16} className="mt-[2px] shrink-0 text-[var(--red)]" />
            <div className="flex-1 text-[12px] leading-relaxed text-[var(--text)]">{error}</div>
            <button type="button" className="text-[11px] text-[var(--muted)] hover:text-[var(--text)]" onClick={clearError}>
              关闭
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
