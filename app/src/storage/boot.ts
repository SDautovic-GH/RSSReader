import type { BootConfig, ThemeMode } from '../types';

const BOOT_KEY = 'today_v2_boot';
const DESKTOP_MQ = '(min-width: 901px), (hover: hover) and (pointer: fine)';

export function readBootConfig(): BootConfig {
  try {
    const raw = localStorage.getItem(BOOT_KEY);
    if (!raw) return { theme: 'system', sidebarCollapsed: false };
    const parsed = JSON.parse(raw) as Partial<BootConfig>;
    const theme: ThemeMode =
      parsed.theme === 'dark' || parsed.theme === 'light' || parsed.theme === 'system'
        ? parsed.theme
        : 'system';
    return {
      theme,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
    };
  } catch {
    return { theme: 'system', sidebarCollapsed: false };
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
    document.querySelector('meta[name="theme-color"][media*="dark"]')?.setAttribute('content', isDesktopDevice() ? '#0a0a0a' : '#000000');
    document.querySelector('meta[name="theme-color"][media*="light"]')?.setAttribute('content', '#ffffff');
    return;
  }
  metas.forEach((m) => m.setAttribute('content', bg));
}

export function applySidebarCollapsed(collapsed: boolean): void {
  document.body.classList.toggle('sidebar-collapsed', isDesktopDevice() && collapsed);
}
