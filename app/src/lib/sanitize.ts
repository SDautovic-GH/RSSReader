type DOMPurifyModule = typeof import('dompurify');

let domPurifyPromise: Promise<DOMPurifyModule['default']> | null = null;

function loadDOMPurify(): Promise<DOMPurifyModule['default']> {
  domPurifyPromise ??= import('dompurify').then((mod) => mod.default ?? (mod as unknown as DOMPurifyModule['default']));
  return domPurifyPromise;
}

interface SafeHtmlOptions {
  elements?: string[];
  attributes?: string[];
}

const DEFAULT_ELEMENTS = ['p', 'b', 'i', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'br'];
const DEFAULT_ATTRIBUTES = ['href', 'target', 'rel', 'class'];

/**
 * Safely insert untrusted HTML using the native Sanitizer API when available,
 * falling back to lazy-loaded DOMPurify on engines without Element.setHTML (e.g. Safari).
 */
export async function safeSetHTML(
  el: HTMLElement,
  html: string,
  options: SafeHtmlOptions = {},
): Promise<void> {
  const elements = options.elements ?? DEFAULT_ELEMENTS;
  const attributes = options.attributes ?? DEFAULT_ATTRIBUTES;

  if ('setHTML' in Element.prototype) {
    (el as HTMLElement & { setHTML: (input: string, opts?: unknown) => void }).setHTML(html, {
      sanitizer: { elements, attributes },
    });
    return;
  }

  const DOMPurify = await loadDOMPurify();
  el.innerHTML = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [...elements, '#text'],
    ALLOWED_ATTR: attributes,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    KEEP_CONTENT: true,
  });
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201C',
  rdquo: '\u201D',
  ndash: '\u2013',
  mdash: '\u2014',
  hellip: '\u2026',
  zwnj: '\u200c',
  zwj: '\u200d',
  shy: '\u00ad',
  lrm: '\u200e',
  rlm: '\u200f',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
};

export function decodeEntities(input: string): string {
  let out = String(input ?? '');
  if (!out.includes('&')) return out;
  for (let pass = 0; pass < 2; pass++) {
    const next = out.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
      if (code[0] === '#') {
        const isHex = code[1] === 'x' || code[1] === 'X';
        const cp = parseInt(code.slice(isHex ? 2 : 1), isHex ? 16 : 10);
        if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff) {
          return cp === 160 ? ' ' : String.fromCodePoint(cp);
        }
        return match;
      }
      const mapped = NAMED_ENTITIES[code.toLowerCase()];
      return mapped !== undefined ? mapped : match;
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

const INVISIBLE_CHARS_RE =
  /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]+/g;

const BOUNCE_OR_EMAIL_RE = /^bounce[+=._-]|newsletters=|@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function cleanAuthor(raw: string | null | undefined): string {
  const cleaned = decodeEntities(String(raw ?? '')).trim();
  if (!cleaned) return '';
  if (BOUNCE_OR_EMAIL_RE.test(cleaned)) return '';
  return cleaned;
}

export function cleanExcerpt(input: string): string {
  const withoutTags = String(input ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(withoutTags)
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(/\s*\|\s*(?:Photo|Image|Illustration|Credit)\s*:[^|]{0,160}$/i, '')
    .replace(/\s*\|\s*(?:Photo|Image|Illustration)\s*:[^.!?]{0,120}(?=\s+[A-Z])/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 14) return `${diffDay}d`;
  return new Date(timestampMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatTodayHeading(now = new Date()): string {
  return now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

export function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

const MULTI_PART_TLDS = new Set(['co.uk', 'org.uk', 'com.au', 'co.nz', 'co.jp', 'com.br']);
const FEED_PROXY_HOST_RE = /(?:^|\.)(?:feedburner\.com|feedblitz\.com|today-newsletter-bridge\.|dowjones\.io|dj\.com|rss\.)/i;

function getRootDomain(rawUrl: string): string {
  const host = getHostname(rawUrl).toLowerCase();
  if (!host) return '';
  const parts = host.split('.');
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

export function getGoogleFaviconUrl(rawUrl: string, size: 32 | 64 = 64): string | undefined {
  const raw = String(rawUrl || '').trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  if (lower.startsWith('@') || lower.includes('bsky.app') || lower.includes('bsky.social')) {
    return `https://www.google.com/s2/favicons?domain=bsky.app&sz=${size}`;
  }
  const domain = getRootDomain(raw);
  if (!domain) return undefined;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${size}`;
}

export function resolveFaviconUrl(
  storedFavicon: string | undefined,
  articleLink: string | undefined,
  feedUrl: string | undefined,
): string | undefined {
  const stored = String(storedFavicon || '').trim();
  const isFeedProxyStored =
    stored.includes('google.com/s2/favicons') &&
    FEED_PROXY_HOST_RE.test(stored);

  if (stored && !isFeedProxyStored && isSafeHttpUrl(stored)) {
    return stored.replace(/([?&])sz=32\b/g, '$1sz=64');
  }

  // Prefer the article's real site host (fixes feeds hosted on rss.*, feeds.a.dj.com, FeedBurner, etc.)
  if (articleLink && !articleLink.includes('today-newsletter-bridge')) {
    const fromLink = getGoogleFaviconUrl(articleLink, 64);
    if (fromLink) return fromLink;
  }
  if (feedUrl) {
    const fromFeed = getGoogleFaviconUrl(feedUrl, 64);
    if (fromFeed) return fromFeed;
  }
  return stored && isSafeHttpUrl(stored) ? stored.replace(/([?&])sz=32\b/g, '$1sz=64') : undefined;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const SOCIAL_ABBR_RE =
  /^(?:U\.S|U\.K|E\.U|Mr|Mrs|Ms|Dr|Prof|Sen|Rep|Gov|Pres|St|vs|etc|e\.g|i\.e|a\.m|p\.m|[A-Z])$/i;
const SOCIAL_GLUE_RE =
  /^(?:and|or|but|nor|so|yet|the|a|an|of|in|on|at|to|for|with|by|from|as|into|onto|over|under|between|among|its|their|his|her|my|our|your|this|that|these|those|is|are|was|were|be|been|being|has|have|had)$/i;

/**
 * Split a social post's opening sentence (or up to ~14 words / 95 chars) so it
 * can be bolded like a headline without breaking URLs, abbreviations, or glue words.
 */
export function splitSocialLead(rawText: string): { lead: string; rest: string } {
  const text = String(rawText || '');
  if (!text) return { lead: '', rest: '' };
  const trimmed = text.trim();
  if (!/\s/.test(trimmed) && /^(?:https?:\/\/|www\.|[a-z0-9-]+\.[a-z]{2,}\/)/i.test(trimmed)) {
    return { lead: '', rest: text };
  }

  const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
  let splitAt = -1;
  const sentRe = /[.!?:]+["”’)\]]*(?=\s|$)/g;
  let m: RegExpExecArray | null;
  while ((m = sentRe.exec(text)) !== null) {
    const end = m.index + m[0].length;
    const before = text.slice(0, m.index + 1);
    const token = (before.match(/(\S+)$/) || ['', ''])[1];
    if (
      /[@/]/.test(token) ||
      /^(?:https?|mailto):/i.test(token) ||
      /\.(?:com|org|net|edu|gov|io|co|uk|social|app|dev|ai)$/i.test(token)
    ) {
      continue;
    }
    if (/:$/.test(before) && (wordCount(before) < 5 || before.trim().length < 28)) continue;
    const stem = token.replace(/^[("‘“']+|[.!?]+$/g, '');
    if (SOCIAL_ABBR_RE.test(stem)) continue;
    splitAt = end;
    break;
  }

  if (splitAt === -1) {
    const nl = text.indexOf('\n');
    if (nl > 0) splitAt = nl;
  }

  if (splitAt === -1 || wordCount(text.slice(0, splitAt)) > 14 || splitAt > 105) {
    const allWords: Array<{ end: number; tok: string }> = [];
    for (const wm of text.matchAll(/\S+/g)) {
      allWords.push({ end: (wm.index ?? 0) + wm[0].length, tok: wm[0] });
      if (allWords.length >= 16) break;
    }
    if (allWords.length <= 14 && text.length <= 105) {
      splitAt = text.length;
    } else {
      let commaEnd = -1;
      for (let wi = Math.min(13, allWords.length - 1); wi >= 4; wi--) {
        if (
          allWords[wi].end <= 105 &&
          allWords[wi].end >= 24 &&
          /[,;—]["”’)\]]*$/.test(allWords[wi].tok)
        ) {
          commaEnd = allWords[wi].end;
          break;
        }
      }
      if (commaEnd !== -1) {
        splitAt = commaEnd;
      } else {
        let pick = Math.min(4, allWords.length - 1);
        for (let wi = 0; wi < Math.min(14, allWords.length); wi++) {
          if (allWords[wi].end <= 95) pick = wi;
          else break;
        }
        if (
          pick + 1 < allWords.length &&
          /^[A-Z]/.test(allWords[pick].tok) &&
          /^[A-Z]/.test(allWords[pick + 1].tok)
        ) {
          let ext = pick;
          while (
            ext + 1 < allWords.length &&
            ext < 15 &&
            /^[A-Z]/.test(allWords[ext].tok) &&
            /^[A-Z]/.test(allWords[ext + 1].tok)
          ) {
            ext++;
          }
          if (allWords[ext].end <= 105) pick = ext;
          else while (pick > 4 && /^[A-Z]/.test(allWords[pick].tok)) pick--;
        }
        while (pick > 4 && SOCIAL_GLUE_RE.test(allWords[pick].tok.replace(/[^a-zA-Z]/g, ''))) {
          pick--;
        }
        splitAt = allWords[pick].end;
      }
    }
  }

  return { lead: text.slice(0, splitAt), rest: text.slice(splitAt) };
}

export function formatMergedHeading(title: string): string {
  const t = (title || '').trim();
  if (!t) return '';
  return /[.?!:…]["'”’)]?$/.test(t) ? t : `${t}.`;
}
