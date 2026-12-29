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

const FOLLOW_PROMO_RE =
  /^follow\s+(?:topics|authors|this\s+(?:story|topic|author))\b.{0,180}(?:homepage\s+feed|email\s+updates|personalized|notifications|alerts|more\s+like\s+this)/i;

const NEWSLETTER_TOP_PROMO_RE =
  /^(?:view this post on the web at\s+https?:\/\/\S+|read in app|open in app|view in browser)$/i;

const EMAIL_GIFT_PROMO_RE =
  /^(?:send|give)\s+the\s+gift\s+of\b.{0,140}(?:gift|holiday|season|subscrib)/i;
const EMAIL_SUPPORT_PROMO_RE =
  /^thank\s+you\s+for\s+reading\b.{0,180}(?:subscrib|support\s+the\s+project|upgrade\s+to\s+paid|paid\s+subscrib|pledge)/i;

const PAGE_CHROME_CLASS =
  /(?:^|[\s_-])(?:audio|video|media|player)[\w-]*-(?:tools?|toggle|overlay|duration|more)(?:[\s_-]|$)|(?:^|\s)embed-(?:overlay|url|code)(?:\s|$)/i;

const BLANK_STRIP_RE = /[\s\u00a0\u034f\u2007\u00ad\u200b-\u200d\ufeff]/g;
const BLOCK_TAG_RE =
  /^(?:P|DIV|FIGURE|IMG|PICTURE|H[1-6]|BLOCKQUOTE|UL|OL|LI|HR|SECTION|ARTICLE|TABLE|PRE|VIDEO|IFRAME)$/;
const TRACKING_PIXEL_URL_RE =
  /\/tracking\/|rss-pixel|\/pixel\.(?:png|gif|jpg|webp)|\/open\?token=|1x1\.(?:png|gif|jpg|webp)/i;
const PLACEHOLDER_SRC_RE = /(?:blank|spacer|placeholder|transparent|pixel|1x1)\.(?:gif|png)(?:[?#]|$)/i;
const MEDIA_GUARD_SEL = 'img:not([data-broken]), video, audio, iframe, picture, svg, hr, table';

function normText(el: Element): string {
  return (el.textContent || '').replace(/\s+/g, ' ').trim();
}

function normTitle(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isBlankElement(el: Element): boolean {
  if (el.querySelector(MEDIA_GUARD_SEL)) return false;
  return !(el.textContent || '').replace(BLANK_STRIP_RE, '');
}

function isPlaceholderSrc(raw: string | null | undefined): boolean {
  const v = (raw || '').trim();
  if (!v) return true;
  if (/^data:/i.test(v)) return v.length < 512;
  return PLACEHOLDER_SRC_RE.test(v);
}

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

function stripTrackingPixels(root: HTMLElement): void {
  root.querySelectorAll('img').forEach((img) => {
    const src = (img.getAttribute('src') || '').trim();
    const w = parseInt(img.getAttribute('width') || '0', 10) || 0;
    const h = parseInt(img.getAttribute('height') || '0', 10) || 0;
    if ((w > 0 && w <= 3) || (h > 0 && h <= 3) || TRACKING_PIXEL_URL_RE.test(src)) {
      img.remove();
    }
  });
}

function stripFollowPromoBlocks(root: HTMLElement): void {
  root.querySelectorAll('p, div, span, section, aside').forEach((el) => {
    if (!el.isConnected || !el.parentElement) return;
    if (el.querySelector('ul, ol, img, video, picture')) return;
    const txt = normText(el);
    if (txt.length < 25 || txt.length > 240 || !FOLLOW_PROMO_RE.test(txt)) return;

    let target: HTMLElement = el as HTMLElement;
    while (
      target.parentElement &&
      target.parentElement !== root &&
      normText(target.parentElement) === txt
    ) {
      target = target.parentElement;
    }

    const next = target.nextElementSibling;
    if (next && (next.tagName === 'UL' || next.tagName === 'OL')) {
      const items = Array.from(next.querySelectorAll('li'));
      if (items.length > 0 && items.every((li) => normText(li).length <= 60)) {
        next.remove();
      }
    }
    target.remove();
  });
}

function stripBlankAndSpacers(root: HTMLElement): void {
  // Pass 1: empty list items (e.g. stripped interactive follow chips).
  Array.from(root.querySelectorAll('li'))
    .reverse()
    .forEach((li) => {
      if (li.isConnected && li.parentElement && isBlankElement(li)) li.remove();
    });

  // Pass 2: empty or itemless lists.
  Array.from(root.querySelectorAll('ul, ol'))
    .reverse()
    .forEach((list) => {
      if (!list.isConnected || !list.parentElement) return;
      if (list.querySelector(MEDIA_GUARD_SEL)) return;
      const hasLi = list.querySelector('li') !== null;
      const hasText = Boolean((list.textContent || '').replace(BLANK_STRIP_RE, ''));
      if (!hasLi || !hasText) list.remove();
    });

  // Pass 3: empty blocks and orphaned wrappers bottom-up.
  Array.from(root.querySelectorAll('p, figure, tr, table, div, span, section, aside'))
    .reverse()
    .forEach((el) => {
      if (el.isConnected && el.parentElement && isBlankElement(el)) el.remove();
    });

  // Remove loose <br> spacers at block boundaries or consecutive runs (outside code).
  const isBlockNode = (n: Node | null): boolean =>
    Boolean(n && n.nodeType === 1 && BLOCK_TAG_RE.test((n as Element).tagName));
  const prevSig = (n: Node): Node | null => {
    let x = n.previousSibling;
    while (x && x.nodeType === 3 && !(x.textContent || '').trim()) x = x.previousSibling;
    return x;
  };
  const nextSig = (n: Node): Node | null => {
    let x = n.nextSibling;
    while (x && x.nodeType === 3 && !(x.textContent || '').trim()) x = x.nextSibling;
    return x;
  };
  Array.from(root.querySelectorAll('br')).forEach((br) => {
    if (!br.parentElement || br.closest('pre, code')) return;
    const prev = prevSig(br);
    const next = nextSig(br);
    if (!prev || !next || prev.nodeName === 'BR' || isBlockNode(prev) || isBlockNode(next)) {
      br.remove();
    }
  });
}

function stripPageChrome(root: HTMLElement): void {
  root.querySelectorAll('button, input, select, textarea, dialog').forEach((el) => el.remove());
  root.querySelectorAll('form').forEach((f) => f.replaceWith(...Array.from(f.childNodes)));
  root.querySelectorAll('svg').forEach((svg) => {
    if (
      !svg.querySelector(
        'path, circle, rect, polygon, polyline, line, ellipse, text, image, foreignObject',
      )
    ) {
      svg.remove();
    }
  });
  root.querySelectorAll('[class]').forEach((el) => {
    if (el.isConnected && PAGE_CHROME_CLASS.test(el.getAttribute('class') || '')) el.remove();
  });
}

function stripJsonBlobs(root: HTMLElement): void {
  const skipTags = new Set(['PRE', 'CODE', 'BLOCKQUOTE', 'FIGURE']);
  root.querySelectorAll('div, section, span, p').forEach((el) => {
    if (!el.isConnected || skipTags.has(el.tagName)) return;
    if (el.closest('pre, code, blockquote, figure')) return;
    if (el.children.length > 0) return;
    const txt = (el.textContent || '').trim();
    if (txt.length < 20) return;
    if (!((txt.startsWith('[{') && txt.endsWith('}]')) || (txt.startsWith('{"') && txt.endsWith('}')))) {
      return;
    }
    try {
      JSON.parse(txt);
      el.remove();
    } catch {
      // Not valid JSON; keep text.
    }
  });
}

function stripImagePlaceholders(root: HTMLElement): void {
  root.querySelectorAll('[style*="padding-bottom"]').forEach((el) => {
    const pb = (el as HTMLElement).style?.paddingBottom || '';
    const m = pb.match(/^\s*(\d+(?:\.\d+)?)\s*%\s*$/);
    if (!m || parseFloat(m[1]) < 10) return;
    if (el.querySelector('img:not([data-broken]), video, iframe, picture source')) return;
    el.remove();
  });
}

function stripLeadingEmptyBlocks(root: HTMLElement): void {
  const contentTags = new Set([
    'p', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'blockquote', 'pre', 'figure', 'audio', 'video',
  ]);
  for (let i = 0; i < 8; i++) {
    const first = root.firstElementChild;
    if (!first) return;
    if (contentTags.has(first.tagName.toLowerCase())) return;
    const hasMedia = first.querySelector('img:not([data-broken]), video, audio, iframe');
    if ((first.textContent || '').replace(BLANK_STRIP_RE, '').length === 0 && !hasMedia) {
      first.remove();
      continue;
    }
    return;
  }
}

function stripRepeatedHeader(root: HTMLElement, story: Story | null | undefined): void {
  const want = normTitle(story?.title || '');
  if (!want) return;
  const firstP = Array.from(root.querySelectorAll('p')).find(
    (p) => normText(p).split(/\s+/).filter(Boolean).length > 12,
  );
  const before = (el: Element): boolean =>
    !firstP || Boolean(el.compareDocumentPosition(firstP) & 4);
  const heading = Array.from(root.querySelectorAll('h1, h2, h3')).find(
    (h) => normTitle(h.textContent || '') === want,
  );
  if (!heading || !before(heading)) return;

  let next: Element | null = null;
  for (let e: Element | null = heading; e && e !== root && !next; e = e.parentElement) {
    next = e.nextElementSibling;
  }
  const isByline =
    next &&
    before(next) &&
    !next.querySelector('img, picture, video, iframe') &&
    normText(next).split(/\s+/).filter(Boolean).length < 30 &&
    Boolean(next.querySelector('time, a[rel~="author"], [class*="author"], [class*="byline"]'));

  const drop = (el: Element): void => {
    let up = el.parentElement;
    el.remove();
    while (
      up &&
      up !== root &&
      !(up.textContent || '').replace(BLANK_STRIP_RE, '') &&
      !up.querySelector('img:not([data-broken]), picture, video, iframe, audio')
    ) {
      const parent = up.parentElement;
      up.remove();
      up = parent;
    }
  };

  if (isByline && next) drop(next);
  drop(heading);
}

function initBodyImages(root: HTMLElement, story: Story | null | undefined): void {
  const baseHref = story?.link && /^https?:\/\//i.test(story.link) ? story.link : '';
  // `sizes="auto"` needs width/height attributes (stripped above); without them lazy images collapse to a 300x150 box and distort.
  root.querySelectorAll('img[sizes], source[sizes]').forEach((el) => {
    if (/\bauto\b/i.test(el.getAttribute('sizes') || '')) el.setAttribute('sizes', '100vw');
  });
  root.querySelectorAll('img').forEach((img) => {
    img.setAttribute('loading', 'lazy');
    img.setAttribute('referrerpolicy', 'no-referrer');

    if (isPlaceholderSrc(img.getAttribute('src'))) {
      const srcset = img.getAttribute('srcset') || '';
      const first = srcset.split(',')[0]?.trim().split(/\s+/)[0] || '';
      if (first) img.setAttribute('src', first);
    }

    const attrSrc = (img.getAttribute('src') || '').trim();
    if (attrSrc && !/^(?:https?:|data:|\/\/)/i.test(attrSrc) && baseHref) {
      try {
        img.setAttribute('src', new URL(attrSrc, baseHref).href);
      } catch {
        // Keep original src if resolution fails.
      }
    }

    if (isPlaceholderSrc(img.getAttribute('src'))) {
      const wrap = img.closest(
        'figure, [class*="InlineImage" i], [class*="image-embed" i], [class*="wp-caption" i]',
      );
      img.remove();
      if (wrap && !wrap.querySelector('img:not([data-broken]), video, picture source')) {
        wrap.remove();
      }
    }
  });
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

  root.querySelectorAll('p, div, span, a').forEach((el) => {
    if (!el.isConnected || !el.parentElement) return;
    if (el.querySelector('img, video, picture, table')) return;
    const text = normText(el);
    if (!text || text.length > 260 || !NEWSLETTER_TOP_PROMO_RE.test(text)) return;
    let box: HTMLElement = el as HTMLElement;
    while (
      box.parentElement &&
      box.parentElement !== root &&
      normText(box.parentElement) === text
    ) {
      box = box.parentElement;
    }
    box.remove();
  });

  const hasLargeImg = (el: Element): boolean =>
    Array.from(el.querySelectorAll('img')).some(
      (img) => (parseInt(img.getAttribute('width') || '0', 10) || 0) > 200,
    );

  root.querySelectorAll('p, div, span, td, tr, table, section').forEach((el) => {
    if (!el.isConnected || !el.parentElement) return;
    if (el.querySelector('figure') || hasLargeImg(el)) return;
    const text = normText(el);
    if (
      !text ||
      text.length > 280 ||
      (!EMAIL_GIFT_PROMO_RE.test(text) && !EMAIL_SUPPORT_PROMO_RE.test(text))
    ) {
      return;
    }
    let target: HTMLElement = el as HTMLElement;
    const enclosingTable = target.closest('table');
    if (
      enclosingTable &&
      root.contains(enclosingTable) &&
      !enclosingTable.querySelector('figure') &&
      !hasLargeImg(enclosingTable) &&
      normText(enclosingTable).length <= 280
    ) {
      target = enclosingTable;
    }
    target.remove();
  });

  // Convert nested email layout tables to flow nicely on small screens.
  root.querySelectorAll('table').forEach((table) => {
    table.classList.add('reader-email-table');
    table.removeAttribute('cellpadding');
    table.removeAttribute('cellspacing');
    table.removeAttribute('border');
  });

  root.querySelectorAll('a[href]').forEach((a) => {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });

  stripTrackingPixels(root);
  stripUnsafeInlineStyles(root);
  stripBlankAndSpacers(root);
}

const LAZY_IMG_ATTRS = [
  'data-original',
  'data-lazy-src',
  'data-src',
  'data-hi-res-src',
  'data-echo',
  'data-lazy',
  'data-image',
];
const LAZY_SRCSET_ATTRS = ['data-srcset', 'data-lazy-srcset'];

/**
 * Promotes lazy-loaded data-* image attributes into src/srcset before HTML sanitization strips data-*.
 * Keeps parity with firebase-functions/index.js for unextracted RSS bodies.
 */
export function promoteLazyImageAttrs(html: string, baseUrl?: string): string {
  if (!html || !/data-(?:original|lazy|src|hi-res|echo|image)/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html');
  const safeBase = baseUrl && /^https?:\/\//i.test(baseUrl) ? baseUrl : '';
  let changed = false;

  doc.body.querySelectorAll('img').forEach((img) => {
    if (isPlaceholderSrc(img.getAttribute('src'))) {
      for (const attr of LAZY_IMG_ATTRS) {
        const raw = (img.getAttribute(attr) || '').trim();
        if (!raw || isPlaceholderSrc(raw) || /^(?:javascript|vbscript):/i.test(raw)) continue;
        let resolved = raw;
        if (!/^(?:https?:|\/\/)/i.test(raw) && safeBase) {
          try {
            resolved = new URL(raw, safeBase).href;
          } catch {
            continue;
          }
        }
        if (/^(?:https?:|\/\/)/i.test(resolved)) {
          img.setAttribute('src', resolved);
          changed = true;
          break;
        }
      }
    }

    if (!img.getAttribute('srcset')) {
      for (const attr of LAZY_SRCSET_ATTRS) {
        const raw = (img.getAttribute(attr) || '').trim();
        if (!raw || /^(?:javascript|vbscript):/i.test(raw)) continue;
        img.setAttribute('srcset', raw);
        changed = true;
        break;
      }
    }
  });

  return changed ? doc.body.innerHTML : html;
}

export function imgDedupKey(src: string): string {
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

  stripFollowPromoBlocks(root);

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
      (!firstProseP || Boolean(el.compareDocumentPosition(firstProseP) & 4))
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

  stripTrackingPixels(root);
  stripUnsafeInlineStyles(root);
  stripBlankAndSpacers(root);
}

/**
 * Unified Reader cleanup pipeline for both web articles and newsletters.
 */
export function cleanStoryBody(root: HTMLElement, story: Story, isNewsletter: boolean): void {
  if (!root) return;
  stripPageChrome(root);
  stripJsonBlobs(root);
  stripImagePlaceholders(root);
  stripLeadingEmptyBlocks(root);
  if (isNewsletter) {
    tidyEmail(root);
    stripRepeatedHeader(root, story);
  } else {
    stripRepeatedHeader(root, story);
    tidyArticle(root);
  }
  initBodyImages(root, story);
  stripBlankAndSpacers(root);
}
