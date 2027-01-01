import crypto from 'node:crypto';

export const AUDIO_EXT_RE = /\.(?:mp3|m4a|ogg|opus|aac|wav)(?:[?#]|$)/i;
export const BLOCKED_HOST_RE =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[::1\]|.*\.local$|.*\.internal$)/i;

export function isSafeHttpUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (BLOCKED_HOST_RE.test(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function absolutizeUrls(root, baseUrl) {
  for (const el of root.querySelectorAll('[src], [href], [data-src]')) {
    for (const attr of ['src', 'href', 'data-src']) {
      const val = el.getAttribute(attr);
      if (!val || /^(?:https?:|mailto:|tel:|#|data:)/i.test(val)) continue;
      try {
        const abs = new URL(val, baseUrl).href;
        if (/^https?:\/\//i.test(abs)) el.setAttribute(attr, abs);
      } catch {
        // Ignore malformed relative URLs
      }
    }
  }
}

const NAMED_ENTITIES = {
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

export function decodeHtmlEntities(str) {
  let out = String(str || '');
  if (!out.includes('&')) return out;
  for (let i = 0; i < 2; i++) {
    const next = out.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code) => {
      if (code[0] === '#') {
        const cp =
          code[1] === 'x' || code[1] === 'X'
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff) {
          return cp === 160 ? ' ' : String.fromCodePoint(cp);
        }
        return m;
      }
      const named = NAMED_ENTITIES[code.toLowerCase()];
      return named !== undefined ? named : m;
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

const INVISIBLE_CHARS_RE = /[\u00ad\u034f\u061c\u200b-\u200f\u2060\ufeff]+/g;

export function stripTags(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '))
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function storyIdFromLink(link) {
  return crypto.createHash('sha256').update(String(link)).digest('hex').slice(0, 24);
}

export function textOf(val) {
  if (val == null) return '';
  if (typeof val === 'string' || typeof val === 'number') return String(val);
  if (typeof val === 'object') return String(val['#text'] ?? val['__cdata'] ?? '');
  return '';
}

export function parseItunesDuration(raw) {
  const s = textOf(raw).trim();
  if (!s) return 0;
  if (/^\d+(?:\.\d+)?$/.test(s)) return Math.round(parseFloat(s));
  const parts = s.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

export function currentMonthUtc() {
  return new Date().toISOString().slice(0, 7);
}

export function xmlEsc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function formatItunesDuration(sec) {
  const total = Math.max(0, Math.round(Number(sec) || 0));
  if (!total) return '00:00';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
