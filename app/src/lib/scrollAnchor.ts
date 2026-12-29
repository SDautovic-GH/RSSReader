import { tick } from 'svelte';
import { isDesktopDevice } from '../storage/boot';

export interface ScrollAnchorContext {
  desktop: boolean;
  scroller: HTMLElement | null;
  visibleTop: number;
}

export function getScrollAnchorContext(): ScrollAnchorContext {
  const desktop = isDesktopDevice();
  const scroller = desktop ? null : document.querySelector<HTMLElement>('.content-scroll');
  const visibleTop = desktop
    ? (document.querySelector('.top-header')?.getBoundingClientRect().bottom ?? 0)
    : (scroller?.getBoundingClientRect().top ?? 0);
  return { desktop, scroller, visibleTop };
}

/**
 * Aligns the next remaining item flush with the visible scroll top after a
 * scrolled-past card or section is removed, avoiding tucked opening lines on
 * both WebKit (no scroll anchoring) and Chromium (auto scroll anchoring).
 */
export async function alignNextAfterRemoval(
  anchorEl: HTMLElement | null,
  ctx: ScrollAnchorContext,
): Promise<void> {
  if (!anchorEl) return;
  await tick();
  if (!anchorEl.isConnected) return;

  const apply = () => {
    if (!anchorEl.isConnected) return;
    const delta = anchorEl.getBoundingClientRect().top - ctx.visibleTop;
    if (Math.abs(delta) <= 1) return;
    if (ctx.desktop) {
      window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: 'auto' });
    } else if (ctx.scroller) {
      ctx.scroller.scrollTop = Math.max(0, ctx.scroller.scrollTop + delta);
    }
  };

  apply();
  requestAnimationFrame(apply);
}
