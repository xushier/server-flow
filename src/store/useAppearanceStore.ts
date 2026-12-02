import { create } from 'zustand';

export type AccentKey = 'amber' | 'teal' | 'sky' | 'violet' | 'green' | 'rose';
export type FontKey = 'plex' | 'hei' | 'mono' | 'serif';
export type ThemeMode = 'dark' | 'light';

export const MODE_PRESETS: Array<{ key: ThemeMode; label: string }> = [
  { key: 'dark', label: '暗色' },
  { key: 'light', label: '明亮' },
];

export interface AccentPreset {
  key: AccentKey;
  label: string;
  accent: string;
  hover: string;
  rgb: string;
}

export interface FontPreset {
  key: FontKey;
  label: string;
  body: string;
  display: string;
  mono: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { key: 'amber', label: '琥珀', accent: '#f2a93b', hover: '#ffbc55', rgb: '242, 169, 59' },
  { key: 'teal', label: '青瓷', accent: '#63d3c2', hover: '#8ce6d8', rgb: '99, 211, 194' },
  { key: 'sky', label: '天青', accent: '#6fb7ee', hover: '#94cbff', rgb: '111, 183, 238' },
  { key: 'violet', label: '紫棠', accent: '#a58bf2', hover: '#c0adff', rgb: '165, 139, 242' },
  { key: 'green', label: '松绿', accent: '#7ad78d', hover: '#9ce9ab', rgb: '122, 215, 141' },
  { key: 'rose', label: '绯玫', accent: '#f07f9b', hover: '#ff9fb6', rgb: '240, 127, 155' },
];

const CN_SANS = "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei'";
const SANS_STACK = `${CN_SANS}, sans-serif`;
const MONO_STACK = `'JetBrains Mono', ${CN_SANS}, ui-monospace, SFMono-Regular, Menlo, monospace`;

export const FONT_PRESETS: FontPreset[] = [
  {
    key: 'plex',
    label: '工程默认',
    body: `'IBM Plex Sans', ${SANS_STACK}`,
    display: `'Chakra Petch', ${SANS_STACK}`,
    mono: MONO_STACK,
  },
  {
    key: 'hei',
    label: '简体黑体',
    body: SANS_STACK,
    display: SANS_STACK,
    mono: MONO_STACK,
  },
  {
    key: 'mono',
    label: '全等宽',
    body: `'JetBrains Mono', ${SANS_STACK}`,
    display: `'JetBrains Mono', ${SANS_STACK}`,
    mono: MONO_STACK,
  },
  {
    key: 'serif',
    label: '宋体衬线',
    body: "'Noto Serif SC', 'Songti SC', 'SimSun', 'STSong', Georgia, serif",
    display: "'Chakra Petch', 'Noto Serif SC', 'Songti SC', 'STSong', serif",
    mono: MONO_STACK,
  },
];

export const ACCENT_MAP = Object.fromEntries(
  ACCENT_PRESETS.map((preset) => [preset.key, preset]),
) as Record<AccentKey, AccentPreset>;

export const FONT_MAP = Object.fromEntries(
  FONT_PRESETS.map((preset) => [preset.key, preset]),
) as Record<FontKey, FontPreset>;

const STORAGE_KEY = 'sf:appearance';
const STORAGE_VERSION = 2;

interface StoredAppearance {
  accent: AccentKey;
  font: FontKey;
  mode: ThemeMode;
  version: number;
}

const DEFAULT_APPEARANCE: StoredAppearance = {
  accent: 'amber',
  font: 'plex',
  mode: 'light',
  version: STORAGE_VERSION,
};

function readStored(): StoredAppearance {
  if (typeof window === 'undefined') return { ...DEFAULT_APPEARANCE };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE };
    const parsed = JSON.parse(raw) as Partial<StoredAppearance>;
    const version = typeof parsed.version === 'number' ? parsed.version : 1;
    return {
      accent: parsed.accent && ACCENT_MAP[parsed.accent] ? parsed.accent : 'amber',
      font: parsed.font && FONT_MAP[parsed.font] ? parsed.font : 'plex',
      // v1 的暗色是旧默认值，升级后统一切到明亮琥珀；之后以用户选择为准
      mode:
        version >= STORAGE_VERSION
          ? parsed.mode === 'dark'
            ? 'dark'
            : 'light'
          : 'light',
      version: STORAGE_VERSION,
    };
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

function shadeRgb(rgb: string, factor: number): string {
  return rgb
    .split(',')
    .map((value) =>
      Math.max(0, Math.min(255, Math.round(Number.parseInt(value.trim(), 10) * factor))),
    )
    .join(', ');
}

/** 把配色、字体与明暗模式写入根元素，CSS 变量会同步到全部组件 */
export function applyAppearance(accent: AccentKey, font: FontKey, mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const accentPreset = ACCENT_MAP[accent];
  const fontPreset = FONT_MAP[font];
  // 明亮模式下压暗强调色，保证在白底上的可读性
  const rgb = mode === 'light' ? shadeRgb(accentPreset.rgb, 0.66) : accentPreset.rgb;
  const accentColor = mode === 'light' ? `rgb(${rgb})` : accentPreset.accent;
  const hoverColor =
    mode === 'light' ? `rgb(${shadeRgb(accentPreset.rgb, 0.48)})` : accentPreset.hover;
  root.style.setProperty('--amber', accentColor);
  root.style.setProperty('--amber-hover', hoverColor);
  root.style.setProperty('--amber-rgb', rgb);
  root.style.setProperty('--amber-soft', `rgba(${rgb}, 0.14)`);
  root.style.setProperty('--font-body', fontPreset.body);
  root.style.setProperty('--font-display', fontPreset.display);
  root.style.setProperty('--font-mono', fontPreset.mono);
  root.dataset.accent = accent;
  root.dataset.font = font;
  root.dataset.mode = mode;
}

interface AppearanceState {
  accent: AccentKey;
  font: FontKey;
  mode: ThemeMode;
  accentHex: string;
  setAccent: (accent: AccentKey) => void;
  setFont: (font: FontKey) => void;
  setMode: (mode: ThemeMode) => void;
  reset: () => void;
}

const initial = readStored();
applyAppearance(initial.accent, initial.font, initial.mode);

function persist(accent: AccentKey, font: FontKey, mode: ThemeMode) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ accent, font, mode, version: STORAGE_VERSION }),
    );
  } catch {
    // 隐私模式下忽略写入失败
  }
}

export const useAppearanceStore = create<AppearanceState>((set) => ({
  accent: initial.accent,
  font: initial.font,
  mode: initial.mode,
  accentHex: ACCENT_MAP[initial.accent].accent,
  setAccent: (accent) => {
    const { font, mode } = useAppearanceStore.getState();
    applyAppearance(accent, font, mode);
    persist(accent, font, mode);
    set({ accent, accentHex: ACCENT_MAP[accent].accent });
  },
  setFont: (font) => {
    const { accent, mode } = useAppearanceStore.getState();
    applyAppearance(accent, font, mode);
    persist(accent, font, mode);
    set({ font });
  },
  setMode: (mode) => {
    const { accent, font } = useAppearanceStore.getState();
    applyAppearance(accent, font, mode);
    persist(accent, font, mode);
    set({ mode });
  },
  reset: () => {
    applyAppearance('amber', 'plex', 'light');
    persist('amber', 'plex', 'light');
    set({ accent: 'amber', font: 'plex', mode: 'light', accentHex: ACCENT_MAP.amber.accent });
  },
}));
