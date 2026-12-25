import { getHostname, isSafeHttpUrl } from './sanitize';
import type { Feed } from '../types';

export function feedDocIdFromUrl(url: string): string {
  return String(url || '')
    .replace(/[^a-zA-Z0-9]/g, '_')
    .substring(0, 100);
}

/**
 * Normalizes user-entered feed shortcuts (`@handle`, `substack:name`, `medium:user`,
 * `youtube:channel_id`, bare domains) into canonical URLs compatible with Build 804.
 */
export function normalizeFeedInput(raw: string): { url: string; suggestedTitle: string } {
  const input = String(raw || '').trim();
  if (!input) return { url: '', suggestedTitle: '' };

  if (input.startsWith('@')) {
    const clean = input.slice(1).trim().replace(/^\/+/, '');
    if (!clean) return { url: '', suggestedTitle: '' };
    const handle = clean.includes('.') ? clean : `${clean}.bsky.social`;
    return { url: `https://bsky.app/profile/${handle}`, suggestedTitle: `@${handle}` };
  }

  const substackMatch = input.match(/^substack:([a-zA-Z0-9-]+)$/i);
  if (substackMatch) {
    const sub = substackMatch[1];
    return { url: `https://${sub}.substack.com/feed`, suggestedTitle: sub };
  }

  const mediumMatch = input.match(/^medium:@?([a-zA-Z0-9._-]+)$/i);
  if (mediumMatch) {
    const user = mediumMatch[1];
    return { url: `https://medium.com/feed/@${user}`, suggestedTitle: user };
  }

  const ytMatch = input.match(/^youtube:([a-zA-Z0-9_-]+)$/i);
  if (ytMatch) {
    const channelId = ytMatch[1];
    return {
      url: `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`,
      suggestedTitle: channelId,
    };
  }

  const bskyProfileMatch = input.match(/bsky\.app\/profile\/([^/?#]+)/i);
  if (bskyProfileMatch) {
    const actor = bskyProfileMatch[1];
    const url = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    return { url, suggestedTitle: actor.startsWith('did:') ? actor : `@${actor}` };
  }

  const candidate = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  if (!isSafeHttpUrl(candidate)) return { url: '', suggestedTitle: '' };
  return { url: candidate, suggestedTitle: getHostname(candidate) };
}

const DIRECT_FEED_URL_RE =
  /\.xml(?:$|\?)|\.rss(?:$|\?)|\.atom(?:$|\?)|\/feed\/?(?:$|\?)|\/rss\/?(?:$|\?)|\/feeds\/videos\.xml|bsky\.app|today-newsletter-bridge/i;
const FEED_XML_SNIFF_RE = /<(?:rss|feed|rdf:RDF)\b/i;
const GENERIC_FEED_TITLE_RE = /^(?:rss|rss\s*2\.0|rss\s*feed|atom|atom\s*feed|feed|xml|news\s*feed|subscribe)$/i;

const AUTODISCOVERY_PROXIES = [
  (target: string) => `https://still-shadow-1ebe.sdfyix.workers.dev/?url=${encodeURIComponent(target)}`,
  (target: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`,
];

async function fetchTextViaProxy(targetUrl: string): Promise<string | null> {
  for (const buildProxy of AUTODISCOVERY_PROXIES) {
    try {
      const res = await fetch(buildProxy(targetUrl), {
        cache: 'no-store',
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (text && text.trim().length > 0) return text;
    } catch {
      // Try next proxy fallback.
    }
  }
  return null;
}

function extractXmlFeedTitle(xml: string): string | undefined {
  const match = xml.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
  const raw = match?.[1]?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return raw || undefined;
}

function cleanPageTitle(raw: string): string | undefined {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return undefined;
  const primary = cleaned.split(/\s+[|—–]\s+/)[0]?.trim() || cleaned;
  return primary.length <= 80 ? primary : primary.slice(0, 80).trim();
}

/**
 * Discovers an RSS/Atom feed URL (and optional title) from a bare website URL.
 * Runs only once on Add Feed submission; returns null on failure so caller can fall back cleanly.
 */
export async function discoverWebsiteFeed(
  rawUrl: string,
): Promise<{ url: string; title?: string } | null> {
  if (!isSafeHttpUrl(rawUrl) || DIRECT_FEED_URL_RE.test(rawUrl)) return null;

  const body = await fetchTextViaProxy(rawUrl);
  if (body) {
    if (FEED_XML_SNIFF_RE.test(body.slice(0, 1500))) {
      return { url: rawUrl, title: extractXmlFeedTitle(body) };
    }

    try {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      const pageTitle = cleanPageTitle(doc.querySelector('title')?.textContent || '');
      const links = Array.from(doc.querySelectorAll('link[rel]')).filter((el) => {
        const rel = (el.getAttribute('rel') || '').toLowerCase().split(/\s+/);
        if (!rel.includes('alternate')) return false;
        const type = (el.getAttribute('type') || '').toLowerCase();
        return (
          type.includes('rss+xml') ||
          type.includes('atom+xml') ||
          type === 'application/xml' ||
          type === 'text/xml'
        );
      });

      links.sort((a, b) => {
        const score = (el: Element) => {
          const t = (el.getAttribute('type') || '').toLowerCase();
          if (t.includes('rss+xml')) return 0;
          if (t.includes('atom+xml')) return 1;
          return 2;
        };
        return score(a) - score(b);
      });

      for (const link of links) {
        const href = (link.getAttribute('href') || '').trim();
        if (!href) continue;
        try {
          const resolved = new URL(href, rawUrl).href;
          if (!isSafeHttpUrl(resolved)) continue;
          const linkTitle = (link.getAttribute('title') || '').trim();
          const title =
            linkTitle && !GENERIC_FEED_TITLE_RE.test(linkTitle) ? linkTitle : pageTitle;
          return { url: resolved, title };
        } catch {
          // Ignore malformed href.
        }
      }
    } catch {
      // Fall through to common feed paths.
    }
  }

  try {
    const origin = new URL(rawUrl).origin;
    for (const path of ['/feed', '/rss.xml']) {
      const candidate = `${origin}${path}`;
      const xml = await fetchTextViaProxy(candidate);
      if (xml && FEED_XML_SNIFF_RE.test(xml.slice(0, 1500))) {
        return { url: candidate, title: extractXmlFeedTitle(xml) };
      }
    }
  } catch {
    // Ignore invalid URL.
  }

  return null;
}

function escapeXmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function exportFeedsToOpml(feeds: Feed[]): string {
  const groups = new Map<string, Feed[]>();
  for (const f of feeds) {
    const cat = (f.category || 'General').trim() || 'General';
    const list = groups.get(cat) ?? [];
    list.push(f);
    groups.set(cat, list);
  }

  let opml = '<?xml version="1.0" encoding="UTF-8"?>\n<opml version="1.0">\n<head><title>Brief Subscriptions</title></head>\n<body>\n';
  for (const [cat, list] of groups) {
    const escapedCat = escapeXmlAttr(cat);
    opml += `  <outline text="${escapedCat}" title="${escapedCat}">\n`;
    for (const f of list) {
      const title = escapeXmlAttr(f.name || f.title || f.url);
      const xmlUrl = escapeXmlAttr(f.url);
      opml += `    <outline type="rss" text="${title}" title="${title}" xmlUrl="${xmlUrl}" />\n`;
    }
    opml += '  </outline>\n';
  }
  opml += '</body>\n</opml>\n';
  return opml;
}

export function parseOpmlFeeds(
  xmlText: string,
): Array<{ url: string; name: string; category: string }> {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (doc.querySelector('parsererror')) return [];
  const results: Array<{ url: string; name: string; category: string }> = [];
  const seen = new Set<string>();

  const outlines = doc.querySelectorAll('outline[xmlUrl], outline[xmlurl]');
  outlines.forEach((node) => {
    const url = (node.getAttribute('xmlUrl') || node.getAttribute('xmlurl') || '').trim();
    if (!url || seen.has(url)) return;
    if (!isSafeHttpUrl(url) && !url.startsWith('@')) return;
    seen.add(url);
    const parent = node.parentElement;
    const category =
      parent && parent.tagName.toLowerCase() === 'outline'
        ? (parent.getAttribute('title') || parent.getAttribute('text') || 'General').trim()
        : 'General';
    const name = (
      node.getAttribute('title') ||
      node.getAttribute('text') ||
      getHostname(url) ||
      url
    ).trim();
    results.push({ url, name, category: category || 'General' });
  });

  return results;
}
