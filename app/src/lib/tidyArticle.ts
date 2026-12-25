import type { Story } from '../types';

const ARTICLE_CLEANUP_SELECTORS = [
  'ins.adsbygoogle', '[data-ad-client]', '[data-ad-slot]', '[class*="adsbygoogle" i]',
  '[class*="MobileAdhesion" i]', '[class*="adhesion" i]', '[data-module="mps-slot"]',
  '[class*="ad-slot" i]', '[class*="ad-container" i]', '[class*="advertisement" i]',
  '[class*="sponsor-wrap" i]', '[id*="ad-slot" i]', '[id*="advertisement" i]', '.ads', '.ad',
  '[class*="googlePreferredSource" i]', '[class*="google-news" i]', '[class*="googleNews" i]',
  '[id*="google-news" i]', '[data-module="GooglePreferredSource"]',
  '[class*="app-promo" i]', '[class*="app-banner" i]', '[class*="smart-banner" i]',
  '[class*="newsletter-signup" i]', '[class*="email-signup" i]', '[class*="newsletter-promo" i]',
  '[class*="newsletter-box" i]', '[class*="newsletter-cta" i]', '[class*="newsletter-form" i]',
  '[class*="subscribe-box" i]', '[class*="subscribe-card" i]',
  '[class*="subscription-widget" i]', '[class*="subscribe-widget" i]',
  '[class*="button-wrapper" i]', '[class*="captioned-button" i]',
  '[class*="image-link-expand" i]', '[class*="email-ufi" i]',
  '.subscription-widget-wrap-editor', '.subscription-widget',
  '.button-wrapper', '.captioned-button-wrap', '.fake-input-wrapper',
  '[class*="inline-recirc" i]', '[class*="article-recirc" i]', '[class*="related-content" i]',
  '[class*="related-stories" i]', '[class*="trending-articles" i]', '[class*="more-stories" i]',
  '[class*="recommendation" i]', '[data-module*="Recirc" i]',
  '[class*="breadcrumb" i]', '[class*="sticky-nav" i]', '.related', '.comments',
  '.HighlightShare-hidden', '[class*="HighlightShare" i]', '[class*="social-share" i]',
  '[class*="share-tools" i]', '[class*="share-bar" i]', '[class*="share-buttons" i]',
  '[class*="article-sharing" i]', '[class*="article-share" i]', '[class*="shareBox" i]',
  '.Share', '[class*="Share__"]', '[class*="Gamestrip__StickyContainer"]',
  '.news_info', '.news_gallery', '.dcfp', 'ul.info',
  '.post-meta', '.entry-meta', '.article-meta', '.story-meta',
  '.post-info', '.entry-info', '[class*="post-info" i]',
].join(', ');

const PHOTO_CREDIT_RE =
  /(?:^|\s)(?:photo|image|credit|source)\s*[:|•-]|(?:\|\s*(?:Getty Images|Bloomberg|Reuters|AFP|\bAP Photo\b|Shutterstock)|(?:Getty Images|Bloomberg|Reuters|AFP|\bAP Photo\b|Alamy)\s*[/|•·]|\bvia\s+(?:Getty Images|Reuters|AFP|AP)\b)/i;

const META_LI_SIGNAL =
  /^(?:\d{1,5}|(?:prije\s+)?\d+\s*(?:min|h|sat|dan|sec|s|m|hr|hrs|mins|hours?|days?)(?:\s+ago)?)$/i;

const PROMO_LINE_RE =
  /(?:(?:add|follow)\b.{0,60}\bgoogle(?:\s+(?:news|discover))?|dodajte\b.{0,60}\bgoogl)/i;

export function isNewsletterStory(story: Story | null | undefined): boolean {
  if (!story) return false;
  const f = story.feedUrl || '';
  const l = story.link || '';
  return (
    f.includes('newsletter') ||
    f.includes('substack.com') ||
    l.includes('newsletter-bridge') ||
    l.includes('substack.com') ||
    l.includes('workers.dev/item/')
  );
}

export function countWords(htmlOrText: string): number {
  const plain = String(htmlOrText || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return 0;
  return plain.split(' ').length;
}

function stripBlankAndSpacers(root: HTMLElement): void {
  root.querySelectorAll('p, div, span').forEach((el) => {
    if (!el.isConnected) return;
    if (el.querySelector('img, video, audio, iframe, picture, svg, hr, table')) return;
    const text = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
    if (!text) el.remove();
  });

  // Collapse runs of more than two consecutive <br> elements.
  root.querySelectorAll('br + br + br').forEach((br) => br.remove());
}

/**
 * Strips inline styles that break dark/light theme contrast or blow out mobile widths.
 */
export function stripUnsafeInlineStyles(root: HTMLElement): void {
  root.querySelectorAll('[style]').forEach((el) => {
    el.removeAttribute('style');
  });
  root.querySelectorAll('[width], [height], [bgcolor], [color]').forEach((el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'img' || tag === 'video') {
      el.removeAttribute('width');
      el.removeAttribute('height');
      return;
    }
    el.removeAttribute('width');
    el.removeAttribute('height');
    el.removeAttribute('bgcolor');
    el.removeAttribute('color');
  });
}

/**
 * Universal newsletter cleaner (email chrome, subscribe boxes, spacer tables).
 */
export function tidyEmail(root: HTMLElement): void {
  root
    .querySelectorAll(
      '.preview, .email-ufi-2-top, .email-ufi-2-bottom, .subscribe-widget, .post-cta, .footer, .container-border',
    )
    .forEach((el) => el.remove());

  const spans = Array.from(root.querySelectorAll('span'));
  const fwd = spans.find((s) => /^Forwarded this email\?/.test((s.textContent || '').trim()));
  if (fwd) {
    const text = (fwd.textContent || '').trim();
    let box: HTMLElement = fwd;
    while (
      box.parentElement &&
      box.parentElement !== root &&
      (box.parentElement.textContent || '').trim() === text
    ) {
      box = box.parentElement;
    }
    box.remove();
  }

  // Convert nested email layout tables to flow nicely on small screens.
  root.querySelectorAll('table').forEach((table) => {
    table.classList.add('reader-email-table');
    table.removeAttribute('cellpadding');
    table.removeAttribute('cellspacing');
    table.removeAttribute('border');
  });

  // Remove 1x1 / tiny tracking pixel images before dimension attributes are stripped.
  root.querySelectorAll('img').forEach((img) => {
    const src = (img.getAttribute('src') || '').trim();
    const w = parseInt(img.getAttribute('width') || '0', 10) || 0;
    const h = parseInt(img.getAttribute('height') || '0', 10) || 0;
    if (
      (w > 0 && w <= 3) ||
      (h > 0 && h <= 3) ||
      /\/tracking\/|rss-pixel|\/pixel\.(?:png|gif|jpg|webp)|\/open\?token=|1x1\.(?:png|gif|jpg|webp)/i.test(src)
    ) {
      img.remove();
    }
  });

  stripUnsafeInlineStyles(root);
  stripBlankAndSpacers(root);
}

function imgDedupKey(src: string): string {
  try {
    const file = new URL(src, window.location.href).pathname.split('/').pop() || '';
    return file.toLowerCase().replace(/[-_]\d+x\d+(?=\.)/, '');
  } catch {
    return '';
  }
}

/**
 * Universal Reader HTML cleanup (no domain gates): removes ads, promos, share chrome,
 * orphaned media wrappers, duplicate hero images, and duplicate subheads.
 */
export function tidyArticle(root: HTMLElement): void {
  if (!root) return;

  root.querySelectorAll(`${ARTICLE_CLEANUP_SELECTORS}, [class*="article-info" i]`).forEach((el) => {
    if (el.querySelectorAll('p').length > 2 && (el.textContent || '').trim().length > 200) return;
    el.remove();
  });

  root
    .querySelectorAll(
      'figure, [class*="InlineImage" i], [class*="image-embed" i], [class*="image-wrapper" i], [class*="wp-caption" i], [class*="media-container" i]',
    )
    .forEach((c) => {
      if (!c.querySelector('img:not([data-broken]), video, picture source')) c.remove();
    });

  root.querySelectorAll('figcaption').forEach((fc) => {
    const parentFig = fc.closest('figure');
    if (!parentFig || !parentFig.querySelector('img:not([data-broken]), video, picture source')) {
      fc.remove();
    }
  });

  root.querySelectorAll('p, div, span, small').forEach((el) => {
    if (!el.parentElement || el.children.length > 1) return;
    const txt = (el.textContent || '').trim();
    if (!txt || txt.length > 140) return;
    if (PHOTO_CREDIT_RE.test(txt)) {
      const prev = el.previousElementSibling;
      const hasNearbyImg =
        el.querySelector('img:not([data-broken])') ||
        (prev && (prev.tagName === 'IMG' || prev.querySelector('img:not([data-broken])')));
      if (!hasNearbyImg) el.remove();
    }
  });

  root.querySelectorAll('ul').forEach((ul) => {
    const lis = Array.from(ul.children).filter((c) => c.tagName === 'LI');
    if (lis.length < 2 || lis.length > 5) return;
    const texts = lis.map((li) => (li.textContent || '').trim());
    if (texts.every((t) => t.length > 0 && t.length <= 35) && texts.some((t) => META_LI_SIGNAL.test(t))) {
      ul.remove();
    }
  });

  root.querySelectorAll('p, div, a, span').forEach((el) => {
    if (!el.isConnected || el.children.length > 2) return;
    const txt = (el.textContent || '').trim();
    if (txt.length > 10 && txt.length <= 120 && PROMO_LINE_RE.test(txt)) el.remove();
  });

  const seenImgKeys = new Set<string>();
  root.querySelectorAll('img:not([data-broken])').forEach((img) => {
    const src = (img.getAttribute('src') || '').trim();
    const key = imgDedupKey(src);
    if (key && key.length > 6) {
      if (seenImgKeys.has(key)) {
        const wrap = img.closest('picture, figure');
        img.remove();
        if (wrap && !wrap.querySelector('img:not([data-broken]), video')) wrap.remove();
        return;
      }
      seenImgKeys.add(key);
    }
    img.setAttribute('loading', 'lazy');
    img.setAttribute('referrerpolicy', 'no-referrer');
  });

  root.querySelectorAll('a[href]').forEach((a) => {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });

  let prevNormTxt = '';
  const firstProseP = Array.from(root.querySelectorAll('p')).find(
    (p) => (p.textContent || '').trim().length > 60,
  );
  root.querySelectorAll('p, h1, h2, h3, h4, div, span, a').forEach((el) => {
    if (!el.isConnected || el.querySelector('img, video, picture')) return;
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (/^skip\s+to\s+(?:main\s+)?content$/i.test(txt)) {
      el.remove();
      return;
    }
    if (
      /^by[:\s]*$/i.test(txt) &&
      (!firstProseP || Boolean(el.compareDocumentPosition(firstProseP) & Node.DOCUMENT_POSITION_FOLLOWING))
    ) {
      el.remove();
      return;
    }
    if (/^(?:P|H[1-4])$/.test(el.tagName) && txt.length >= 20 && txt === prevNormTxt) {
      el.remove();
      return;
    }
    if (/^(?:P|H[1-4])$/.test(el.tagName) && txt.length >= 20) prevNormTxt = txt;
  });

  // Remove 1x1 / tiny tracking pixel images before dimension attributes are stripped.
  root.querySelectorAll('img').forEach((img) => {
    const src = (img.getAttribute('src') || '').trim();
    const w = parseInt(img.getAttribute('width') || '0', 10) || 0;
    const h = parseInt(img.getAttribute('height') || '0', 10) || 0;
    if (
      (w > 0 && w <= 3) ||
      (h > 0 && h <= 3) ||
      /\/tracking\/|rss-pixel|\/pixel\.(?:png|gif|jpg|webp)|\/open\?token=|1x1\.(?:png|gif|jpg|webp)/i.test(src)
    ) {
      img.remove();
    }
  });

  stripUnsafeInlineStyles(root);
  stripBlankAndSpacers(root);
}
