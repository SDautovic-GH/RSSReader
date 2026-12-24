import type {
  BootConfig,
  ExcerptLines,
  PodcastSortMode,
  TextScale,
  ThemeMode,
  ThumbSize,
} from '../types';

const BOOT_KEY = 'today_v2_boot';
const PREFS_VERSION = 3;
const DESKTOP_MQ = '(min-width: 901px), (hover: hover) and (pointer: fine)';

const TEXT_SCALE_VALUES: Record<TextScale, number> = {
  compact: 0.92,
  default: 1,
  comfortable: 1.08,
  large: 1.16,
};

const THUMB_SIZE_PX: Record<ThumbSize, string> = {
  small: '68px',
  medium: '88px',
  large: '116px',
};

export const FONT_FAMILY_MAP: Record<string, string> = {
  system:
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  serif: 'Georgia, "Iowan Old Style", "Palatino Linotype", serif',
  charter: '"Charter", "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif',
  rounded: 'ui-rounded, "SF Pro Rounded", -apple-system, BlinkMacSystemFont, sans-serif',
};

function normalizeTextScale(val: unknown): TextScale {
  return val === 'compact' || val === 'comfortable' || val === 'large' ? val : 'default';
}

function normalizeThumbSize(val: unknown): ThumbSize {
  return val === 'small' || val === 'medium' || val === 'large' ? val : 'large';
}

function normalizeExcerptLines(val: unknown): ExcerptLines {
  const n = Number(val);
  if (!Number.isFinite(n)) return 4;
  return Math.max(0, Math.min(10, Math.round(n)));
}

function normalizeSocialExcerptLines(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 10;
  return Math.max(0, Math.min(15, Math.round(n)));
}

function normalizePodcastSort(val: unknown): PodcastSortMode {
  return val === 'oldest' || val === 'by-show' ? val : 'newest';
}

function normalizeAppZoom(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 110;
  return Math.max(100, Math.min(150, Math.round(n / 5) * 5));
}

function normalizeFontFamily(val: unknown): string {
  return typeof val === 'string' && val in FONT_FAMILY_MAP ? val : 'system';
}

function normalizeSortOrder(val: unknown): 'desc' | 'asc' {
  return val === 'desc' ? 'desc' : 'asc';
}

export function defaultBootConfig(): BootConfig {
  return {
    prefsVersion: PREFS_VERSION,
    theme: 'system',
    sidebarCollapsed: false,
    followingCollapsed: true,
    titleScale: 'default',
    textScale: 'default',
    appZoom: 110,
    fontFamily: 'system',
    showSourceIcons: true,
    showImages: true,
    thumbSize: 'large',
    excerptLines: 4,
    socialExcerptLines: 10,
    mergeTitlePreview: false,
    sortOrder: 'asc',
    dedupTitles: true,
    podcastSort: 'newest',
  };
}

export function readBootConfig(): BootConfig {
  try {
    const raw = localStorage.getItem(BOOT_KEY);
    if (!raw) return defaultBootConfig();
    const parsed = JSON.parse(raw) as Partial<BootConfig>;
    const theme: ThemeMode =
      parsed.theme === 'dark' || parsed.theme === 'light' || parsed.theme === 'system'
        ? parsed.theme
        : 'system';
    const prevVer = Number(parsed.prefsVersion) || 0;
    const needsV2 = prevVer < 2;
    const needsV3 = prevVer < 3;
    const legacyImageMode = (parsed as { imageMode?: string }).imageMode;
    const config: BootConfig = {
      prefsVersion: PREFS_VERSION,
      theme,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      followingCollapsed: parsed.followingCollapsed !== false,
      titleScale: needsV2 ? 'default' : normalizeTextScale(parsed.titleScale),
      textScale: needsV2 ? 'default' : normalizeTextScale(parsed.textScale),
      appZoom: needsV2 ? 110 : normalizeAppZoom(parsed.appZoom),
      fontFamily: normalizeFontFamily(parsed.fontFamily),
      showSourceIcons: parsed.showSourceIcons !== false,
      showImages: legacyImageMode === 'off' ? false : parsed.showImages !== false,
      thumbSize: normalizeThumbSize(parsed.thumbSize),
      excerptLines: needsV2 ? 4 : normalizeExcerptLines(parsed.excerptLines),
      socialExcerptLines: needsV2
        ? 10
        : normalizeSocialExcerptLines(parsed.socialExcerptLines),
      mergeTitlePreview: Boolean(parsed.mergeTitlePreview),
      sortOrder: needsV3 ? 'asc' : normalizeSortOrder(parsed.sortOrder),
      dedupTitles: parsed.dedupTitles !== false,
      podcastSort: normalizePodcastSort(parsed.podcastSort),
    };
    if (prevVer !== PREFS_VERSION) {
      writeBootConfig(config);
    }
    return config;
  } catch {
    return defaultBootConfig();
  }
}

export function writeBootConfig(config: BootConfig): void {
  try {
    localStorage.setItem(BOOT_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function isDesktopDevice(): boolean {
  return window.matchMedia(DESKTOP_MQ).matches;
}

export function applyTitleScale(scale: TextScale): void {
  const num = TEXT_SCALE_VALUES[scale] ?? 1;
  document.documentElement.style.setProperty('--title-scale', String(num));
}

export function applyTextScale(scale: TextScale): void {
  const num = TEXT_SCALE_VALUES[scale] ?? 1;
  document.documentElement.style.setProperty('--text-scale', String(num));
  document.documentElement.style.setProperty('--app-scale', String(num));
}

export function applyThumbSize(size: ThumbSize): void {
  const px = THUMB_SIZE_PX[normalizeThumbSize(size)] ?? THUMB_SIZE_PX.large;
  document.documentElement.style.setProperty('--thumb-size', px);
}

export function applyExcerptLines(lines: number): void {
  document.documentElement.style.setProperty(
    '--excerpt-lines',
    String(Math.max(1, normalizeExcerptLines(lines))),
  );
}

export function applySocialExcerptLines(lines: number): void {
  document.documentElement.style.setProperty(
    '--social-excerpt-lines',
    String(Math.max(1, normalizeSocialExcerptLines(lines))),
  );
}

export function applyAppZoom(pct: number): void {
  const clamped = normalizeAppZoom(pct);
  document.documentElement.style.setProperty('--app-zoom', String(clamped / 100));
}

export function applyFontFamily(key: string): void {
  const stack = FONT_FAMILY_MAP[normalizeFontFamily(key)] ?? FONT_FAMILY_MAP.system;
  document.documentElement.style.setProperty('--font-reading', stack);
}

export function applyTheme(theme: ThemeMode): void {
  const root = document.documentElement;
  root.classList.remove('dark', 'light');
  if (theme === 'dark') {
    root.classList.add('dark');
  } else if (theme === 'light') {
    root.classList.add('light');
  }

  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolvedDark = theme === 'dark' || (theme === 'system' && prefersDark);
  const bg = resolvedDark ? (isDesktopDevice() ? '#0a0a0a' : '#000000') : '#ffffff';

  const metas = document.querySelectorAll('meta[name="theme-color"]');
  if (theme === 'system' && metas.length >= 2) {
    document
      .querySelector('meta[name="theme-color"][media*="dark"]')
      ?.setAttribute('content', isDesktopDevice() ? '#0a0a0a' : '#000000');
    document.querySelector('meta[name="theme-color"][media*="light"]')?.setAttribute('content', '#ffffff');
    return;
  }
  metas.forEach((m) => m.setAttribute('content', bg));
}

export function applySidebarCollapsed(collapsed: boolean): void {
  document.body.classList.toggle('sidebar-collapsed', isDesktopDevice() && collapsed);
}

export function applyBootPrefs(config: BootConfig): void {
  applyTheme(config.theme);
  applyTitleScale(config.titleScale);
  applyTextScale(config.textScale);
  applyThumbSize(config.thumbSize);
  applyExcerptLines(config.excerptLines);
  applySocialExcerptLines(config.socialExcerptLines);
  applyAppZoom(config.appZoom);
  applyFontFamily(config.fontFamily);
  applySidebarCollapsed(config.sidebarCollapsed);
}
