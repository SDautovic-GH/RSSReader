import { cleanAuthor, cleanExcerpt, decodeEntities, isSafeHttpUrl } from '../lib/sanitize';
import type { Feed, SocialParent, Story } from '../types';

export function isBlueskyFeed(url: string): boolean {
  const u = String(url || '').trim().toLowerCase();
  return u.startsWith('@') || u.includes('bsky.app') || u.includes('bsky.social');
}

export function isSocialStory(
  story: Pick<Story, 'feedUrl' | 'link' | 'category'>,
  feedCategory: string,
): boolean {
  return (
    isBlueskyFeed(story.feedUrl) ||
    isBlueskyFeed(story.link) ||
    /mastodon\.|\/@[^/]+\/\d+|threads\.net|micro\.blog/i.test(story.link || '') ||
    /fediverse|mastodon|bluesky|social/i.test(`${story.category || ''} ${feedCategory}`)
  );
}

function isNewsletterBridgeFeed(url: string): boolean {
  return String(url || '').toLowerCase().includes('today-newsletter-bridge');
}

export function isClientOnlyFeed(url: string): boolean {
  return isBlueskyFeed(url) || isNewsletterBridgeFeed(url);
}

function extractBlueskyActor(rawUrl: string): string | null {
  const raw = String(rawUrl || '').trim();
  if (!raw) return null;
  if (raw.startsWith('@')) {
    const clean = raw.slice(1).trim().replace(/^\/+/, '');
    if (!clean) return null;
    return clean.includes('.') ? clean : `${clean}.bsky.social`;
  }
  const match = raw.match(/bsky\.app\/profile\/([^/?#]+)/i);
  if (match?.[1]) return decodeURIComponent(match[1]);
  const bareHandle = raw.match(/^([a-zA-Z0-9._-]+\.bsky\.social)$/i);
  if (bareHandle?.[1]) return bareHandle[1];
  return null;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function linkifyBlueskyText(text: string, facets?: unknown[]): string {
  if (!text) return '';
  if (!Array.isArray(facets) || facets.length === 0) {
    return escapeHtml(text).replace(/\n/g, '<br>');
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const bytes = encoder.encode(text);

  type Span = { start: number; end: number; uri: string };
  const spans: Span[] = [];
  for (const facet of facets) {
    if (!facet || typeof facet !== 'object') continue;
    const f = facet as {
      index?: { byteStart?: number; byteEnd?: number };
      features?: Array<{ $type?: string; uri?: string }>;
    };
    const linkFeat = f.features?.find(
      (feat) => feat.$type === 'app.bsky.richtext.facet#link' && feat.uri && isSafeHttpUrl(feat.uri),
    );
    const start = f.index?.byteStart ?? -1;
    const end = f.index?.byteEnd ?? -1;
    if (linkFeat?.uri && start >= 0 && end > start && end <= bytes.length) {
      spans.push({ start, end, uri: linkFeat.uri });
    }
  }
  if (spans.length === 0) {
    return escapeHtml(text).replace(/\n/g, '<br>');
  }
  spans.sort((a, b) => a.start - b.start);

  let out = '';
  let cursor = 0;
  for (const s of spans) {
    if (s.start < cursor) continue;
    out += escapeHtml(decoder.decode(bytes.slice(cursor, s.start))).replace(/\n/g, '<br>');
    const label = escapeHtml(decoder.decode(bytes.slice(s.start, s.end)));
    out += `<a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    cursor = s.end;
  }
  out += escapeHtml(decoder.decode(bytes.slice(cursor))).replace(/\n/g, '<br>');
  return out;
}

interface BskyImage {
  thumb?: string;
  fullsize?: string;
  alt?: string;
}

interface BskyPost {
  uri?: string;
  author?: {
    did?: string;
    handle?: string;
    displayName?: string;
    avatar?: string;
  };
  record?: {
    text?: string;
    createdAt?: string;
    facets?: unknown[];
  };
  embed?: {
    $type?: string;
    images?: BskyImage[];
    external?: { uri?: string; title?: string; description?: string; thumb?: string };
    media?: { $type?: string; images?: BskyImage[]; external?: { uri?: string; title?: string; description?: string; thumb?: string } };
    record?: {
      $type?: string;
      author?: { handle?: string; displayName?: string; avatar?: string };
      value?: { text?: string };
      record?: {
        $type?: string;
        author?: { handle?: string; displayName?: string; avatar?: string };
        value?: { text?: string };
      };
    };
  };
}

interface BskyFeedItem {
  post?: BskyPost;
  reason?: { $type?: string; by?: { displayName?: string; handle?: string } };
  reply?: {
    parent?: {
      $type?: string;
      author?: { handle?: string; displayName?: string; avatar?: string };
      record?: { text?: string };
      value?: { text?: string };
    };
  };
}

function buildBlueskyHtml(item: BskyFeedItem): { html: string; image: string } {
  const post = item.post;
  if (!post) return { html: '', image: '' };
  const record = post.record || {};
  const parts: string[] = [];
  let image = '';

  if (item.reason?.$type === 'app.bsky.feed.defs#reasonRepost' && item.reason.by) {
    const by = item.reason.by.displayName || item.reason.by.handle || 'someone';
    parts.push(`<p><em>Reposted by ${escapeHtml(by)}</em></p>`);
  }

  if (record.text) {
    parts.push(`<p>${linkifyBlueskyText(record.text, record.facets)}</p>`);
  }

  const emb = post.embed;
  const images =
    emb?.$type === 'app.bsky.embed.images#view'
      ? emb.images
      : emb?.$type === 'app.bsky.embed.recordWithMedia#view' &&
          emb.media?.$type === 'app.bsky.embed.images#view'
        ? emb.media.images
        : undefined;

  if (Array.isArray(images) && images.length > 0) {
    for (const img of images) {
      const src = img.fullsize || img.thumb || '';
      if (!isSafeHttpUrl(src)) continue;
      if (!image) image = img.thumb && isSafeHttpUrl(img.thumb) ? img.thumb : src;
      parts.push(
        `<figure><img src="${escapeHtml(src)}" alt="${escapeHtml(img.alt || '')}" loading="lazy" referrerpolicy="no-referrer"></figure>`,
      );
    }
  }

  const ext =
    emb?.$type === 'app.bsky.embed.external#view'
      ? emb.external
      : emb?.$type === 'app.bsky.embed.recordWithMedia#view' &&
          emb.media?.$type === 'app.bsky.embed.external#view'
        ? emb.media.external
        : undefined;

  if (ext?.uri && isSafeHttpUrl(ext.uri)) {
    if (!image && ext.thumb && isSafeHttpUrl(ext.thumb)) image = ext.thumb;
    const label = escapeHtml(ext.title || ext.uri);
    const desc = ext.description ? `<p>${escapeHtml(ext.description)}</p>` : '';
    parts.push(
      `<blockquote><p><a href="${escapeHtml(ext.uri)}" target="_blank" rel="noopener noreferrer">${label}</a></p>${desc}</blockquote>`,
    );
  }

  const quoted = emb?.record?.record || emb?.record;
  if (
    quoted &&
    quoted.$type !== 'app.bsky.embed.record#viewNotFound' &&
    quoted.$type !== 'app.bsky.embed.record#viewBlocked'
  ) {
    const qText = (quoted.value?.text || '').trim();
    const qAuthor = quoted.author?.displayName || quoted.author?.handle || '';
    if (qText || qAuthor) {
      parts.push(
        `<blockquote><p><strong>${escapeHtml(qAuthor)}</strong></p>${qText ? `<p>${escapeHtml(qText)}</p>` : ''}</blockquote>`,
      );
    }
  }

  return { html: parts.join('\n'), image };
}

async function fetchBlueskyFeed(feed: Feed, limit = 20): Promise<Story[]> {
  const actor = extractBlueskyActor(feed.url);
  if (!actor) return [];

  const apiUrl = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(actor)}&limit=${limit}`;
  const res = await fetch(apiUrl, { cache: 'no-store', signal: AbortSignal.timeout(7000) });
  if (!res.ok) return [];
  const data = (await res.json()) as { feed?: BskyFeedItem[] };
  if (!Array.isArray(data?.feed)) return [];

  const now = Date.now();
  const seen = new Set<string>();
  const stories: Story[] = [];

  for (const item of data.feed) {
    const post = item.post;
    if (!post) continue;
    const rkey = post.uri?.split('/').pop();
    const handle = post.author?.handle;
    if (!rkey || !handle) continue;
    const link = `https://bsky.app/profile/${handle}/post/${rkey}`;
    if (seen.has(link)) continue;
    seen.add(link);

    const record = post.record || {};
    const text = (record.text || '').trim();
    const isRepost = item.reason?.$type === 'app.bsky.feed.defs#reasonRepost';
    const repostBy = isRepost
      ? (item.reason?.by?.displayName || item.reason?.by?.handle || feed.name || '').trim() ||
        undefined
      : undefined;

    let socialParent: SocialParent | undefined;
    const emb = post.embed;
    const quoted = emb?.record?.record || emb?.record;
    if (
      quoted &&
      quoted.$type !== 'app.bsky.embed.record#viewNotFound' &&
      quoted.$type !== 'app.bsky.embed.record#viewBlocked'
    ) {
      const qText = (quoted.value?.text || '').trim();
      const qAuthor = (quoted.author?.displayName || quoted.author?.handle || '').trim();
      const qHandle = (quoted.author?.handle || '').trim();
      const qAvatar = quoted.author?.avatar && isSafeHttpUrl(quoted.author.avatar)
        ? quoted.author.avatar
        : undefined;
      if (qText || qAuthor) {
        socialParent = {
          kind: 'quote',
          author: qAuthor || qHandle,
          handle: qHandle,
          avatar: qAvatar,
          text: qText,
        };
      }
    } else if (item.reply?.parent) {
      const p = item.reply.parent;
      const pText = (p.record?.text || p.value?.text || '').trim();
      const pAuthor = (p.author?.displayName || p.author?.handle || '').trim();
      const pHandle = (p.author?.handle || '').trim();
      const pAvatar = p.author?.avatar && isSafeHttpUrl(p.author.avatar)
        ? p.author.avatar
        : undefined;
      if (pText || pAuthor) {
        socialParent = {
          kind: 'reply',
          author: pAuthor || pHandle,
          handle: pHandle,
          avatar: pAvatar,
          text: pText,
        };
      }
    }

    const rawTitle = text || (isRepost ? '[Repost]' : '[Post]');
    const title = rawTitle.length > 120 ? `${rawTitle.slice(0, 119)}…` : rawTitle;
    const { html, image } = buildBlueskyHtml(item);
    const ts = record.createdAt ? Date.parse(record.createdAt) : now;
    const source = repostBy
      ? post.author?.displayName || (handle ? `@${handle}` : feed.name)
      : feed.name || `@${handle}`;

    stories.push({
      id: `bsky:${handle}:${rkey}`,
      link,
      title,
      source,
      feedUrl: feed.url,
      category: feed.category || 'Social',
      author: post.author?.displayName || handle,
      excerpt: text.slice(0, 1500),
      body: html,
      bodyExtracted: true,
      image,
      audioUrl: '',
      publishedAt: Number.isFinite(ts) ? ts : now,
      fetchedAt: now,
      repostBy,
      socialParent,
    });
  }

  return stories;
}

function getTagText(parent: Element, selectors: string[]): string {
  for (const sel of selectors) {
    const node = parent.querySelector(sel);
    if (node?.textContent?.trim()) return node.textContent.trim();
  }
  return '';
}

const NL_JUNK_IMG_RE =
  /track|pixel|open|beacon|spacer|1x1|blank|transparent|unsubscribe|avatar|icon|logo|favicon|badge|emoji|button|social|substack-app|publication-icon|user-profile|wordmark|masthead|brand|watermark|monogram|emblem|seal|restack/i;
const NL_CHROME_ANCESTOR_SEL =
  'header, footer, nav, [class*="header" i], [class*="footer" i], [class*="logo" i], [class*="icon" i], [class*="avatar" i], [class*="byline" i], [class*="author" i], [class*="publication" i], [class*="subscribe" i], [class*="ufi" i], [class*="promo" i], [class*="social" i], [class*="share" i], [class*="badge" i], [class*="button" i], [class*="masthead" i], [class*="wordmark" i], [class*="brand" i], [class*="preamble" i], [class*="preview" i]';
const NL_CONTENT_FIGURE_SEL =
  'figure, [class*="captioned-image" i], [class*="image2-inset" i], [class*="image-link" i]';
const NL_CDN_WIDTH_RE = /(?:^|[,/&?])(?:w|width)[_=:](\d+)/i;
const NL_CDN_HEIGHT_RE = /(?:^|[,/&?])(?:h|height)[_=:](\d+)/i;
const NL_FILENAME_DIM_RE = /_(\d{2,5})x(\d{2,5})\.(?:png|jpe?g|webp|gif)(?:[?#]|$)/i;
const NL_HOME_PATH_RE = /^\/(?:subscribe|about|archive|home)?\/?$/i;

function parseDimPx(val: string | null | undefined): number {
  if (!val) return 0;
  const m = String(val).match(/^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/i);
  return m ? parseFloat(m[1]) : 0;
}

function minPositive(a: number, b: number): number {
  if (a > 0 && b > 0) return Math.min(a, b);
  return a > 0 ? a : b;
}

function safeDecodeUrl(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function isHomepageLogoLink(img: Element): boolean {
  const anchor = img.closest('a[href]');
  if (!anchor) return false;
  const href = (anchor.getAttribute('href') || '').trim();
  if (!href || !isSafeHttpUrl(href)) return false;
  try {
    const parsed = new URL(href);
    return NL_HOME_PATH_RE.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function isJunkNewsletterImageUrl(url: string): boolean {
  const src = String(url || '').trim();
  if (!src || !isSafeHttpUrl(src)) return true;
  if (NL_JUNK_IMG_RE.test(src)) return true;

  const cdnW = Number(src.match(NL_CDN_WIDTH_RE)?.[1] || 0);
  const cdnH = Number(src.match(NL_CDN_HEIGHT_RE)?.[1] || 0);
  if (cdnW > 0 && cdnW < 200) return true;
  if (cdnH > 0 && cdnH < 120) return true;
  if (cdnW > 0 && cdnW <= 256 && cdnW === cdnH) return true;

  const decodedSrc = safeDecodeUrl(src);
  const fnMatch = decodedSrc.match(NL_FILENAME_DIM_RE);
  if (fnMatch) {
    const fnW = Number(fnMatch[1]);
    const fnH = Number(fnMatch[2]);
    if (fnW > 0 && fnH > 0) {
      if (fnW < 200 || fnH < 120) return true;
      const ratio = fnW / fnH;
      if (ratio > 2.8 || ratio < 0.35) return true;
      if (fnW === fnH && fnW <= 640 && /\.(?:png|webp)(?:[?#]|$)/i.test(decodedSrc)) {
        return true;
      }
    }
  }

  return false;
}

export function extractBestImageFromHtml(html: string): string {
  if (!html) return '';
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const imgs = Array.from(doc.querySelectorAll('img'));
    if (imgs.length === 0) return '';

    const firstProseEl = Array.from(doc.querySelectorAll('p, td')).find((el) => {
      if (el.tagName === 'TD' && el.querySelector('table')) return false;
      return (el.textContent || '').replace(/\s+/g, ' ').trim().length > 80;
    });

    let bestSrc = '';
    let bestScore = -1;

    for (const img of imgs) {
      const src = (img.getAttribute('src') || '').trim();
      if (!src || !isSafeHttpUrl(src)) continue;
      const meta = `${src} ${img.getAttribute('alt') || ''} ${img.getAttribute('class') || ''}`;
      if (NL_JUNK_IMG_RE.test(meta)) continue;

      const inFigure = Boolean(img.closest(NL_CONTENT_FIGURE_SEL));
      if (!inFigure && img.closest(NL_CHROME_ANCESTOR_SEL)) continue;
      if (!inFigure && isHomepageLogoLink(img)) continue;

      const style = img.getAttribute('style') || '';
      const styleW = parseDimPx(style.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i)?.[1]);
      const styleMaxW = parseDimPx(style.match(/(?:^|;)\s*max-width\s*:\s*([^;]+)/i)?.[1]);
      const styleH = parseDimPx(style.match(/(?:^|;)\s*height\s*:\s*([^;]+)/i)?.[1]);
      const styleMaxH = parseDimPx(style.match(/(?:^|;)\s*max-height\s*:\s*([^;]+)/i)?.[1]);
      const attrW = parseDimPx(img.getAttribute('width'));
      const attrH = parseDimPx(img.getAttribute('height'));
      const w = minPositive(minPositive(attrW, styleW), styleMaxW);
      const h = minPositive(minPositive(attrH, styleH), styleMaxH);
      if ((w > 0 && w < 180) || (h > 0 && h < 100)) continue;

      const cdnW = Number(src.match(NL_CDN_WIDTH_RE)?.[1] || 0);
      const cdnH = Number(src.match(NL_CDN_HEIGHT_RE)?.[1] || 0);
      if (cdnW > 0 && cdnW < 200) continue;
      if (cdnH > 0 && cdnH < 120) continue;
      if (cdnW > 0 && cdnW <= 256 && cdnW === cdnH) continue;

      const decodedSrc = safeDecodeUrl(src);
      const fnMatch = decodedSrc.match(NL_FILENAME_DIM_RE);
      const fnW = fnMatch ? Number(fnMatch[1]) : 0;
      const fnH = fnMatch ? Number(fnMatch[2]) : 0;
      if (fnW > 0 && fnH > 0) {
        if (fnW < 200 || fnH < 120) continue;
        const ratio = fnW / fnH;
        if (ratio > 2.8 || ratio < 0.35) continue;
        if (
          !inFigure &&
          fnW === fnH &&
          fnW <= 640 &&
          /\.(?:png|webp)(?:[?#]|$)/i.test(decodedSrc)
        ) {
          continue;
        }
      }

      const effW = Math.max(w, cdnW, fnW);
      const effH = Math.max(h, cdnH, fnH);
      const ratio = effW > 0 && effH > 0 ? effW / effH : 0;

      let score = 0;
      if (inFigure) score += 60;
      if (effW >= 600) score += 40;
      else if (effW >= 360) score += 20;
      if (ratio >= 0.55 && ratio <= 2.2 && (Math.abs(ratio - 1) > 0.05 || effW > 640)) {
        score += 15;
      }
      const afterProse =
        !firstProseEl || Boolean(firstProseEl.compareDocumentPosition(img) & 4);
      if (afterProse || (inFigure && effW > 0 && effH > 0 && Math.abs(effW - effH) > 40)) {
        score += 10;
      }

      if (score > bestScore) {
        bestScore = score;
        bestSrc = src;
      }
    }
    return bestSrc;
  } catch {
    // Ignore malformed newsletter HTML.
  }
  return '';
}

export function cleanNewsletterExcerpt(raw: string, title?: string): string {
  let text = cleanExcerpt(raw)
    .replace(/\bView this post on the web at\s+https?:\/\/\S+\s*/gi, '')
    .replace(/^(?:Forwarded this email\?\s*Subscribe here for more\s*)/i, '')
    .replace(/^(?:Read in app|Open in app|View in browser|Open online)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const norm = (title || '').replace(/\s+/g, ' ').trim();
  if (norm && text.toLowerCase().startsWith(norm.toLowerCase())) {
    const rest = text.slice(norm.length).replace(/^[\s.:—–-]+/, '').trim();
    if (rest) text = rest;
  }
  return text;
}

async function fetchNewsletterFeed(feed: Feed): Promise<Story[]> {
  if (!isSafeHttpUrl(feed.url)) return [];
  const res = await fetch(feed.url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!res.ok) return [];
  const xml = await res.text();
  if (!xml) return [];

  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) return [];

  const now = Date.now();
  const stories: Story[] = [];
  const items = Array.from(doc.querySelectorAll('item'));
  for (const item of items) {
    const link = getTagText(item, ['link', 'guid']);
    if (!link || !isSafeHttpUrl(link)) continue;
    const rawTitle = getTagText(item, ['title']) || 'Newsletter';
    const rawDate = getTagText(item, ['pubDate', 'published', 'updated']);
    const parsedTs = rawDate ? Date.parse(rawDate) : now;
    const author = cleanAuthor(getTagText(item, ['author', 'dc\\:creator', 'creator']));
    const encodedNode =
      item.getElementsByTagName('content:encoded')[0] ||
      item.getElementsByTagNameNS('*', 'encoded')[0];
    const desc = getTagText(item, ['description', 'summary']);
    const body = encodedNode?.textContent?.trim() || desc;
    const image = extractBestImageFromHtml(body);

    stories.push({
      id: `nl:${link}`,
      link,
      title: decodeEntities(rawTitle),
      source: feed.name || 'Newsletters',
      feedUrl: feed.url,
      category: feed.category || 'Newsletters',
      author,
      excerpt: cleanNewsletterExcerpt(desc || body, decodeEntities(rawTitle)).slice(0, 600),
      body,
      bodyExtracted: true,
      image,
      audioUrl: '',
      publishedAt: Number.isFinite(parsedTs) ? parsedTs : now,
      fetchedAt: now,
    });
  }

  return stories;
}

/**
 * Fetches all client-only feeds (Bluesky & Newsletter Bridge) with bounded concurrency.
 * Never throws on individual feed failures so one dead account cannot block Today.
 */
export async function fetchAllClientFeeds(feeds: Feed[]): Promise<Story[]> {
  const targets = feeds.filter((f) => isClientOnlyFeed(f.url));
  if (targets.length === 0) return [];

  const results: Story[] = [];
  const concurrency = 4;
  let index = 0;

  async function worker(): Promise<void> {
    while (index < targets.length) {
      const feed = targets[index++];
      try {
        const items = isBlueskyFeed(feed.url)
          ? await fetchBlueskyFeed(feed, 20)
          : await fetchNewsletterFeed(feed);
        results.push(...items);
      } catch (err) {
        console.warn('[clientFeeds]', feed.url, err instanceof Error ? err.message : err);
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, targets.length) }, () => worker());
  await Promise.allSettled(workers);
  return results;
}
