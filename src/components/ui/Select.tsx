import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

type SelectSize = 'xs' | 'sm' | 'md';

interface SelectProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  size?: SelectSize;
}

const SIZE_CLASS: Record<SelectSize, string> = {
  xs: 'h-[26px] px-[3px] text-[10px]',
  sm: 'h-[30px] px-1.5 text-[11px]',
  md: 'h-[34px] px-2 text-[11px]',
};

/** 分段滑块选择器：少量选项时以滑动高亮块呈现 */
export function SliderSelect<T extends string>({
  value,
  options,
  onChange,
  className,
  disabled,
  title,
  ariaLabel,
  size = 'md',
}: SelectProps<T>) {
  const current = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const count = Math.max(1, options.length);

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      title={title}
      className={`relative inline-flex items-stretch overflow-hidden rounded-[2px] border border-[var(--line)] bg-[var(--surface-input)] p-[2px] ${
        disabled ? 'pointer-events-none opacity-40' : ''
      } ${className ?? ''}`}
    >
      <span
        aria-hidden
        className="absolute bottom-[2px] top-[2px] rounded-[2px] border border-[rgba(var(--amber-rgb),0.45)] bg-[rgba(var(--amber-rgb),0.16)] transition-transform duration-200 ease-out"
        style={{
          width: `calc((100% - 4px) / ${count})`,
          left: 2,
          transform: `translateX(${current * 100}%)`,
        }}
      />
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            title={option.hint ?? option.label}
            onClick={() => onChange(option.value)}
            className={`relative z-10 min-w-0 flex-1 whitespace-nowrap text-center font-mono tracking-[0.02em] transition-colors ${SIZE_CLASS[size]} ${
              active
                ? 'text-[var(--amber)]'
                : 'text-[var(--dim)] hover:text-[var(--muted)]'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

interface MenuPlacement {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/** 自定义下拉：选项较多时使用，保持与滑块选择器一致的视觉语言 */
export function MenuSelect<T extends string>({
  value,
  options,
  onChange,
  className,
  disabled,
  title,
  ariaLabel,
  size = 'md',
}: SelectProps<T>) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  const selected = options.find((option) => option.value === value);

  const openMenu = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = Math.max(rect.width, 180);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    if (below >= 160 || below >= above) {
      setPlacement({ left, width, top: rect.bottom + 4, maxHeight: Math.min(280, below) });
    } else {
      setPlacement({
        left,
        width,
        bottom: window.innerHeight - rect.top + 4,
        maxHeight: Math.min(280, above),
      });
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const handleScroll = () => setOpen(false);
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [open]);

  return (
    <div className={`relative min-w-0 ${className ?? ''}`}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        disabled={disabled}
        title={title}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className={`field flex items-center justify-between gap-1.5 text-left disabled:cursor-not-allowed disabled:opacity-40 ${SIZE_CLASS[size]}`}
      >
        <span className={`truncate ${selected ? '' : 'text-[var(--dim)]'}`}>
          {selected?.label ?? '请选择'}
        </span>
        <ChevronDown
          size={12}
          className={`shrink-0 text-[var(--dim)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {open &&
        placement &&
        createPortal(
          <div
            ref={panelRef}
            role="listbox"
            style={{
              position: 'fixed',
              left: placement.left,
              top: placement.top,
              bottom: placement.bottom,
              width: placement.width,
              maxHeight: placement.maxHeight,
            }}
            className="z-[120] animate-[modal-in_120ms_ease] overflow-y-auto rounded-[3px] border border-[var(--line-strong)] bg-[var(--surface-popover)] p-1 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.55)] backdrop-blur"
          >
            {options.map((option) => {
              const active = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-[2px] px-2 py-1.5 text-left text-[11px] transition-colors ${
                    active
                      ? 'bg-[rgba(var(--amber-rgb),0.14)] text-[var(--amber)]'
                      : 'text-[var(--muted)] hover:bg-[var(--surface-fill-strong)] hover:text-[var(--text)]'
                  }`}
                >
                  <span className="truncate">{option.label}</span>
                  {active && <Check size={11} className="shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
