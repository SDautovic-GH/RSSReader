import type { BootConfig, ExcerptLines, PodcastSortMode, TextScale, ThemeMode } from '../types';

const BOOT_KEY = 'today_v2_boot';
const DESKTOP_MQ = '(min-width: 901px), (hover: hover) and (pointer: fine)';

const TEXT_SCALE_VALUES: Record<TextScale, number> = {
  compact: 0.92,
  default: 1,
  comfortable: 1.08,
  large: 1.16,
};

function normalizeTextScale(val: unknown): TextScale {
  return val === 'compact' || val === 'comfortable' || val === 'large' ? val : 'default';
}

function normalizeExcerptLines(val: unknown): ExcerptLines {
  return val === 0 || val === 4 ? val : 2;
}

function normalizePodcastSort(val: unknown): PodcastSortMode {
  return val === 'oldest' || val === 'by-show' ? val : 'newest';
}

export function readBootConfig(): BootConfig {
  try {
    const raw = localStorage.getItem(BOOT_KEY);
    if (!raw) {
      return {
        theme: 'system',
        sidebarCollapsed: false,
        followingCollapsed: true,
        textScale: 'default',
        showImages: true,
        excerptLines: 2,
        podcastSort: 'newest',
      };
    }
    const parsed = JSON.parse(raw) as Partial<BootConfig>;
    const theme: ThemeMode =
      parsed.theme === 'dark' || parsed.theme === 'light' || parsed.theme === 'system'
        ? parsed.theme
        : 'system';
    return {
      theme,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      followingCollapsed: parsed.followingCollapsed !== false,
      textScale: normalizeTextScale(parsed.textScale),
      showImages: parsed.showImages !== false,
      excerptLines: normalizeExcerptLines(parsed.excerptLines),
      podcastSort: normalizePodcastSort(parsed.podcastSort),
    };
  } catch {
    return {
      theme: 'system',
      sidebarCollapsed: false,
      followingCollapsed: true,
      textScale: 'default',
      showImages: true,
      excerptLines: 2,
      podcastSort: 'newest',
    };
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

export function applyTextScale(scale: TextScale): void {
  const num = TEXT_SCALE_VALUES[scale] ?? 1;
  document.documentElement.style.setProperty('--app-scale', String(num));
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
  applyTextScale(config.textScale);
  applySidebarCollapsed(config.sidebarCollapsed);
}
