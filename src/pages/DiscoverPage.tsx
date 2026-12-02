import { useState } from 'react';
import { Boxes, ClipboardPaste, Radar, ServerCog, Terminal } from 'lucide-react';
import AppShell from '@/components/layout/AppShell';
import ScanPanel from '@/components/discover/ScanPanel';
import PvePanel from '@/components/discover/PvePanel';
import DockerPanel from '@/components/discover/DockerPanel';
import SshPanel from '@/components/discover/SshPanel';
import TextImportPanel from '@/components/discover/TextImportPanel';

type TabKey = 'scan' | 'pve' | 'docker' | 'ssh' | 'text';

const TABS: Array<{ key: TabKey; label: string; hint: string; icon: typeof Radar }> = [
  { key: 'scan', label: '网段扫描', hint: 'ICMP + 端口探测', icon: Radar },
  { key: 'pve', label: 'PVE 导入', hint: 'API Token 读取', icon: ServerCog },
  { key: 'docker', label: 'Docker 接入', hint: 'Socket / TCP API', icon: Boxes },
  { key: 'ssh', label: 'SSH 导入', hint: '通用 Linux', icon: Terminal },
  { key: 'text', label: '批量导入', hint: 'docker ps / 反代清单', icon: ClipboardPaste },
];

export default function DiscoverPage() {
  const [tab, setTab] = useState<TabKey>('scan');

  return (
    <AppShell
      title="自动发现"
      subtitle="扫描内网、读取 PVE / Docker / SSH、粘贴容器与反代清单，一键纳入拓扑"
      crumb="HOME LAB / DISCOVERY"
    >
      <div className="h-full overflow-y-auto px-6 py-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="label-xs">DISCOVERY ENGINE</div>
            <h2 className="mt-1 font-display text-[20px] font-semibold">把散落的设备收进同一张网</h2>
            <p className="mt-1 max-w-[560px] text-[11px] leading-relaxed text-[var(--muted)]">
              五种来源互补：扫描用来发现新 IP，PVE 与 Docker 读取虚拟化与容器，SSH
              兼容任意 Linux，批量导入用来补齐容器与反向代理存量清单。
            </p>
          </div>

          <div className="flex overflow-hidden rounded-[3px] border border-[var(--line)]">
            {TABS.map(({ key, label, hint, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex items-center gap-2.5 border-r border-[var(--line)] px-4 py-2.5 text-left transition-colors last:border-none ${
                  tab === key
                    ? 'bg-[rgba(var(--amber-rgb),0.1)] text-[var(--amber)]'
                    : 'bg-[var(--surface-fill)] text-[var(--muted)] hover:bg-[var(--hover-bg)]'
                }`}
              >
                <Icon size={14} strokeWidth={1.7} />
                <span>
                  <span className="block text-[11px] font-medium">{label}</span>
                  <span className="block font-mono text-[8px] tracking-[0.06em] opacity-60">
                    {hint}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 animate-fade-up">
          {tab === 'scan' && <ScanPanel />}
          {tab === 'pve' && <PvePanel />}
          {tab === 'docker' && <DockerPanel />}
          {tab === 'ssh' && <SshPanel />}
          {tab === 'text' && <TextImportPanel />}
        </div>
      </div>
    </AppShell>
  );
}
