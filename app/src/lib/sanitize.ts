type DOMPurifyModule = typeof import('dompurify');

let domPurifyPromise: Promise<DOMPurifyModule['default']> | null = null;

function loadDOMPurify(): Promise<DOMPurifyModule['default']> {
  domPurifyPromise ??= import('dompurify').then((mod) => mod.default ?? (mod as unknown as DOMPurifyModule['default']));
  return domPurifyPromise;
}

export interface SafeHtmlOptions {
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
    KEEP_CONTENT: false,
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

export function cleanExcerpt(input: string): string {
  const stripped = String(input ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return decodeEntities(stripped);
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

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
