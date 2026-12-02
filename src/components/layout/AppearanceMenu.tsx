import { useEffect, useRef, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import {
  ACCENT_PRESETS,
  FONT_PRESETS,
  MODE_PRESETS,
  useAppearanceStore,
} from '@/store/useAppearanceStore';

export default function AppearanceMenu() {
  const accent = useAppearanceStore((state) => state.accent);
  const font = useAppearanceStore((state) => state.font);
  const mode = useAppearanceStore((state) => state.mode);
  const setAccent = useAppearanceStore((state) => state.setAccent);
  const setFont = useAppearanceStore((state) => state.setFont);
  const setMode = useAppearanceStore((state) => state.setMode);
  const reset = useAppearanceStore((state) => state.reset);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        className={`btn h-[30px] px-2 ${open ? 'border-[var(--amber)] text-[var(--amber)]' : 'btn-ghost'}`}
        onClick={() => setOpen((prev) => !prev)}
        title="外观设置：配色与字体"
      >
        <Palette size={14} strokeWidth={1.7} />
      </button>

      {open && (
        <div className="absolute right-0 top-[38px] z-[80] w-[268px] rounded-[3px] border border-[var(--line-strong)] bg-[var(--surface-popover)] p-3 shadow-[0_26px_54px_-24px_rgba(0,0,0,0.95)]">
          <div className="label-xs">明暗模式</div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {MODE_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => setMode(preset.key)}
                className={`flex items-center justify-between rounded-[2px] border px-2 py-1.5 text-[10px] transition-colors ${
                  mode === preset.key
                    ? 'border-[rgba(var(--amber-rgb),0.55)] bg-[rgba(var(--amber-rgb),0.1)] text-[var(--text)]'
                    : 'border-[var(--line)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--text)]'
                }`}
              >
                {preset.label}
                {mode === preset.key && <Check size={9} className="text-[var(--amber)]" />}
              </button>
            ))}
          </div>

          <div className="mt-3 flex items-baseline justify-between">
            <span className="label-xs">配色方案</span>
            <span className="font-mono text-[8px] tracking-[0.08em] text-[var(--dim)]">
              {accent.toUpperCase()} / {font.toUpperCase()}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {ACCENT_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => setAccent(preset.key)}
                className={`flex items-center gap-1.5 rounded-[2px] border px-2 py-1.5 text-[10px] transition-colors ${
                  accent === preset.key
                    ? 'border-[rgba(var(--amber-rgb),0.55)] bg-[rgba(var(--amber-rgb),0.1)] text-[var(--text)]'
                    : 'border-[var(--line)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--text)]'
                }`}
              >
                <span
                  className="h-[10px] w-[10px] shrink-0 rounded-full"
                  style={{ background: preset.accent }}
                />
                {preset.label}
                {accent === preset.key && <Check size={9} className="ml-auto text-[var(--amber)]" />}
              </button>
            ))}
          </div>

          <div className="mt-3 label-xs">字体组合</div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {FONT_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => setFont(preset.key)}
                className={`flex items-center justify-between rounded-[2px] border px-2 py-1.5 text-left transition-colors ${
                  font === preset.key
                    ? 'border-[rgba(var(--amber-rgb),0.55)] bg-[rgba(var(--amber-rgb),0.1)]'
                    : 'border-[var(--line)] hover:border-[var(--line-strong)]'
                }`}
                style={{ fontFamily: preset.body }}
              >
                <span className="text-[10px] text-[var(--text)]">{preset.label}</span>
                {font === preset.key && <Check size={9} className="text-[var(--amber)]" />}
              </button>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-2.5">
            <span className="font-mono text-[8px] text-[var(--dim)]">偏好保存在本地浏览器</span>
            <button
              type="button"
              className="font-mono text-[9px] text-[var(--muted)] hover:text-[var(--amber)]"
              onClick={reset}
            >
              恢复默认
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
