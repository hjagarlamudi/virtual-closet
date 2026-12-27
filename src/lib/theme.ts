export type ThemeId =
  | 'cream'
  | 'cool-neutral'
  | 'soft-sage'
  | 'terracotta'
  | 'oxblood'
  | 'lavender'
  | 'dark-slate'
  | 'midnight-navy'
  | 'forest-night'
  | 'espresso'
  | 'maroon-night'
  | 'obsidian';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  group: 'light' | 'dark';
  swatch: string;
  swatchBg: string;
  themeColor: string;
}

export const THEME_STORAGE_KEY = 'vc_theme';

export const THEMES: ThemeOption[] = [
  {
    id: 'cream',
    name: 'Cream',
    group: 'light',
    swatch: '#1E4E79',
    swatchBg: '#F7F5F0',
    themeColor: '#F7F5F0',
  },
  {
    id: 'cool-neutral',
    name: 'Cool Neutral',
    group: 'light',
    swatch: '#334155',
    swatchBg: '#F4F5F7',
    themeColor: '#F4F5F7',
  },
  {
    id: 'soft-sage',
    name: 'Soft Sage',
    group: 'light',
    swatch: '#2F5D46',
    swatchBg: '#EEF2EE',
    themeColor: '#EEF2EE',
  },
  {
    id: 'terracotta',
    name: 'Terracotta',
    group: 'light',
    swatch: '#9A4329',
    swatchBg: '#F6F0E8',
    themeColor: '#F6F0E8',
  },
  {
    id: 'oxblood',
    name: 'Oxblood',
    group: 'light',
    swatch: '#7F1D2C',
    swatchBg: '#F8F1F2',
    themeColor: '#F8F1F2',
  },
  {
    id: 'lavender',
    name: 'Lavender Mist',
    group: 'light',
    swatch: '#524486',
    swatchBg: '#F3F1F8',
    themeColor: '#F3F1F8',
  },
  {
    id: 'dark-slate',
    name: 'Dark Slate',
    group: 'dark',
    swatch: '#5B9BD5',
    swatchBg: '#0F1419',
    themeColor: '#0F1419',
  },
  {
    id: 'midnight-navy',
    name: 'Midnight Navy',
    group: 'dark',
    swatch: '#38BDF8',
    swatchBg: '#0B1120',
    themeColor: '#0B1120',
  },
  {
    id: 'forest-night',
    name: 'Forest Night',
    group: 'dark',
    swatch: '#7FB594',
    swatchBg: '#101815',
    themeColor: '#101815',
  },
  {
    id: 'espresso',
    name: 'Espresso',
    group: 'dark',
    swatch: '#D6A66E',
    swatchBg: '#181310',
    themeColor: '#181310',
  },
  {
    id: 'maroon-night',
    name: 'Maroon Night',
    group: 'dark',
    swatch: '#D9778A',
    swatchBg: '#160E11',
    themeColor: '#160E11',
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    group: 'dark',
    swatch: '#E4E4E7',
    swatchBg: '#000000',
    themeColor: '#000000',
  },
];

export const LIGHT_THEMES = THEMES.filter((t) => t.group === 'light');
export const DARK_THEMES = THEMES.filter((t) => t.group === 'dark');

const THEME_MAP = new Map<ThemeId, ThemeOption>(THEMES.map((t) => [t.id, t]));

export function isValidThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEME_MAP.has(value as ThemeId);
}

export function getThemeMeta(id: ThemeId): ThemeOption {
  return THEME_MAP.get(id) ?? THEMES[0];
}

export function getStoredTheme(): ThemeId {
  if (typeof window === 'undefined') return 'cream';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidThemeId(saved)) return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'cream';
}

export function applyTheme(id: ThemeId, persist = true): void {
  if (typeof document === 'undefined') return;
  const meta = getThemeMeta(id);
  const root = document.documentElement;

  if (meta.id === 'cream') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', meta.id);
  }

  let themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!themeColorMeta) {
    themeColorMeta = document.createElement('meta');
    themeColorMeta.name = 'theme-color';
    document.head.appendChild(themeColorMeta);
  }
  themeColorMeta.content = meta.themeColor;

  const statusMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="apple-mobile-web-app-status-bar-style"]'
  );
  if (statusMeta) {
    statusMeta.content = meta.group === 'dark' ? 'black-translucent' : 'default';
  }

  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, meta.id);
    } catch {
      // Ignore storage access errors
    }
  }
}
