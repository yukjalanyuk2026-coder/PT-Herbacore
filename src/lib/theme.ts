export type ThemeMode = 'light' | 'dark' | 'device';

export type ThemePaletteId =
  | 'herbacore'
  | 'royal-blue'
  | 'graphite'
  | 'ocean-navy'
  | 'steel-blue'
  | 'slate-teal'
  | 'forest'
  | 'sage'
  | 'olive'
  | 'amber'
  | 'mocha'
  | 'rose-burgundy'
  | 'dusty-mauve'
  | 'plum'
  | 'indigo'
  | 'custom';

export interface ThemePaletteDef {
  id: Exclude<ThemePaletteId, 'custom'>;
  name: string;
  /** Top half of Chrome-style split swatch */
  swatchTop: string;
  /** Bottom-left quadrant of swatch */
  swatchLeft: string;
  /** Bottom-right quadrant of swatch */
  swatchRight: string;
}

export interface ThemePreferences {
  mode: ThemeMode;
  palette: ThemePaletteId;
  customHex: string;
}

export const THEME_STORAGE_KEY = 'herbacore_theme_v1';

export const DEFAULT_THEME: ThemePreferences = {
  mode: 'light',
  palette: 'herbacore',
  customHex: '#0F766E',
};

/**
 * 15 curated 3-tone palettes mirroring the Chrome Customize Appearance picker,
 * led by Herbacore Teal (default brand palette) and including Rose Burgundy.
 */
export const THEME_PALETTES: ThemePaletteDef[] = [
  {
    id: 'royal-blue',
    name: 'Biru Royal',
    swatchTop: '#0B47A1',
    swatchLeft: '#A8C7FA',
    swatchRight: '#717B8A',
  },
  {
    id: 'graphite',
    name: 'Hitam Grafit',
    swatchTop: '#4A4D4E',
    swatchLeft: '#B3C5E5',
    swatchRight: '#767879',
  },
  {
    id: 'ocean-navy',
    name: 'Biru Laut',
    swatchTop: '#1E467A',
    swatchLeft: '#A7C8F5',
    swatchRight: '#737D8B',
  },
  {
    id: 'steel-blue',
    name: 'Abu Baja',
    swatchTop: '#3C4E66',
    swatchLeft: '#B6C9E4',
    swatchRight: '#777E88',
  },
  {
    id: 'slate-teal',
    name: 'Toska Redup',
    swatchTop: '#364F51',
    swatchLeft: '#B0CFCB',
    swatchRight: '#738282',
  },
  {
    id: 'herbacore',
    name: 'Herbacore Teal',
    swatchTop: '#0F766E',
    swatchLeft: '#6EE7D7',
    swatchRight: '#698581',
  },
  {
    id: 'forest',
    name: 'Hijau Hutan',
    swatchTop: '#1F5F1A',
    swatchLeft: '#A4DE8F',
    swatchRight: '#748470',
  },
  {
    id: 'sage',
    name: 'Hijau Sage',
    swatchTop: '#3A533C',
    swatchLeft: '#BACFBC',
    swatchRight: '#798279',
  },
  {
    id: 'olive',
    name: 'Zaitun Emas',
    swatchTop: '#5B5907',
    swatchLeft: '#DCD46C',
    swatchRight: '#8A8662',
  },
  {
    id: 'amber',
    name: 'Kuning Kunyit',
    swatchTop: '#7D3E02',
    swatchLeft: '#F3B483',
    swatchRight: '#8F7A6A',
  },
  {
    id: 'mocha',
    name: 'Coklat Moka',
    swatchTop: '#5C4A3A',
    swatchLeft: '#D4BEAC',
    swatchRight: '#8A7F76',
  },
  {
    id: 'rose-burgundy',
    name: 'Rose Burgundy',
    swatchTop: '#722E46',
    swatchLeft: '#F9B3C4',
    swatchRight: '#8F727C',
  },
  {
    id: 'dusty-mauve',
    name: 'Mauve Lembut',
    swatchTop: '#584448',
    swatchLeft: '#DEC2C7',
    swatchRight: '#85797C',
  },
  {
    id: 'plum',
    name: 'Ungu Plum',
    swatchTop: '#6A2E6C',
    swatchLeft: '#F2B1F2',
    swatchRight: '#8E738F',
  },
  {
    id: 'indigo',
    name: 'Indigo Malam',
    swatchTop: '#4A3A7A',
    swatchLeft: '#C8B8FF',
    swatchRight: '#7E7692',
  },
];

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hsl(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s));
  const ll = Math.max(0, Math.min(100, l));
  return `hsl(${hh} ${ss}% ${ll}%)`;
}

export function loadThemePreferences(): ThemePreferences {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_THEME;
    const parsed = JSON.parse(raw) as Partial<ThemePreferences>;
    const mode: ThemeMode =
      parsed.mode === 'light' || parsed.mode === 'dark' || parsed.mode === 'device'
        ? parsed.mode
        : 'light';
    const validIds = new Set<ThemePaletteId>([
      ...THEME_PALETTES.map((p) => p.id),
      'custom',
    ]);
    const palette: ThemePaletteId =
      parsed.palette && validIds.has(parsed.palette) ? parsed.palette : 'herbacore';
    const customHex =
      typeof parsed.customHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.customHex)
        ? parsed.customHex
        : '#0F766E';
    return { mode, palette, customHex };
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveThemePreferences(prefs: ThemePreferences): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyThemeToDocument(prefs: ThemePreferences): boolean {
  const isDark = resolveIsDark(prefs.mode);
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.dataset.themePalette = prefs.palette;

  const isDefaultHerbacore = prefs.palette === 'herbacore';

  // Use exact iconic Herbacore hex tokens when Herbacore Teal is active
  if (isDefaultHerbacore && !isDark) {
    const vars: Record<string, string> = {
      '--theme-canvas': '#F5F7F6',
      '--theme-surface': '#FFFFFF',
      '--theme-surface-soft': '#FAFCFB',
      '--theme-surface-muted': '#EFF3F1',
      '--theme-border': '#E2E8E5',
      '--theme-divider': '#EFF3F1',
      '--theme-ink': '#14261E',
      '--theme-ink-soft': '#52655C',
      '--theme-ink-muted': '#64756D',
      '--theme-accent': '#0F766E',
      '--theme-accent-fill': '#0F766E',
      '--theme-accent-on': '#FFFFFF',
      '--theme-accent-soft': '#E6F4F1',
      '--theme-accent-border': '#B7E4DB',
      '--theme-hero': '#14261E',
      '--theme-hero-soft': '#1F3B2E',
      '--theme-hero-text': '#FFFFFF',
      '--theme-glare': 'rgba(20, 184, 166, 0.16)',
      '--theme-shadow-tint': 'rgba(20, 38, 30, 0.14)',
      '--theme-shadow-accent': 'rgba(15, 118, 110, 0.24)',
    };
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    return isDark;
  }

  // Derive cohesive light or true-black/obsidian dark tokens from the chosen swatch
  const seedHex =
    prefs.palette === 'custom'
      ? prefs.customHex
      : THEME_PALETTES.find((p) => p.id === prefs.palette)?.swatchTop || '#0F766E';
  const { h, s } = hexToHsl(seedHex);
  const isNeutral = s < 14;
  const satSoft = isNeutral ? Math.min(s, 6) : Math.min(22, Math.max(8, Math.round(s * 0.26)));
  const satAccent = isNeutral ? Math.min(s, 10) : Math.max(42, Math.min(82, s));

  if (isDark) {
    // True deep obsidian/charcoal tinted subtly with the selected theme (background hitam elegan!)
    const vars: Record<string, string> = {
      '--theme-canvas': prefs.palette === 'graphite' ? '#0C0D0E' : hsl(h, Math.min(satSoft, 18), 7),
      '--theme-surface': prefs.palette === 'graphite' ? '#151719' : hsl(h, Math.min(satSoft, 16), 11),
      '--theme-surface-soft': prefs.palette === 'graphite' ? '#1B1E21' : hsl(h, Math.min(satSoft, 16), 14),
      '--theme-surface-muted': prefs.palette === 'graphite' ? '#22262A' : hsl(h, Math.min(satSoft, 18), 18),
      '--theme-border': 'rgba(255, 255, 255, 0.11)',
      '--theme-divider': 'rgba(255, 255, 255, 0.08)',
      '--theme-ink': '#F4F6F5',
      '--theme-ink-soft': '#CBD5D0',
      '--theme-ink-muted': '#94A39D',
      '--theme-accent': isNeutral ? '#E2E8F0' : hsl(h, Math.min(90, satAccent + 10), 76),
      '--theme-accent-fill': isNeutral ? '#E2E8F0' : hsl(h, Math.min(72, satAccent), 40),
      '--theme-accent-on': isNeutral ? '#0F172A' : '#FFFFFF',
      '--theme-accent-soft': isNeutral ? 'rgba(226, 232, 240, 0.12)' : `hsl(${h} ${Math.min(60, satAccent)}% 62% / 0.16)`,
      '--theme-accent-border': isNeutral ? 'rgba(226, 232, 240, 0.25)' : `hsl(${h} ${Math.min(65, satAccent)}% 68% / 0.34)`,
      '--theme-hero': prefs.palette === 'graphite' ? '#0A0B0C' : hsl(h, Math.min(34, s * 0.65), 14),
      '--theme-hero-soft': prefs.palette === 'graphite' ? '#1C1F22' : hsl(h, Math.min(32, s * 0.6), 21),
      '--theme-hero-text': '#FFFFFF',
      '--theme-glare': `hsl(${h} ${Math.min(75, satAccent)}% 74% / 0.14)`,
      '--theme-shadow-tint': 'rgba(0, 0, 0, 0.45)',
      '--theme-shadow-accent': `hsl(${h} ${Math.min(70, satAccent)}% 55% / 0.28)`,
    };
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
  } else {
    // Crisp light mode tinted subtly with the selected palette
    const vars: Record<string, string> = {
      '--theme-canvas': isNeutral ? '#F4F5F6' : hsl(h, Math.min(18, Math.max(8, satSoft)), 96),
      '--theme-surface': '#FFFFFF',
      '--theme-surface-soft': isNeutral ? '#F9FAFB' : hsl(h, Math.min(18, Math.max(6, satSoft)), 98),
      '--theme-surface-muted': isNeutral ? '#ECEEF0' : hsl(h, Math.min(18, satSoft), 93),
      '--theme-border': isNeutral ? '#E0E3E6' : hsl(h, Math.min(16, satSoft), 88),
      '--theme-divider': isNeutral ? '#EBEEF0' : hsl(h, Math.min(16, satSoft), 93),
      '--theme-ink': isNeutral ? '#181A1B' : hsl(h, Math.min(36, Math.max(14, s * 0.6)), 13),
      '--theme-ink-soft': isNeutral ? '#4B5256' : hsl(h, Math.min(20, satSoft), 34),
      '--theme-ink-muted': isNeutral ? '#636A6F' : hsl(h, Math.min(14, satSoft), 44),
      '--theme-accent': isNeutral ? '#27272A' : hsl(h, satAccent, 30),
      '--theme-accent-fill': isNeutral ? '#27272A' : hsl(h, satAccent, 32),
      '--theme-accent-on': '#FFFFFF',
      '--theme-accent-soft': isNeutral ? '#ECEEF0' : hsl(h, Math.min(60, satAccent), 94),
      '--theme-accent-border': isNeutral ? '#D4D7DC' : hsl(h, Math.min(48, satAccent), 80),
      '--theme-hero': isNeutral ? '#1D2022' : hsl(h, Math.min(42, s * 0.72), 14),
      '--theme-hero-soft': isNeutral ? '#2E3236' : hsl(h, Math.min(38, s * 0.65), 22),
      '--theme-hero-text': '#FFFFFF',
      '--theme-glare': `hsl(${h} ${Math.min(72, satAccent)}% 48% / 0.14)`,
      '--theme-shadow-tint': 'rgba(20, 24, 28, 0.14)',
      '--theme-shadow-accent': `hsl(${h} ${Math.min(68, satAccent)}% 34% / 0.22)`,
    };
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
  }

  return isDark;
}

export function getActivePaletteLabel(prefs: ThemePreferences): string {
  if (prefs.palette === 'custom') return `Kustom (${prefs.customHex.toUpperCase()})`;
  return THEME_PALETTES.find((p) => p.id === prefs.palette)?.name || 'Herbacore Teal';
}
