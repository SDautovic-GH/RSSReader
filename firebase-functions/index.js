import crypto from 'node:crypto';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
import { XMLParser } from 'fast-xml-parser';

initializeApp();
const db = getFirestore();

const APP_ID = 'rss-reader-fyi';
const BLOCKED_HOST_RE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[::1\]|.*\.local$|.*\.internal$)/i;
const OG_JUNK_RE = /logo|sprite|default|placeholder|avatar|blank|fallback|site_upload|banner|missing/i;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const xmlParser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: true,
    parseTagValue: false,
});

function isSafeHttpUrl(raw) {
    try {
        const u = new URL(raw);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
        if (BLOCKED_HOST_RE.test(u.hostname)) return false;
        return true;
    } catch {
        return false;
    }
}

function absolutizeUrls(root, baseUrl) {
    for (const el of root.querySelectorAll('[src], [href], [data-src]')) {
        for (const attr of ['src', 'href', 'data-src']) {
            const val = el.getAttribute(attr);
            if (!val || /^(?:https?:|mailto:|tel:|#|data:)/i.test(val)) continue;
            try {
                const abs = new URL(val, baseUrl).href;
                if (/^https?:\/\//i.test(abs)) el.setAttribute(attr, abs);
            } catch {}
        }
    }
}

const NAMED_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201C', rdquo: '\u201D',
    ndash: '\u2013', mdash: '\u2014', hellip: '\u2026',
};

function decodeHtmlEntities(str) {
    let out = String(str || '');
    if (!out.includes('&')) return out;
    for (let i = 0; i < 2; i++) {
        const next = out.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code) => {
            if (code[0] === '#') {
                const cp = (code[1] === 'x' || code[1] === 'X')
                    ? parseInt(code.slice(2), 16)
                    : parseInt(code.slice(1), 10);
                if (Number.isFinite(cp) && cp > 0 && cp <= 0x10FFFF) {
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

function stripTags(html) {
    return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function storyIdFromLink(link) {
    return crypto.createHash('sha256').update(String(link)).digest('hex').slice(0, 24);
}

const PRE_READABILITY_CHROME_SELECTORS = [
    // Ads & placements
    'ins.adsbygoogle', '[data-ad-client]', '[data-ad-slot]', '[class*="adsbygoogle" i]',
    '[class*="MobileAdhesion" i]', '[class*="adhesion" i]', '[data-module="mps-slot"]',
    '[class*="ad-slot" i]', '[class*="ad-container" i]', '[class*="advertisement" i]',
    '[class*="sponsor-wrap" i]', '[id*="ad-slot" i]', '[id*="advertisement" i]',
    // Promos, Google Preferred Source, subscribe & newsletter CTAs
    '[class*="googlePreferredSource" i]', '[class*="google-news" i]', '[class*="googleNews" i]',
    '[id*="google-news" i]', '[data-module="GooglePreferredSource"]',
    '[class*="app-promo" i]', '[class*="app-banner" i]', '[class*="smart-banner" i]',
    '[class*="newsletter-signup" i]', '[class*="email-signup" i]', '[class*="newsletter-promo" i]',
    '[class*="newsletter-box" i]', '[class*="newsletter-cta" i]', '[class*="newsletter-form" i]',
    '[class*="subscribe-box" i]', '[class*="subscribe-card" i]',
    '[class*="subscription-widget" i]', '[class*="subscribe-widget" i]',
    // Recirculation, related links, breadcrumbs & comments
    '[class*="inline-recirc" i]', '[class*="article-recirc" i]', '[class*="related-content" i]',
    '[class*="related-stories" i]', '[class*="trending-articles" i]', '[class*="more-stories" i]',
    '[data-module*="Recirc" i]', '[class*="breadcrumb" i]', '.comments', '#comments',
    // Share bars & non-prose scoreboards (never targets Gamestrip__ContentOffset)
    '.HighlightShare-hidden', '[class*="HighlightShare" i]', '[class*="social-share" i]',
    '[class*="share-tools" i]', '[class*="share-bar" i]', '[class*="share-buttons" i]',
    '[class*="article-sharing" i]', '[class*="article-share" i]', '[class*="shareBox" i]',
    '.Share', '[class*="Share__"]', '[class*="Gamestrip__StickyContainer"]',
    // Redundant in-body metadata bars that duplicate Reader's header
    '.news_info', '.news_gallery', '.dcfp', 'ul.info',
    '.post-meta', '.entry-meta', '.article-meta', '.story-meta',
    '.post-info', '.entry-info',
].join(', ');

// Convert lazy JS-only video placeholders (e.g. <div data-src="https://youtube.com/embed/..."> or Instagram Reels)
// before Readability runs: YouTube/Vimeo become playable <iframe>s; social video embeds become clean 1-tap links.
function upgradeLazyVideoEmbeds(document, baseUrl) {
    const YT_RE = /(?:youtube\.com\/(?:embed\/|watch\?v=|shorts\/)|youtube-nocookie\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/i;
    const VIMEO_RE = /(?:player\.)?vimeo\.com\/(?:video\/)?(\d{6,})/i;
    const SOCIAL_VIDEO_HOSTS = [
        { re: /(?:^|\.)instagram\.com$/i, label: 'Instagram' },
        { re: /(?:^|\.)tiktok\.com$/i, label: 'TikTok' },
        { re: /(?:^|\.)(?:x|twitter)\.com$/i, label: 'X' },
        { re: /(?:^|\.)(?:facebook|fb)\.com$/i, label: 'Facebook' },
    ];
    try {
        document.querySelectorAll('[data-src], [data-embed-url]').forEach((el) => {
            const tag = (el.tagName || '').toUpperCase();
            if (tag === 'IMG' || tag === 'SOURCE' || tag === 'SCRIPT' || tag === 'LINK' || tag === 'IFRAME') return;
            if ((el.textContent || '').trim().length > 160) return; // never replace prose containers
            const raw = (el.getAttribute('data-src') || el.getAttribute('data-embed-url') || '').trim();
            if (!raw || /^(?:javascript|data):/i.test(raw)) return;
            let url;
            try { url = new URL(raw, baseUrl); } catch { return; }
            if (!/^https?:$/i.test(url.protocol)) return;

            const href = url.href;
            const yt = href.match(YT_RE);
            if (yt) {
                const iframe = document.createElement('iframe');
                iframe.setAttribute('src', `https://www.youtube-nocookie.com/embed/${yt[1]}`);
                iframe.setAttribute('frameborder', '0');
                iframe.setAttribute('allowfullscreen', '');
                iframe.setAttribute('loading', 'lazy');
                el.replaceWith(iframe);
                return;
            }
            const vm = href.match(VIMEO_RE);
            if (vm) {
                const iframe = document.createElement('iframe');
                iframe.setAttribute('src', `https://player.vimeo.com/video/${vm[1]}`);
                iframe.setAttribute('frameborder', '0');
                iframe.setAttribute('allowfullscreen', '');
                iframe.setAttribute('loading', 'lazy');
                el.replaceWith(iframe);
                return;
            }
            const social = SOCIAL_VIDEO_HOSTS.find((h) => h.re.test(url.hostname));
            if (social) {
                const cleanUrl = href.replace(/\/embed(?:\/captioned)?\/?$/i, '/');
                const p = document.createElement('p');
                const a = document.createElement('a');
                a.setAttribute('href', cleanUrl);
                a.setAttribute('target', '_blank');
                a.setAttribute('rel', 'noopener noreferrer');
                a.textContent = `▶ Watch video on ${social.label} →`;
                p.appendChild(a);
                el.replaceWith(p);
            }
        });
    } catch {}
}

// Promote lazy-loaded <img data-src / data-lazy-src / data-original> into src before Readability runs,
// so Readability doesn't discard valid photos that only had a blank/placeholder src.
const LAZY_IMG_ATTRS = ['data-original', 'data-lazy-src', 'data-src', 'data-hi-res-src', 'data-echo', 'data-lazy', 'data-image'];
function promoteLazyImages(document, baseUrl) {
    const isPlaceholder = (s) => {
        const v = (s || '').trim();
        if (!v) return true;
        if (/^data:/i.test(v)) return v.length < 512;
        return /(?:blank|spacer|placeholder|transparent|pixel|1x1)\.(?:gif|png)(?:[?#]|$)/i.test(v);
    };
    try {
        document.querySelectorAll('img').forEach((img) => {
            if (!isPlaceholder(img.getAttribute('src'))) return;
            for (const attr of LAZY_IMG_ATTRS) {
                const raw = (img.getAttribute(attr) || '').trim();
                if (!raw || isPlaceholder(raw)) continue;
                try {
                    const abs = new URL(raw, baseUrl).href;
                    if (/^https?:\/\//i.test(abs)) {
                        img.setAttribute('src', abs);
                        return;
                    }
                } catch {}
            }
        });
    } catch {}
}

// Recover client-side React inline image embeds (e.g. CNBC's .InlineImage-imageEmbed) where the HTML
// only ships an empty placeholder + caption + numeric asset ID and expects JS to inject the <img>.
function bridgeInlineImageEmbeds(document, rawHtml, ogImage) {
    try {
        let usedOgFallback = false;
        document.querySelectorAll('.InlineImage-imageEmbed, [class*="InlineImage-imageEmbed"]').forEach((embed) => {
            if (embed.querySelector('img')) return;
            const m = (embed.getAttribute('id') || '').match(/(\d{6,})/);
            const imgId = m ? m[1] : null;
            const capEl = embed.querySelector('.InlineImage-imageEmbedCaption, [class*="imageEmbedCaption"]');
            const credEl = embed.querySelector('.InlineImage-imageEmbedCredit, [class*="imageEmbedCredit"]');
            const captionText = capEl ? (capEl.textContent || '').trim() : '';
            const creditText = credEl ? (credEl.textContent || '').trim() : '';

            let foundUrl = null;
            if (imgId) {
                if (ogImage && ogImage.includes(imgId)) {
                    foundUrl = ogImage;
                } else if (rawHtml) {
                    const match = rawHtml.match(new RegExp('https?:\\\\?/\\\\?/[^"\'\\s<>]+' + imgId + '[^"\'\\s<>]*', 'i'));
                    if (match) {
                        foundUrl = match[0].replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/gi, '&');
                    }
                }
            }
            if (!foundUrl && ogImage && !usedOgFallback) {
                foundUrl = ogImage;
                usedOgFallback = true;
            }

            if (foundUrl && /^https?:\/\//i.test(foundUrl)) {
                const fig = document.createElement('figure');
                const img = document.createElement('img');
                img.setAttribute('src', foundUrl);
                img.setAttribute('alt', captionText);
                fig.appendChild(img);
                if (captionText || creditText) {
                    const figCap = document.createElement('figcaption');
                    figCap.textContent = creditText && captionText
                        ? `${captionText} ${creditText}`
                        : (captionText || creditText);
                    fig.appendChild(figCap);
                }
                embed.replaceWith(fig);
            } else {
                // Never leave an orphaned caption floating without its photo
                embed.remove();
            }
        });
    } catch {}
}

// Conservative pre-Readability cleanup while class/id attributes are still intact.
// Safety guards ensure we never strip main article containers, long prose, or real photos.
function preCleanDocument(document, baseUrl, rawHtml, ogImage) {
    try {
        promoteLazyImages(document, baseUrl);
        bridgeInlineImageEmbeds(document, rawHtml, ogImage);
        upgradeLazyVideoEmbeds(document, baseUrl);
        document.querySelectorAll(PRE_READABILITY_CHROME_SELECTORS).forEach((el) => {
            const tag = (el.tagName || '').toUpperCase();
            if (tag === 'BODY' || tag === 'MAIN' || tag === 'ARTICLE' || el.getAttribute('role') === 'main') return;
            const textLen = (el.textContent || '').trim().length;
            const pCount = el.querySelectorAll('p').length;
            // Never strip containers holding real article prose
            if (textLen > 450 || (pCount > 2 && textLen > 200)) return;
            el.remove();
        });
        // Strip empty aspect-ratio image placeholders with no real media inside
        document.querySelectorAll('[style*="padding-bottom"]').forEach((el) => {
            const style = el.getAttribute('style') || '';
            const m = style.match(/padding-bottom\s*:\s*(\d+(?:\.\d+)?)\s*%/i);
            if (!m || parseFloat(m[1]) < 10) return;
            if (el.querySelector('img, video, iframe, picture source')) return;
            el.remove();
        });
    } catch {}
}

async function extractArticleHtml(targetUrl, timeoutMs = 9000) {
    const t0 = Date.now();
    const upstream = await fetch(targetUrl, {
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
            'User-Agent': UA,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
        },
    });
    if (!upstream.ok) return { ok: false, status: 502, error: `Upstream HTTP ${upstream.status}`, ms: Date.now() - t0 };

    const html = await upstream.text();
    if (!html || html.length < 500) {
        return { ok: false, status: 502, error: 'Upstream returned empty/blocked body', ms: Date.now() - t0 };
    }

    const finalUrl = upstream.url || targetUrl;
    const { document } = parseHTML(html);

    let ogImage = '';
    try {
        const metaSels = [
            'meta[property="og:image:secure_url"]',
            'meta[property="og:image:url"]',
            'meta[property="og:image"]',
            'meta[name="og:image"]',
            'meta[name="twitter:image"]',
        ];
        for (const sel of metaSels) {
            const c = document.querySelector(sel)?.getAttribute('content')?.trim();
            if (c && !OG_JUNK_RE.test(c)) {
                const abs = new URL(c, finalUrl).href;
                if (/^https?:\/\//i.test(abs)) {
                    ogImage = abs;
                    break;
                }
            }
        }
    } catch {}

    absolutizeUrls(document, finalUrl);
    preCleanDocument(document, finalUrl, html, ogImage);

    const reader = new Readability(document, { charThreshold: 120 });
    const parsed = reader.parse();
    if (!parsed || !parsed.content) {
        return { ok: false, status: 422, error: 'Readability could not extract article', ms: Date.now() - t0 };
    }

    const wordCount = (parsed.textContent || '').trim().split(/\s+/).filter(Boolean).length;
    return {
        ok: true,
        title: parsed.title || '',
        byline: parsed.byline || '',
        content: parsed.content,
        wordCount,
        ogImage,
        ms: Date.now() - t0,
    };
}

// Phase 1: On-demand server-side Readability extractor (Tier B)
export const extractArticle = onRequest(
    {
        region: 'us-central1',
        memory: '512MiB',
        timeoutSeconds: 15,
        minInstances: 0,
        maxInstances: 2,
        cors: true,
    },
    async (req, res) => {
        if (req.method !== 'POST' && req.method !== 'GET') {
            res.status(405).json({ ok: false, error: 'Method not allowed' });
            return;
        }

        const authHeader = req.get('Authorization') || '';
        const match = authHeader.match(/^Bearer\s+(.+)$/i);
        if (!match) {
            res.status(401).json({ ok: false, error: 'Missing Authorization token' });
            return;
        }
        try {
            await getAuth().verifyIdToken(match[1]);
        } catch {
            res.status(401).json({ ok: false, error: 'Invalid Authorization token' });
            return;
        }

        const targetUrl = String(req.method === 'POST' ? (req.body?.url || '') : (req.query?.url || '')).trim();
        if (!isSafeHttpUrl(targetUrl)) {
            res.status(400).json({ ok: false, error: 'Invalid or disallowed URL' });
            return;
        }

        try {
            const result = await extractArticleHtml(targetUrl, 9000);
            if (!result.ok) {
                res.status(result.status || 502).json({ ok: false, error: result.error, ms: result.ms });
                return;
            }
            res.set('Cache-Control', 'private, max-age=300');
            res.json(result);
        } catch (err) {
            res.status(502).json({ ok: false, error: err?.name || String(err) });
        }
    }
);

function textOf(val) {
    if (val == null) return '';
    if (typeof val === 'string' || typeof val === 'number') return String(val);
    if (typeof val === 'object') return String(val['#text'] ?? val['__cdata'] ?? '');
    return '';
}

function parseFeedXml(xmlText, feed) {
    const doc = xmlParser.parse(xmlText);
    const items = [];
    const now = Date.now();
    const cutoff = now - 72 * 3600 * 1000;

    // RSS 2.0 / RDF
    const rssItems = doc?.rss?.channel?.item || doc?.['rdf:RDF']?.item;
    if (rssItems) {
        const arr = Array.isArray(rssItems) ? rssItems : [rssItems];
        for (const it of arr.slice(0, 15)) {
            const link = textOf(it.link || it.guid).trim();
            if (!isSafeHttpUrl(link)) continue;
            const pubRaw = textOf(it.pubDate || it['dc:date']);
            const publishedAt = pubRaw ? Date.parse(pubRaw) || now : now;
            if (publishedAt < cutoff) continue;
            const body = textOf(it['content:encoded'] || it.description);
            const excerpt = stripTags(textOf(it.description) || body).slice(0, 320);
            let image = '';
            const pickMediaUrl = (node) => {
                const list = Array.isArray(node) ? node : (node ? [node] : []);
                let best = '', bestW = -1;
                for (const m of list) {
                    const u = m?.['@_url'];
                    if (!u || !isSafeHttpUrl(u) || OG_JUNK_RE.test(u) || /\/tracking\/|rss-pixel|\/pixel\.(png|gif|jpg|webp)/i.test(u)) continue;
                    const type = String(m?.['@_type'] || '').toLowerCase();
                    if (type && !type.startsWith('image/')) continue;
                    const w = parseInt(m?.['@_width'] || '0', 10) || 0;
                    if (!best || w > bestW) { best = u; bestW = w; }
                }
                return best;
            };
            image = pickMediaUrl(it['media:content'])
                || pickMediaUrl(it['media:group']?.['media:content'])
                || pickMediaUrl(it.enclosure)
                || pickMediaUrl(it['media:thumbnail'])
                || pickMediaUrl(it['media:group']?.['media:thumbnail']);
            if (!image) {
                const imgRe = /<img[^>]+src=["'](https?:\/\/[^"']+)["']/gi;
                let imgM;
                while ((imgM = imgRe.exec(body)) !== null) {
                    const u = imgM[1];
                    if (isSafeHttpUrl(u) && !OG_JUNK_RE.test(u) && !/\/tracking\/|rss-pixel|\/pixel\.(png|gif|jpg|webp)/i.test(u)) {
                        image = u;
                        break;
                    }
                }
            }
            items.push({
                id: storyIdFromLink(link),
                link,
                title: stripTags(textOf(it.title)) || 'Untitled',
                source: feed.name || 'Feed',
                feedUrl: feed.url,
                category: feed.category || 'Uncategorized',
                author: stripTags(textOf(it['dc:creator'] || it.author)),
                excerpt,
                body,
                image,
                publishedAt,
            });
        }
        return items;
    }

    // Atom (including YouTube)
    const atomEntries = doc?.feed?.entry;
    if (atomEntries) {
        const arr = Array.isArray(atomEntries) ? atomEntries : [atomEntries];
        for (const en of arr.slice(0, 15)) {
            let link = '';
            if (Array.isArray(en.link)) {
                const alt = en.link.find(l => l['@_rel'] === 'alternate' || !l['@_rel']);
                link = String(alt?.['@_href'] || en.link[0]?.['@_href'] || '').trim();
            } else if (en.link && typeof en.link === 'object') {
                link = String(en.link['@_href'] || '').trim();
            } else {
                link = textOf(en.link).trim();
            }
            if (!isSafeHttpUrl(link)) continue;
            const pubRaw = textOf(en.published || en.updated);
            const publishedAt = pubRaw ? Date.parse(pubRaw) || now : now;
            if (publishedAt < cutoff) continue;
            const body = textOf(en.content || en.summary || en['media:group']?.['media:description']);
            const excerpt = stripTags(textOf(en.summary) || body).slice(0, 320);
            const thumb = en['media:group']?.['media:thumbnail']?.['@_url'] || en['media:thumbnail']?.['@_url'] || '';
            items.push({
                id: storyIdFromLink(link),
                link,
                title: stripTags(textOf(en.title)) || 'Untitled',
                source: feed.name || 'Feed',
                feedUrl: feed.url,
                category: feed.category || 'Uncategorized',
                author: stripTags(textOf(en.author?.name || en.author)),
                excerpt,
                body,
                image: isSafeHttpUrl(thumb) ? thumb : '',
                publishedAt,
            });
        }
    }
    return items;
}

function isClientOnlyFeed(url) {
    const u = String(url || '').toLowerCase();
    return u.includes('bsky.app') || u.includes('bsky.social') || u.includes('today-newsletter-bridge') || u.startsWith('@');
}

// Phase 2: Scheduled 15-min tick that honors each user's App Settings autoRefresh interval
// (e.g., 15 / 30 / 60 min, or 0 = Manual/Off) + Tier A pre-extraction for non-social feeds.
export const pollFeeds = onSchedule(
    {
        schedule: 'every 15 minutes',
        region: 'us-central1',
        memory: '512MiB',
        timeoutSeconds: 180,
        minInstances: 0,
        maxInstances: 1,
    },
    async () => {
        const usersCol = db.collection(`artifacts/${APP_ID}/users`);
        const userRefs = await usersCol.listDocuments();
        const now = Date.now();
        const expireAt = Timestamp.fromMillis(now + 7 * 86400000);

        for (const userRef of userRefs) {
            // Respect user's App Settings Auto-Refresh interval (state/uiPrefs.autoRefresh, in minutes)
            const [prefsSnap, metaSnap] = await db.getAll(
                userRef.collection('state').doc('uiPrefs'),
                userRef.collection('state').doc('pollMeta')
            );
            const rawInterval = prefsSnap.exists ? prefsSnap.data()?.autoRefresh : undefined;
            const intervalMins = rawInterval !== undefined && rawInterval !== '' ? parseInt(rawInterval, 10) : 30;
            if (!Number.isNaN(intervalMins) && intervalMins <= 0) {
                console.log(`[pollFeeds] user=${userRef.id} skipped (autoRefresh=0 / manual)`);
                continue;
            }
            const effectiveMins = Math.max(15, Number.isNaN(intervalMins) ? 30 : intervalMins);
            const metaData = metaSnap.exists ? (metaSnap.data() || {}) : {};
            const lastPolledAt = metaData.lastPolledAt || 0;
            const feedValidators = { ...(metaData.feedValidators || {}) };
            // 2-minute tolerance prevents scheduler jitter from pushing a 60m interval out to 75m
            if (lastPolledAt && (now - lastPolledAt) < (effectiveMins - 2) * 60000) {
                continue;
            }

            const feedsSnap = await userRef.collection('feeds').get();
            if (feedsSnap.empty) continue;

            const feeds = [];
            feedsSnap.forEach(d => {
                const f = d.data();
                if (f?.url && isSafeHttpUrl(f.url) && !isClientOnlyFeed(f.url)) {
                    feeds.push(f);
                }
            });
            if (!feeds.length) continue;

            const storiesCol = userRef.collection('stories');
            let newCount = 0;
            let preExtractedCount = 0;
            let notModifiedCount = 0;

            // Bounded concurrency pool of 8 feeds at a time
            let idx = 0;
            async function worker() {
                while (idx < feeds.length) {
                    const feed = feeds[idx++];
                    try {
                        const headers = {
                            'User-Agent': UA,
                            'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
                        };
                        const prevVal = feedValidators[feed.url];
                        if (prevVal?.etag) headers['If-None-Match'] = prevVal.etag;
                        if (prevVal?.lastModified) headers['If-Modified-Since'] = prevVal.lastModified;

                        const res = await fetch(feed.url, {
                            redirect: 'follow',
                            signal: AbortSignal.timeout(8000),
                            headers,
                        });
                        if (res.status === 304) {
                            notModifiedCount++;
                            continue;
                        }
                        if (!res.ok) continue;
                        const etag = res.headers.get('etag');
                        const lastModified = res.headers.get('last-modified');
                        if (etag || lastModified) {
                            feedValidators[feed.url] = {
                                ...(etag ? { etag } : {}),
                                ...(lastModified ? { lastModified } : {}),
                            };
                        }
                        const xml = await res.text();
                        if (!xml || !xml.trim().startsWith('<')) continue;

                        const parsedItems = parseFeedXml(xml, feed);
                        if (!parsedItems.length) continue;

                        // Batch existence check to avoid rewriting existing stories
                        const refs = parsedItems.map(it => storiesCol.doc(it.id));
                        const existingSnaps = await db.getAll(...refs);
                        const batch = db.batch();
                        let batchOps = 0;

                        for (let i = 0; i < parsedItems.length; i++) {
                            if (existingSnaps[i].exists) continue;
                            const item = parsedItems[i];
                            let body = item.body || '';
                            let bodyExtracted = false;
                            let image = item.image || '';

                            // Tier A: Pre-extract truncated stories for all non-social/non-newsletter feeds unless opted out (preExtract === false)
                            const rssWords = stripTags(body).split(/\s+/).filter(Boolean).length;
                            const isYouTube = /youtube\.com|youtu\.be/i.test(feed.url || '');
                            if (feed.preExtract !== false && !isYouTube && rssWords < 250) {
                                try {
                                    const ext = await extractArticleHtml(item.link, 8000);
                                    if (ext.ok && ext.content && ext.wordCount > 100 && ext.wordCount > rssWords + 80) {
                                        body = ext.content;
                                        bodyExtracted = true;
                                        if (!image && ext.ogImage) image = ext.ogImage;
                                        preExtractedCount++;
                                    }
                                } catch {}
                            }

                            // Cap stored body size to keep Firestore docs lean
                            if (body.length > 200000) body = body.slice(0, 200000);

                            batch.set(refs[i], {
                                id: item.id,
                                link: item.link,
                                title: item.title,
                                source: item.source,
                                feedUrl: item.feedUrl,
                                category: item.category,
                                author: item.author || '',
                                excerpt: item.excerpt || '',
                                body,
                                bodyExtracted,
                                image,
                                publishedAt: item.publishedAt,
                                fetchedAt: Date.now(),
                                expireAt,
                            });
                            batchOps++;
                            newCount++;
                        }

                        if (batchOps > 0) await batch.commit();
                    } catch {
                        // Individual feed errors never stop the batch
                    }
                }
            }

            await Promise.all(Array.from({ length: Math.min(8, feeds.length) }, () => worker()));
            await userRef.collection('state').doc('pollMeta').set({ lastPolledAt: now, intervalMins: effectiveMins, feedValidators }, { merge: true });
            console.log(`[pollFeeds] user=${userRef.id} interval=${effectiveMins}m feeds=${feeds.length} 304=${notModifiedCount} new=${newCount} preExtracted=${preExtractedCount}`);
        }
    }
);
