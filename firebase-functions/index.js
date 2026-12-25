import crypto from 'node:crypto';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { TextToSpeechClient } from '@google-cloud/text-to-speech';
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
import { XMLParser } from 'fast-xml-parser';

initializeApp();
const db = getFirestore();
let _ttsClient = null;
function getTtsClient() {
    if (!_ttsClient) _ttsClient = new TextToSpeechClient();
    return _ttsClient;
}

const APP_ID = 'rss-reader-fyi';
const STORAGE_BUCKET = 'rss-reader-fyi.firebasestorage.app';
const VOICE_CAP_CHIRP3 = 850000;
const VOICE_CAP_WAVENET = 3500000;
const MAX_ARTICLE_CHARS = 20000;
const MIN_ARTICLE_WORDS = 120;
const MAX_TTS_CHUNK_BYTES = 4200;
const CHIRP3_VOICES = new Set([
    'en-US-Chirp3-HD-Charon',
    'en-US-Chirp3-HD-Aoede',
    'en-US-Chirp3-HD-Fenrir',
    'en-US-Chirp3-HD-Kore',
    'en-US-Chirp3-HD-Puck',
]);
const WAVENET_VOICES = new Set([
    'en-US-Wavenet-D',
    'en-US-Wavenet-F',
    'en-US-Wavenet-J',
]);
const DEFAULT_CHIRP3_VOICE = 'en-US-Chirp3-HD-Charon';
const DEFAULT_WAVENET_VOICE = 'en-US-Wavenet-D';
const AUDIO_EXT_RE = /\.(?:mp3|m4a|ogg|opus|aac|wav)(?:[?#]|$)/i;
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
    zwnj: '\u200c', zwj: '\u200d', shy: '\u00ad', lrm: '\u200e', rlm: '\u200f',
    ensp: ' ', emsp: ' ', thinsp: ' ',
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

const INVISIBLE_CHARS_RE = /[\u00ad\u034f\u061c\u200b-\u200f\u2060\ufeff]+/g;

function stripTags(html) {
    return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '))
        .replace(INVISIBLE_CHARS_RE, '')
        .replace(/\s+/g, ' ')
        .trim();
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
    // Interactive follow-author / follow-topic chips
    '[id^="follow-author-"]', '[id^="follow-category-"]', '[id^="follow-topic-"]',
].join(', ');

const FOLLOW_PROMO_RE = /^follow\s+(?:topics|authors|this\s+(?:story|topic|author))\b.{0,180}(?:homepage\s+feed|email\s+updates|personalized|notifications|alerts|more\s+like\s+this)/i;
const BLANK_STRIP_RE = /[\s\u00a0\u034f\u2007\u00ad\u200b-\u200d\ufeff]/g;
const MEDIA_GUARD_SEL = 'img, video, audio, iframe, picture, svg, hr, table';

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

// Strip interactive follow-topics/authors promo blocks and their accompanying chip lists before Readability runs.
function stripFollowPromoBlocks(document) {
    try {
        const isLandmark = (el) => {
            const tag = (el.tagName || '').toUpperCase();
            return tag === 'BODY' || tag === 'MAIN' || tag === 'ARTICLE' || el.getAttribute('role') === 'main';
        };
        const normTxt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
        document.querySelectorAll('p, div, span, section, aside').forEach((el) => {
            if (!el.parentNode || isLandmark(el)) return;
            if (el.querySelector('ul, ol, img, video, picture')) return;
            const txt = normTxt(el);
            if (txt.length < 25 || txt.length > 240 || !FOLLOW_PROMO_RE.test(txt)) return;

            let target = el;
            while (target.parentElement && !isLandmark(target.parentElement) && normTxt(target.parentElement) === txt) {
                target = target.parentElement;
            }
            const next = target.nextElementSibling;
            if (next && (next.tagName === 'UL' || next.tagName === 'OL')) {
                const items = Array.from(next.querySelectorAll('li'));
                const allChipsOrShort = items.length > 0 && items.every((li) => {
                    const id = li.getAttribute('id') || '';
                    if (/^follow-/.test(id)) return true;
                    if (li.querySelector('[id^="follow-"], button, [role="button"]')) return true;
                    return normTxt(li).length <= 60;
                });
                if (allChipsOrShort) next.remove();
            }
            target.remove();
        });
    } catch {}
}

// Drop empty list items, empty lists, and empty wrappers left behind by Readability or stripped interactive widgets.
function postCleanExtractedHtml(html) {
    if (!html) return '';
    try {
        const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
        const isBlank = (el) => !el.querySelector(MEDIA_GUARD_SEL) && !(el.textContent || '').replace(BLANK_STRIP_RE, '');

        for (const li of [...document.body.querySelectorAll('li')].reverse()) {
            if (li.parentNode && isBlank(li)) li.remove();
        }
        for (const list of [...document.body.querySelectorAll('ul, ol')].reverse()) {
            if (!list.parentNode || list.querySelector(MEDIA_GUARD_SEL)) continue;
            const hasLi = list.querySelector('li') !== null;
            const hasText = Boolean((list.textContent || '').replace(BLANK_STRIP_RE, ''));
            if (!hasLi || !hasText) list.remove();
        }
        for (const el of [...document.body.querySelectorAll('p, div, span, section, aside')].reverse()) {
            if (el.parentNode && isBlank(el)) el.remove();
        }
        return document.body.innerHTML;
    } catch {
        return html;
    }
}

// Conservative pre-Readability cleanup while class/id attributes are still intact.
// Safety guards ensure we never strip main article containers, long prose, or real photos.
function preCleanDocument(document, baseUrl, rawHtml, ogImage) {
    try {
        promoteLazyImages(document, baseUrl);
        bridgeInlineImageEmbeds(document, rawHtml, ogImage);
        upgradeLazyVideoEmbeds(document, baseUrl);
        stripFollowPromoBlocks(document);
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

    let audioUrl = '';
    try {
        for (const el of document.querySelectorAll('audio[src], audio source[src]')) {
            const raw = (el.getAttribute('src') || '').trim();
            if (!raw || /^(?:data|blob|javascript):/i.test(raw)) continue;
            try {
                const abs = new URL(raw, finalUrl).href;
                if (isSafeHttpUrl(abs)) { audioUrl = abs; break; }
            } catch {}
        }
    } catch {}

    absolutizeUrls(document, finalUrl);
    preCleanDocument(document, finalUrl, html, ogImage);

    const reader = new Readability(document, { charThreshold: 120 });
    const parsed = reader.parse();
    if (!parsed || !parsed.content) {
        if (audioUrl) {
            return { ok: true, title: document.title || '', byline: '', content: '', wordCount: 0, ogImage, audioUrl, ms: Date.now() - t0 };
        }
        return { ok: false, status: 422, error: 'Readability could not extract article', ms: Date.now() - t0 };
    }

    const cleanedContent = postCleanExtractedHtml(parsed.content);
    const wordCount = stripTags(cleanedContent).split(/\s+/).filter(Boolean).length;
    return {
        ok: true,
        title: parsed.title || '',
        byline: parsed.byline || '',
        content: cleanedContent,
        wordCount,
        ogImage,
        audioUrl,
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

function pickAudioEnclosureObj(node) {
    const list = Array.isArray(node) ? node : (node ? [node] : []);
    for (const m of list) {
        const rawUrl = String(m?.['@_url'] || m?.['@_href'] || '').trim();
        if (!rawUrl || !isSafeHttpUrl(rawUrl)) continue;
        const type = String(m?.['@_type'] || '').toLowerCase().trim();
        const isAudio = type.startsWith('audio/') || (!type.startsWith('image/') && !type.startsWith('video/') && AUDIO_EXT_RE.test(rawUrl));
        if (!isAudio) continue;
        const length = parseInt(String(m?.['@_length'] || '0'), 10) || 0;
        const resolvedType = type.startsWith('audio/')
            ? type
            : (/\.m4a(?:[?#]|$)/i.test(rawUrl) ? 'audio/mp4' : (/\.ogg(?:[?#]|$)/i.test(rawUrl) ? 'audio/ogg' : 'audio/mpeg'));
        return { url: rawUrl, type: resolvedType, length };
    }
    return null;
}

function pickAudioFromItem(it) {
    return pickAudioEnclosureObj(it?.enclosure)
        || pickAudioEnclosureObj(it?.['media:content'])
        || pickAudioEnclosureObj(it?.['media:group']?.['media:content'])
        || null;
}

function pickAudioFromAtomEntry(en) {
    const links = Array.isArray(en?.link) ? en.link : (en?.link ? [en.link] : []);
    const encLinks = links.filter(l => l && typeof l === 'object' && String(l['@_rel'] || '').toLowerCase() === 'enclosure');
    return pickAudioEnclosureObj(encLinks)
        || pickAudioEnclosureObj(en?.['media:content'])
        || pickAudioEnclosureObj(en?.['media:group']?.['media:content'])
        || null;
}

function parseItunesDuration(raw) {
    const s = textOf(raw).trim();
    if (!s) return 0;
    if (/^\d+(?:\.\d+)?$/.test(s)) return Math.round(parseFloat(s));
    const parts = s.split(':').map(p => parseInt(p, 10));
    if (parts.some(n => !Number.isFinite(n) || n < 0)) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return 0;
}

function htmlToPlainParagraphs(html, maxLen = 8000) {
    const s = String(html || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n')
        .replace(/<[^>]+>/g, ' ');
    return decodeHtmlEntities(s)
        .replace(/[ \t]+/g, ' ')
        .replace(/\n[ \t]+/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, maxLen);
}

function parsePodcastFeedXml(xmlText, feedUrl) {
    const doc = xmlParser.parse(xmlText);
    const ch = doc?.rss?.channel;
    const atomFeed = doc?.feed;
    if (!ch && !atomFeed) return null;

    const pickImg = (val) => {
        if (!val) return '';
        const list = Array.isArray(val) ? val : [val];
        for (const item of list) {
            const u = typeof item === 'string'
                ? item.trim()
                : String(item?.['@_href'] || item?.['@_url'] || item?.url || '').trim();
            if (u && isSafeHttpUrl(u)) return u;
        }
        return '';
    };

    if (ch) {
        const title = stripTags(textOf(ch.title)) || 'Podcast';
        const author = stripTags(textOf(ch['itunes:author'] || ch.managingEditor || ch['dc:creator'] || ''));
        const description = htmlToPlainParagraphs(textOf(ch['itunes:summary'] || ch.description), 1000);
        const artwork = pickImg(ch['itunes:image']) || pickImg(ch.image) || '';
        const rawLink = textOf(ch.link).trim();
        const siteUrl = isSafeHttpUrl(rawLink) ? rawLink : '';
        const rawItems = ch.item ? (Array.isArray(ch.item) ? ch.item : [ch.item]) : [];
        const episodes = [];
        for (const it of rawItems) {
            const audio = pickAudioFromItem(it);
            if (!audio) continue;
            const guid = textOf(it.guid).trim();
            const link = textOf(it.link).trim();
            const pubRaw = textOf(it.pubDate || it['dc:date']);
            const parsedDate = pubRaw ? Date.parse(pubRaw) : NaN;
            const publishedAt = Number.isFinite(parsedDate) ? parsedDate : Date.now();
            const descHtml = textOf(it['content:encoded'] || it['itunes:summary'] || it.description || '');
            const descriptionEp = htmlToPlainParagraphs(descHtml, 8000);
            const excerpt = stripTags(textOf(it['itunes:subtitle'] || it.description || descHtml)).slice(0, 320);
            const epArt = pickImg(it['itunes:image']) || pickImg(it['media:thumbnail']) || artwork;
            episodes.push({
                id: storyIdFromLink(guid || audio.url || link),
                title: stripTags(textOf(it.title)) || 'Untitled Episode',
                link: isSafeHttpUrl(link) ? link : audio.url,
                audioUrl: audio.url,
                audioType: audio.type,
                audioBytes: audio.length || 0,
                durationSec: parseItunesDuration(it['itunes:duration']),
                publishedAt,
                excerpt,
                description: descriptionEp,
                image: epArt,
            });
        }
        episodes.sort((a, b) => b.publishedAt - a.publishedAt);
        return { title, author, description, artwork, siteUrl, feedUrl, episodes: episodes.slice(0, 20) };
    }

    // Atom podcast fallback
    const title = stripTags(textOf(atomFeed.title)) || 'Podcast';
    const author = stripTags(textOf(atomFeed.author?.name || atomFeed.author || ''));
    const description = htmlToPlainParagraphs(textOf(atomFeed.subtitle || ''), 1000);
    const artwork = pickImg(atomFeed['itunes:image']) || pickImg(atomFeed.logo) || pickImg(atomFeed.icon) || '';
    const entries = atomFeed.entry ? (Array.isArray(atomFeed.entry) ? atomFeed.entry : [atomFeed.entry]) : [];
    const episodes = [];
    for (const en of entries) {
        const audio = pickAudioFromAtomEntry(en);
        if (!audio) continue;
        const idRaw = textOf(en.id).trim();
        const links = Array.isArray(en.link) ? en.link : (en.link ? [en.link] : []);
        const alt = links.find(l => l && typeof l === 'object' && (!l['@_rel'] || l['@_rel'] === 'alternate'));
        const link = String(alt?.['@_href'] || '').trim();
        const pubRaw = textOf(en.published || en.updated);
        const parsedDate = pubRaw ? Date.parse(pubRaw) : NaN;
        const publishedAt = Number.isFinite(parsedDate) ? parsedDate : Date.now();
        const descHtml = textOf(en.content || en.summary || '');
        episodes.push({
            id: storyIdFromLink(idRaw || audio.url || link),
            title: stripTags(textOf(en.title)) || 'Untitled Episode',
            link: isSafeHttpUrl(link) ? link : audio.url,
            audioUrl: audio.url,
            audioType: audio.type,
            audioBytes: audio.length || 0,
            durationSec: parseItunesDuration(en['itunes:duration']),
            publishedAt,
            excerpt: stripTags(descHtml).slice(0, 320),
            description: htmlToPlainParagraphs(descHtml, 8000),
            image: pickImg(en['itunes:image']) || pickImg(en['media:thumbnail']) || artwork,
        });
    }
    episodes.sort((a, b) => b.publishedAt - a.publishedAt);
    return { title, author, description, artwork, siteUrl: '', feedUrl, episodes: episodes.slice(0, 20) };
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
            const audioEnc = pickAudioFromItem(it);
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
                audioUrl: audioEnc ? audioEnc.url : '',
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
            const audioEnc = pickAudioFromAtomEntry(en);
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
                audioUrl: audioEnc ? audioEnc.url : '',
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
                            let audioUrl = item.audioUrl || '';
                            if (feed.preExtract !== false && !isYouTube && rssWords < 250) {
                                try {
                                    const ext = await extractArticleHtml(item.link, 8000);
                                    if (ext.ok) {
                                        if (!audioUrl && ext.audioUrl) audioUrl = ext.audioUrl;
                                        if (ext.content && ext.wordCount > 100 && ext.wordCount > rssWords + 80) {
                                            body = ext.content;
                                            bodyExtracted = true;
                                            if (!image && ext.ogImage) image = ext.ogImage;
                                            preExtractedCount++;
                                        }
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
                                audioUrl,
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
            let podNewCount = 0;
            try {
                const podRes = await refreshUserPodcasts(userRef, null, false);
                podNewCount = podRes.newEpisodes || 0;
            } catch (err) {
                console.warn(`[pollFeeds] user=${userRef.id} podcasts refresh error:`, err?.message || err);
            }
            await userRef.collection('state').doc('pollMeta').set({ lastPolledAt: now, intervalMins: effectiveMins, feedValidators }, { merge: true });
            console.log(`[pollFeeds] user=${userRef.id} interval=${effectiveMins}m feeds=${feeds.length} 304=${notModifiedCount} new=${newCount} preExtracted=${preExtractedCount} podNew=${podNewCount}`);
        }
    }
);

// --- VOICE TTS, PRIVATE PODCAST RSS FEED & PODCAST SUBSCRIPTIONS ---

function currentMonthUtc() {
    return new Date().toISOString().slice(0, 7);
}

function xmlEsc(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function formatItunesDuration(sec) {
    const total = Math.max(0, Math.round(Number(sec) || 0));
    if (!total) return '00:00';
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = n => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

async function verifyAuth(req, res) {
    const authHeader = req.get('Authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
        res.status(401).json({ ok: false, error: 'Missing Authorization token' });
        return null;
    }
    try {
        const decoded = await getAuth().verifyIdToken(match[1]);
        return decoded.uid;
    } catch {
        res.status(401).json({ ok: false, error: 'Invalid Authorization token' });
        return null;
    }
}

function htmlToSpokenText(html, title = '', source = '') {
    let bodyText = '';
    const withoutComments = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ');
    try {
        const { document } = parseHTML(`<div>${withoutComments}</div>`);
        document.querySelectorAll('script, style, noscript, svg, iframe, form, button, nav, aside, footer, figcaption, pre, code, [hidden], [aria-hidden="true"]').forEach(el => el.remove());
        // Preserve layout tables (email newsletters wrap body prose in <table><tr><td>), dropping only hidden nodes.
        document.querySelectorAll('[style]').forEach(el => {
            const st = el.getAttribute('style') || '';
            if (/display\s*:\s*none|visibility\s*:\s*hidden|max-height\s*:\s*0(?:\s*;|$|px|pt|em|rem)|font-size\s*:\s*0(?:px|pt|em|rem)?(?:\s*;|$)/i.test(st)) {
                el.remove();
            }
        });
        document.querySelectorAll('p, div, h1, h2, h3, h4, h5, h6, li, blockquote, td, th, tr, br, hr').forEach(el => {
            const after = document.createTextNode('. ');
            el.parentNode?.insertBefore(after, el.nextSibling);
        });
        bodyText = document.body?.textContent || document.documentElement?.textContent || '';
    } catch {
        bodyText = stripTags(withoutComments);
    }
    const clean = (s) => decodeHtmlEntities(String(s || ''))
        .replace(/[\u00ad\u034f\u200b-\u200d\ufeff]/g, '')
        .replace(/https?:\/\/\S+/gi, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\.\s*(?:\.\s*)+/g, '. ')
        .replace(/([!?])\s*\./g, '$1')
        .replace(/\s+([,.;:!?])/g, '$1')
        .trim();

    const body = clean(bodyText);
    const t = clean(title);
    const src = clean(source);
    const lead = t ? `${t}${src ? `. From ${src}` : ''}. ` : '';
    return `${lead}${body}`.trim();
}

function plainToSpokenText(text, title = '', source = '') {
    const clean = (s) => String(s || '')
        .replace(/https?:\/\/\S+/gi, '')
        .replace(/\r?\n+/g, '. ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\.\s*(?:\.\s*)+/g, '. ')
        .replace(/([!?])\s*\./g, '$1')
        .trim();
    const body = clean(text);
    const t = clean(title);
    const src = clean(source);
    if (t && body.toLowerCase().startsWith(t.toLowerCase().slice(0, 30))) {
        return body;
    }
    const lead = t ? `${t}${src ? `. From ${src}` : ''}. ` : '';
    return `${lead}${body}`.trim();
}

function truncateAtSentence(text, maxChars = MAX_ARTICLE_CHARS) {
    if (text.length <= maxChars) return { text, truncated: false };
    const slice = text.slice(0, maxChars);
    const lastStop = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
    const cut = lastStop >= Math.floor(maxChars * 0.6)
        ? slice.slice(0, lastStop + 1)
        : slice.slice(0, Math.max(slice.lastIndexOf(' '), Math.floor(maxChars * 0.8)));
    return { text: `${cut.trim()} End of excerpt.`, truncated: true };
}

function splitIntoByteChunks(text, maxBytes = MAX_TTS_CHUNK_BYTES) {
    const out = [];
    const sentences = (String(text || '').match(/[^.!?]+[.!?]*\s*/g) || [text]).map(s => s.trim()).filter(Boolean);
    const pieces = [];
    for (const s of sentences) {
        if (Buffer.byteLength(s, 'utf8') <= maxBytes) {
            pieces.push(s);
            continue;
        }
        const words = s.split(/\s+/);
        let wcur = '';
        for (const w of words) {
            const candidate = wcur ? `${wcur} ${w}` : w;
            if (Buffer.byteLength(candidate, 'utf8') > maxBytes && wcur) {
                pieces.push(wcur);
                wcur = w;
            } else {
                wcur = candidate;
            }
        }
        if (wcur) pieces.push(wcur);
    }
    let cur = '';
    for (const p of pieces) {
        const candidate = cur ? `${cur} ${p}` : p;
        if (Buffer.byteLength(candidate, 'utf8') > maxBytes && cur) {
            out.push(cur);
            cur = p;
        } else {
            cur = candidate;
        }
    }
    if (cur.trim()) out.push(cur.trim());
    return out.filter(c => /[A-Za-z0-9]/.test(c));
}

function stripId3v2(buf) {
    if (!buf || buf.length < 10) return buf;
    if (buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) return buf; // 'ID3'
    const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    const footer = (buf[5] & 0x10) ? 10 : 0;
    const total = 10 + size + footer;
    return total > 0 && total < buf.length ? buf.subarray(total) : buf;
}

function buildStorageDownloadUrl(bucketName, objectPath, token) {
    return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`;
}

function classifyVoiceChoice(voiceTier, voiceName) {
    const reqName = String(voiceName || '').trim();
    if (WAVENET_VOICES.has(reqName) || voiceTier === 'wavenet') {
        return {
            voiceTier: 'wavenet',
            voiceName: WAVENET_VOICES.has(reqName) ? reqName : DEFAULT_WAVENET_VOICE,
        };
    }
    return {
        voiceTier: 'chirp3',
        voiceName: CHIRP3_VOICES.has(reqName) ? reqName : DEFAULT_CHIRP3_VOICE,
    };
}

function sanitizeVoiceConfigResponse(cfg) {
    const month = currentMonthUtc();
    const rolled = cfg.month !== month;
    return {
        voiceTier: cfg.voiceTier || 'chirp3',
        voiceName: cfg.voiceName || DEFAULT_CHIRP3_VOICE,
        autoMarkRead: cfg.autoMarkRead !== false,
        autoRemovePlayed: cfg.autoRemovePlayed !== false,
        playbackRate: Number(cfg.playbackRate) || 1,
        month,
        chirp3CharsUsed: rolled ? 0 : (Number(cfg.chirp3CharsUsed) || 0),
        wavenetCharsUsed: rolled ? 0 : (Number(cfg.wavenetCharsUsed) || 0),
    };
}

async function getOrInitVoiceConfig(userRef, rotateToken = false) {
    const cfgRef = userRef.collection('state').doc('voiceConfig');
    const snap = await cfgRef.get();
    const data = snap.exists ? (snap.data() || {}) : {};
    const month = currentMonthUtc();
    const updates = {};
    let feedToken = typeof data.feedToken === 'string' && /^[a-f0-9]{16,128}$/.test(data.feedToken)
        ? data.feedToken
        : '';
    if (!feedToken || rotateToken) {
        feedToken = crypto.randomBytes(24).toString('hex');
        updates.feedToken = feedToken;
    }
    if (data.month !== month) {
        updates.month = month;
        updates.chirp3CharsUsed = 0;
        updates.wavenetCharsUsed = 0;
    }
    if (!data.voiceName) updates.voiceName = DEFAULT_CHIRP3_VOICE;
    if (!data.voiceTier) updates.voiceTier = 'chirp3';
    if (Object.keys(updates).length > 0) {
        await cfgRef.set(updates, { merge: true });
    }
    return {
        cfgRef,
        feedToken,
        config: { ...data, ...updates },
    };
}

function isStorageBucketMissingError(err) {
    const msg = String(err?.message || err || '');
    const code = err?.code;
    return code === 404 || /specified bucket does not exist|no such bucket|notFound/i.test(msg);
}

function isTtsApiDisabledError(err) {
    const msg = String(err?.message || err || '');
    const code = err?.code;
    return (code === 7 && /disabled|has not been used/i.test(msg)) || /texttospeech\.googleapis\.com|SERVICE_DISABLED|has not been used in project/i.test(msg);
}

async function verifyPlayableAudioUrl(url) {
    if (!isSafeHttpUrl(url)) return false;
    const isPlayableResp = (res) => {
        if (!res.ok && res.status !== 206) return false;
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (/^audio\//i.test(ct)) return true;
        if (/^application\/octet-stream/i.test(ct) && /\.(?:mp3|m4a|ogg|aac|wav)(?:[?#]|$)/i.test(url)) return true;
        return false;
    };
    try {
        const head = await fetch(url, {
            method: 'HEAD',
            redirect: 'follow',
            signal: AbortSignal.timeout(3500),
            headers: { 'User-Agent': UA },
        });
        if (head.status !== 405 && head.status !== 501) return isPlayableResp(head);
        const probe = await fetch(url, {
            method: 'GET',
            redirect: 'follow',
            signal: AbortSignal.timeout(3500),
            headers: { 'User-Agent': UA, 'Range': 'bytes=0-0' },
        });
        probe.body?.cancel?.().catch(() => {});
        return isPlayableResp(probe);
    } catch {
        return false;
    }
}

export const synthesizeVoice = onRequest(
    {
        region: 'us-central1',
        memory: '512MiB',
        timeoutSeconds: 60,
        minInstances: 0,
        maxInstances: 2,
        cors: true,
    },
    async (req, res) => {
        if (req.method !== 'POST') {
            res.status(405).json({ ok: false, error: 'Method not allowed' });
            return;
        }
        const uid = await verifyAuth(req, res);
        if (!uid) return;

        const userRef = db.collection(`artifacts/${APP_ID}/users`).doc(uid);
        const body = req.body || {};
        const action = String(body.action || 'synthesize');

        if (action === 'getToken' || action === 'rotateToken') {
            try {
                const { feedToken, config } = await getOrInitVoiceConfig(userRef, action === 'rotateToken');
                res.json({
                    ok: true,
                    uid,
                    feedToken,
                    voiceConfig: sanitizeVoiceConfigResponse(config),
                    caps: { chirp3: VOICE_CAP_CHIRP3, wavenet: VOICE_CAP_WAVENET },
                });
            } catch (err) {
                res.status(500).json({ ok: false, error: err?.message || String(err) });
            }
            return;
        }

        if (action === 'deleteAudio') {
            const id = String(body.id || '').trim();
            if (!/^[a-f0-9]{12,64}$/i.test(id)) {
                res.status(400).json({ ok: false, error: 'Invalid audio id' });
                return;
            }
            try {
                await getStorage().bucket(STORAGE_BUCKET).file(`voice-audio/${uid}/${id}.mp3`).delete({ ignoreNotFound: true });
                res.json({ ok: true });
            } catch (err) {
                res.json({ ok: true, warning: err?.message || String(err) });
            }
            return;
        }

        // Default action: synthesize
        const link = String(body.link || '').trim();
        const rawId = String(body.id || '').trim();
        const docId = /^[a-f0-9]{12,64}$/i.test(rawId) ? rawId : (link ? storyIdFromLink(link) : '');
        if (!docId || (!link && !body.bodyText && !body.bodyHtml && !body.audioUrl)) {
            res.status(400).json({ ok: false, error: 'Missing link or article content' });
            return;
        }

        const queueRef = userRef.collection('voiceQueue').doc(docId);
        const title = String(body.title || 'Untitled').slice(0, 300);
        const source = String(body.source || '').slice(0, 120);
        const incomingAudioUrl = String(body.audioUrl || '').trim();
        const allowSnippet = !!body.allowSnippet;
        const forceResynthesize = !!body.forceResynthesize;

        const saveQueueError = async (errorMsg, status = 'error') => {
            await queueRef.set({
                status,
                errorMsg: String(errorMsg || '').slice(0, 400),
                updatedAt: Date.now(),
            }, { merge: true }).catch(() => {});
        };

        try {
            // 1. Native public audio passthrough (0 TTS chars, 0 storage) — verified playable before accepting
            if (isSafeHttpUrl(incomingAudioUrl) && !forceResynthesize && await verifyPlayableAudioUrl(incomingAudioUrl)) {
                const payload = {
                    status: 'ready',
                    audioSource: 'native',
                    audioUrl: incomingAudioUrl,
                    errorMsg: '',
                    updatedAt: Date.now(),
                };
                await queueRef.set(payload, { merge: true });
                res.json({ ok: true, id: docId, ...payload });
                return;
            }

            const { cfgRef, config } = await getOrInitVoiceConfig(userRef, false);
            const requested = classifyVoiceChoice(body.voiceTier || config.voiceTier, body.voiceName || config.voiceName);
            let resolvedTier = requested.voiceTier;
            let resolvedVoice = requested.voiceName;

            const bucket = getStorage().bucket(STORAGE_BUCKET);
            const objectPath = `voice-audio/${uid}/${docId}.mp3`;
            const file = bucket.file(objectPath);

            // 2. Cloud Storage MP3 cache check (reuse existing MP3 if same voice & not forcing re-synth)
            if (!forceResynthesize) {
                try {
                    const [exists] = await file.exists();
                    if (exists) {
                        const [meta] = await file.getMetadata();
                        const cachedVoice = meta?.metadata?.voiceName || '';
                        if (!cachedVoice || cachedVoice === resolvedVoice) {
                            let token = String(meta?.metadata?.firebaseStorageDownloadTokens || '').split(',')[0].trim();
                            if (!token) {
                                token = crypto.randomUUID();
                                await file.setMetadata({ metadata: { ...(meta?.metadata || {}), firebaseStorageDownloadTokens: token } });
                            }
                            const cachedUrl = buildStorageDownloadUrl(STORAGE_BUCKET, objectPath, token);
                            const payload = {
                                status: 'ready',
                                audioSource: 'tts',
                                audioUrl: cachedUrl,
                                audioBytes: parseInt(meta?.size || '0', 10) || 0,
                                durationSec: parseInt(meta?.metadata?.durationSec || '0', 10) || 0,
                                charCount: parseInt(meta?.metadata?.charCount || '0', 10) || 0,
                                voiceName: cachedVoice || resolvedVoice,
                                voiceTier: meta?.metadata?.voiceTier || resolvedTier,
                                errorMsg: '',
                                updatedAt: Date.now(),
                            };
                            await queueRef.set(payload, { merge: true });
                            res.json({ ok: true, id: docId, cached: true, ...payload });
                            return;
                        }
                    }
                } catch (err) {
                    if (isStorageBucketMissingError(err)) {
                        const msg = 'Firebase Cloud Storage bucket (us-central1) is not initialized yet. Complete Phase 0 Step 2 in Firebase Console.';
                        await saveQueueError(msg, 'error');
                        res.status(503).json({ ok: false, code: 'STORAGE_NOT_READY', error: msg });
                        return;
                    }
                }
            }

            // 3. Resolve clean spoken prose
            let spokenText = '';
            if (body.bodyText && String(body.bodyText).trim()) {
                spokenText = plainToSpokenText(body.bodyText, title, source);
            } else if (body.bodyHtml && String(body.bodyHtml).trim()) {
                spokenText = htmlToSpokenText(body.bodyHtml, title, source);
            }

            const isPrivateBridge = /newsletter-bridge|workers\.dev\/item\//i.test(link);
            let wordCount = spokenText ? spokenText.split(/\s+/).filter(Boolean).length : 0;
            if (wordCount < MIN_ARTICLE_WORDS && isSafeHttpUrl(link) && !body.bodyText && !isPrivateBridge) {
                try {
                    const ext = await extractArticleHtml(link, 9000);
                    if (ext.ok) {
                        if (ext.audioUrl && isSafeHttpUrl(ext.audioUrl) && !forceResynthesize && await verifyPlayableAudioUrl(ext.audioUrl)) {
                            const payload = {
                                status: 'ready',
                                audioSource: 'native',
                                audioUrl: ext.audioUrl,
                                errorMsg: '',
                                updatedAt: Date.now(),
                            };
                            await queueRef.set(payload, { merge: true });
                            res.json({ ok: true, id: docId, ...payload });
                            return;
                        }
                        if (ext.content) {
                            const extractedSpoken = htmlToSpokenText(ext.content, ext.title || title, source);
                            const extWords = extractedSpoken.split(/\s+/).filter(Boolean).length;
                            if (extWords > wordCount) {
                                spokenText = extractedSpoken;
                                wordCount = extWords;
                            }
                        }
                    }
                } catch {}
            }

            // 4. Paywall / snippet guard (0 TTS chars spent)
            if (wordCount < MIN_ARTICLE_WORDS && !allowSnippet) {
                const payload = {
                    status: 'snippet',
                    wordCount,
                    errorMsg: 'Snippet only (likely paywalled)',
                    updatedAt: Date.now(),
                };
                await queueRef.set(payload, { merge: true });
                res.json({ ok: true, id: docId, ...payload });
                return;
            }
            if (!spokenText || wordCount < 3) {
                const msg = 'No readable article text found.';
                await saveQueueError(msg, 'error');
                res.status(422).json({ ok: false, error: msg });
                return;
            }

            // 5. Per-article character cap + monthly free-tier hard cap
            const truncatedRes = truncateAtSentence(spokenText, MAX_ARTICLE_CHARS);
            spokenText = truncatedRes.text;
            const charCount = spokenText.length;
            const spokenWords = spokenText.split(/\s+/).filter(Boolean).length;
            const durationSec = Math.max(1, Math.round(spokenWords / 2.55));

            const curMonth = currentMonthUtc();
            const chirpUsed = config.month === curMonth ? (Number(config.chirp3CharsUsed) || 0) : 0;
            const waveUsed = config.month === curMonth ? (Number(config.wavenetCharsUsed) || 0) : 0;

            if (resolvedTier === 'chirp3' && chirpUsed + charCount > VOICE_CAP_CHIRP3) {
                if (waveUsed + charCount <= VOICE_CAP_WAVENET) {
                    resolvedTier = 'wavenet';
                    resolvedVoice = DEFAULT_WAVENET_VOICE;
                } else {
                    const msg = 'Monthly free-tier voice cap reached; resets on the 1st of next month.';
                    await saveQueueError(msg, 'error');
                    res.status(429).json({ ok: false, code: 'QUOTA_CAP', error: msg });
                    return;
                }
            } else if (resolvedTier === 'wavenet' && waveUsed + charCount > VOICE_CAP_WAVENET) {
                const msg = 'Monthly free-tier voice cap reached; resets on the 1st of next month.';
                await saveQueueError(msg, 'error');
                res.status(429).json({ ok: false, code: 'QUOTA_CAP', error: msg });
                return;
            }

            // 6. Chunked TTS synthesis (<= 4200 UTF-8 bytes per request)
            const chunks = splitIntoByteChunks(spokenText, MAX_TTS_CHUNK_BYTES);
            const audioBuffers = new Array(chunks.length);
            let nextIdx = 0;
            const synthWorker = async () => {
                while (nextIdx < chunks.length) {
                    const i = nextIdx++;
                    const [response] = await getTtsClient().synthesizeSpeech({
                        input: { text: chunks[i] },
                        voice: { languageCode: 'en-US', name: resolvedVoice },
                        audioConfig: { audioEncoding: 'MP3', sampleRateHertz: 24000 },
                    });
                    const raw = Buffer.isBuffer(response.audioContent)
                        ? response.audioContent
                        : Buffer.from(response.audioContent || '', 'base64');
                    audioBuffers[i] = i === 0 ? raw : stripId3v2(raw);
                }
            };
            await Promise.all(Array.from({ length: Math.min(3, chunks.length) }, () => synthWorker()));
            const mergedMp3 = Buffer.concat(audioBuffers.filter(Boolean));
            if (!mergedMp3.length) throw new Error('TTS returned empty audio.');

            // 7. Upload single continuous MP3 to Cloud Storage (us-central1 bucket)
            const dlToken = crypto.randomUUID();
            await file.save(mergedMp3, {
                resumable: false,
                metadata: {
                    contentType: 'audio/mpeg',
                    cacheControl: 'public, max-age=1209600',
                    metadata: {
                        firebaseStorageDownloadTokens: dlToken,
                        voiceName: resolvedVoice,
                        voiceTier: resolvedTier,
                        durationSec: String(durationSec),
                        charCount: String(charCount),
                    },
                },
            });
            const audioUrl = buildStorageDownloadUrl(STORAGE_BUCKET, objectPath, dlToken);

            // 8. Increment monthly counter atomically & mark queue item ready
            const counterField = resolvedTier === 'wavenet' ? 'wavenetCharsUsed' : 'chirp3CharsUsed';
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(cfgRef);
                const cur = snap.exists ? (snap.data() || {}) : {};
                if (cur.month !== curMonth) {
                    tx.set(cfgRef, {
                        month: curMonth,
                        chirp3CharsUsed: resolvedTier === 'chirp3' ? charCount : 0,
                        wavenetCharsUsed: resolvedTier === 'wavenet' ? charCount : 0,
                    }, { merge: true });
                } else {
                    tx.set(cfgRef, {
                        [counterField]: FieldValue.increment(charCount),
                    }, { merge: true });
                }
            });

            const payload = {
                status: 'ready',
                audioSource: 'tts',
                audioUrl,
                audioBytes: mergedMp3.length,
                durationSec,
                charCount,
                voiceName: resolvedVoice,
                voiceTier: resolvedTier,
                truncated: truncatedRes.truncated,
                wordCount: spokenWords,
                errorMsg: '',
                updatedAt: Date.now(),
            };
            await queueRef.set(payload, { merge: true });
            res.json({ ok: true, id: docId, ...payload });
        } catch (err) {
            if (isTtsApiDisabledError(err)) {
                const msg = 'Cloud Text-to-Speech API is not enabled yet. Complete Phase 0 Step 1 in Google Cloud Console.';
                await saveQueueError(msg, 'error');
                res.status(503).json({ ok: false, code: 'TTS_API_DISABLED', error: msg });
                return;
            }
            if (isStorageBucketMissingError(err)) {
                const msg = 'Firebase Cloud Storage bucket (us-central1) is not initialized yet. Complete Phase 0 Step 2 in Firebase Console.';
                await saveQueueError(msg, 'error');
                res.status(503).json({ ok: false, code: 'STORAGE_NOT_READY', error: msg });
                return;
            }
            const msg = err?.message || String(err);
            console.error('[synthesizeVoice] error:', msg);
            await saveQueueError(msg, 'error');
            res.status(500).json({ ok: false, error: msg });
        }
    }
);

export const voiceFeed = onRequest(
    {
        region: 'us-central1',
        memory: '256MiB',
        timeoutSeconds: 15,
        minInstances: 0,
        maxInstances: 2,
    },
    async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.status(405).send('Method not allowed');
            return;
        }
        const uid = String(req.query?.u || '').trim();
        const token = String(req.query?.t || '').trim();
        if (!/^[A-Za-z0-9_-]{4,128}$/.test(uid) || !/^[a-f0-9]{16,128}$/.test(token)) {
            res.status(403).send('Forbidden');
            return;
        }
        try {
            const userRef = db.collection(`artifacts/${APP_ID}/users`).doc(uid);
            const cfgSnap = await userRef.collection('state').doc('voiceConfig').get();
            const expected = cfgSnap.exists ? String(cfgSnap.data()?.feedToken || '') : '';
            if (!expected || expected.length !== token.length) {
                res.status(403).send('Forbidden');
                return;
            }
            const a = Buffer.from(expected, 'utf8');
            const b = Buffer.from(token, 'utf8');
            if (!crypto.timingSafeEqual(a, b)) {
                res.status(403).send('Forbidden');
                return;
            }

            const qSnap = await userRef.collection('voiceQueue').limit(100).get();
            const items = [];
            qSnap.forEach(d => {
                const it = d.data() || {};
                if (it.status === 'ready' && isSafeHttpUrl(it.audioUrl)) {
                    items.push({ id: d.id, ...it });
                }
            });
            items.sort((a, b) => {
                const ta = Date.parse(a.addedAt || '') || a.updatedAt || 0;
                const tb = Date.parse(b.addedAt || '') || b.updatedAt || 0;
                return tb - ta;
            });

            const reqHost = req.get('x-forwarded-host') || req.get('host') || 'voicefeed-dj3dxu3xwq-uc.a.run.app';
            const feedUrlSelf = `https://${reqHost}?u=${encodeURIComponent(uid)}&t=${encodeURIComponent(token)}`;
            const rssItems = items.map(it => {
                const pubDate = new Date(Date.parse(it.addedAt || '') || it.updatedAt || Date.now()).toUTCString();
                const type = /\.m4a(?:[?#]|$)/i.test(it.audioUrl) ? 'audio/mp4'
                    : (/\.ogg(?:[?#]|$)/i.test(it.audioUrl) ? 'audio/ogg' : 'audio/mpeg');
                const desc = it.excerpt
                    ? `${it.source ? it.source + ' — ' : ''}${it.excerpt}`
                    : (it.source || 'Queued from Today');
                return `
    <item>
      <title>${xmlEsc(it.title || 'Untitled')}</title>
      <link>${xmlEsc(it.link || it.audioUrl)}</link>
      <guid isPermaLink="false">${xmlEsc(`today-voice:${it.id}`)}</guid>
      <pubDate>${xmlEsc(pubDate)}</pubDate>
      <description>${xmlEsc(desc)}</description>
      <itunes:author>${xmlEsc(it.source || 'Today')}</itunes:author>
      <itunes:duration>${xmlEsc(formatItunesDuration(it.durationSec))}</itunes:duration>
      <enclosure url="${xmlEsc(it.audioUrl)}" length="${Math.max(0, parseInt(it.audioBytes || '0', 10) || 0)}" type="${type}" />
    </item>`;
            }).join('');

            const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Today — Listen Later</title>
    <link>https://today.dautovic.com/</link>
    <atom:link href="${xmlEsc(feedUrlSelf)}" rel="self" type="application/rss+xml" />
    <description>Personal audio queue from Today (today.dautovic.com).</description>
    <language>en-us</language>
    <itunes:block>yes</itunes:block>
    <itunes:explicit>false</itunes:explicit>
    <itunes:author>Today</itunes:author>
    <itunes:image href="https://today.dautovic.com/icon-512.png" />
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${rssItems}
  </channel>
</rss>`;

            res.set('Content-Type', 'application/rss+xml; charset=utf-8');
            res.set('Cache-Control', 'private, max-age=120');
            res.status(200).send(xml);
        } catch (err) {
            console.error('[voiceFeed] error:', err?.message || err);
            res.status(500).send('Internal error');
        }
    }
);

async function refreshUserPodcasts(userRef, onlyPodcastId = null, force = false) {
    const podsCol = userRef.collection('podcasts');
    const docs = [];
    if (onlyPodcastId) {
        const snap = await podsCol.doc(onlyPodcastId).get();
        if (snap.exists) docs.push(snap);
    } else {
        const snap = await podsCol.get();
        snap.forEach(d => docs.push(d));
    }
    let updated = 0;
    let newEpisodes = 0;
    for (const d of docs) {
        const show = d.data() || {};
        if (!show.feedUrl || !isSafeHttpUrl(show.feedUrl)) continue;
        try {
            const headers = {
                'User-Agent': UA,
                'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
            };
            if (!force && show.etag) headers['If-None-Match'] = show.etag;
            if (!force && show.lastModified) headers['If-Modified-Since'] = show.lastModified;
            const res = await fetch(show.feedUrl, {
                redirect: 'follow',
                signal: AbortSignal.timeout(10000),
                headers,
            });
            if (res.status === 304) continue;
            if (!res.ok) continue;
            const xml = await res.text();
            if (!xml || !xml.trim().startsWith('<')) continue;
            const parsed = parsePodcastFeedXml(xml, show.feedUrl);
            if (!parsed || !parsed.episodes.length) continue;

            const epCol = d.ref.collection('episodes');
            const refs = parsed.episodes.map(ep => epCol.doc(ep.id));
            const existing = await db.getAll(...refs);
            const batch = db.batch();
            let ops = 0;
            for (let i = 0; i < parsed.episodes.length; i++) {
                if (existing[i].exists) continue;
                const ep = parsed.episodes[i];
                batch.set(refs[i], {
                    ...ep,
                    podcastId: d.id,
                    podcastTitle: parsed.title || show.title || 'Podcast',
                    played: false,
                    fetchedAt: Date.now(),
                });
                ops++;
                newEpisodes++;
            }
            if (ops > 0) await batch.commit();

            const showUpdates = { lastFetchedAt: Date.now() };
            const etag = res.headers.get('etag');
            const lastModified = res.headers.get('last-modified');
            if (etag) showUpdates.etag = etag;
            if (lastModified) showUpdates.lastModified = lastModified;
            if (!show.artwork && parsed.artwork) showUpdates.artwork = parsed.artwork;
            if (!show.description && parsed.description) showUpdates.description = parsed.description;
            if (!show.author && parsed.author) showUpdates.author = parsed.author;
            await d.ref.set(showUpdates, { merge: true });
            updated++;
        } catch {
            // Keep refreshing remaining shows
        }
    }
    return { updated, newEpisodes };
}

export const podcastApi = onRequest(
    {
        region: 'us-central1',
        memory: '256MiB',
        timeoutSeconds: 20,
        minInstances: 0,
        maxInstances: 2,
        cors: true,
    },
    async (req, res) => {
        if (req.method !== 'POST' && req.method !== 'GET') {
            res.status(405).json({ ok: false, error: 'Method not allowed' });
            return;
        }
        const uid = await verifyAuth(req, res);
        if (!uid) return;

        const userRef = db.collection(`artifacts/${APP_ID}/users`).doc(uid);
        const body = req.method === 'POST' ? (req.body || {}) : (req.query || {});
        const action = String(body.action || '').trim();

        if (action === 'art') {
            const rawUrl = String(body.url || '').trim();
            if (!isSafeHttpUrl(rawUrl)) {
                res.status(400).json({ ok: false, error: 'Invalid artwork URL' });
                return;
            }
            // Downscale large Apple mzstatic thumbnails so data-URI payloads stay tiny (~8 KB)
            const fetchUrl = /mzstatic\.com\//i.test(rawUrl)
                ? rawUrl.replace(/\/\d+x\d+bb\.(jpg|png|webp)$/i, '/200x200bb.$1')
                : rawUrl;
            try {
                const upstream = await fetch(fetchUrl, {
                    redirect: 'follow',
                    signal: AbortSignal.timeout(6000),
                    headers: { 'User-Agent': UA, 'Accept': 'image/*,*/*;q=0.8' },
                });
                if (!upstream.ok) {
                    res.status(502).json({ ok: false, error: `Art HTTP ${upstream.status}` });
                    return;
                }
                const ct = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
                if (!ct.startsWith('image/')) {
                    res.status(415).json({ ok: false, error: 'Not an image' });
                    return;
                }
                const buf = Buffer.from(await upstream.arrayBuffer());
                if (!buf.length || buf.length > 350000) {
                    res.status(413).json({ ok: false, error: 'Image too large' });
                    return;
                }
                res.set('Cache-Control', 'private, max-age=86400');
                res.json({ ok: true, dataUrl: `data:${ct};base64,${buf.toString('base64')}` });
            } catch (err) {
                res.status(502).json({ ok: false, error: err?.message || String(err) });
            }
            return;
        }

        if (action === 'search') {
            const term = String(body.term || body.q || '').trim();
            if (!term) {
                res.status(400).json({ ok: false, error: 'Missing search term' });
                return;
            }
            try {
                const url = `https://itunes.apple.com/search?media=podcast&entity=podcast&limit=12&term=${encodeURIComponent(term)}`;
                const upstream = await fetch(url, { signal: AbortSignal.timeout(8000) });
                if (!upstream.ok) {
                    res.status(502).json({ ok: false, error: `iTunes search HTTP ${upstream.status}` });
                    return;
                }
                const data = await upstream.json();
                const results = (Array.isArray(data?.results) ? data.results : [])
                    .filter(r => r && isSafeHttpUrl(r.feedUrl))
                    .map(r => ({
                        title: String(r.collectionName || r.trackName || 'Podcast'),
                        author: String(r.artistName || ''),
                        feedUrl: String(r.feedUrl),
                        artwork: isSafeHttpUrl(r.artworkUrl600 || r.artworkUrl100) ? String(r.artworkUrl600 || r.artworkUrl100) : '',
                        genre: String(r.primaryGenreName || ''),
                        trackCount: Number(r.trackCount) || 0,
                    }));
                res.json({ ok: true, results });
            } catch (err) {
                res.status(502).json({ ok: false, error: err?.message || String(err) });
            }
            return;
        }

        if (action === 'subscribe') {
            const feedUrl = String(body.feedUrl || '').trim();
            if (!isSafeHttpUrl(feedUrl)) {
                res.status(400).json({ ok: false, error: 'Invalid podcast feed URL' });
                return;
            }
            try {
                const upstream = await fetch(feedUrl, {
                    redirect: 'follow',
                    signal: AbortSignal.timeout(10000),
                    headers: {
                        'User-Agent': UA,
                        'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
                    },
                });
                if (!upstream.ok) {
                    res.status(502).json({ ok: false, error: `Feed HTTP ${upstream.status}` });
                    return;
                }
                const xml = await upstream.text();
                const parsed = parsePodcastFeedXml(xml, feedUrl);
                if (!parsed || !parsed.episodes.length) {
                    res.status(422).json({ ok: false, error: 'No playable podcast audio episodes found in that feed.' });
                    return;
                }
                const podcastId = storyIdFromLink(feedUrl);
                const podRef = userRef.collection('podcasts').doc(podcastId);
                const podcast = {
                    id: podcastId,
                    title: parsed.title,
                    author: parsed.author,
                    description: parsed.description,
                    artwork: parsed.artwork,
                    siteUrl: parsed.siteUrl,
                    feedUrl,
                    etag: upstream.headers.get('etag') || '',
                    lastModified: upstream.headers.get('last-modified') || '',
                    lastFetchedAt: Date.now(),
                    addedAt: new Date().toISOString(),
                };
                await podRef.set(podcast, { merge: true });

                const epCol = podRef.collection('episodes');
                const refs = parsed.episodes.map(ep => epCol.doc(ep.id));
                const existing = await db.getAll(...refs);
                const batch = db.batch();
                const savedEpisodes = [];
                for (let i = 0; i < parsed.episodes.length; i++) {
                    const ep = parsed.episodes[i];
                    if (existing[i].exists) {
                        savedEpisodes.push({ id: ep.id, ...existing[i].data() });
                        continue;
                    }
                    const docData = {
                        ...ep,
                        podcastId,
                        podcastTitle: parsed.title,
                        played: false,
                        fetchedAt: Date.now(),
                    };
                    batch.set(refs[i], docData);
                    savedEpisodes.push(docData);
                }
                await batch.commit();
                res.json({ ok: true, podcast, episodes: savedEpisodes });
            } catch (err) {
                res.status(502).json({ ok: false, error: err?.message || String(err) });
            }
            return;
        }

        if (action === 'refresh') {
            try {
                const onlyId = body.podcastId ? String(body.podcastId).trim() : null;
                const force = !!body.force;
                const result = await refreshUserPodcasts(userRef, onlyId, force);
                res.json({ ok: true, ...result });
            } catch (err) {
                res.status(500).json({ ok: false, error: err?.message || String(err) });
            }
            return;
        }

        if (action === 'unsubscribe') {
            const podcastId = String(body.podcastId || '').trim();
            if (!/^[a-f0-9]{12,64}$/i.test(podcastId)) {
                res.status(400).json({ ok: false, error: 'Invalid podcastId' });
                return;
            }
            try {
                const podRef = userRef.collection('podcasts').doc(podcastId);
                const epsSnap = await podRef.collection('episodes').get();
                const batch = db.batch();
                epsSnap.docs.forEach(d => batch.delete(d.ref));
                batch.delete(podRef);
                await batch.commit();
                res.json({ ok: true });
            } catch (err) {
                res.status(500).json({ ok: false, error: err?.message || String(err) });
            }
            return;
        }

        res.status(400).json({ ok: false, error: 'Unknown action' });
    }
);

const FEED_XML_SNIFF_RE = /<(?:rss|feed|rdf:RDF)\b/i;
const GENERIC_FEED_TITLE_RE = /^(?:rss|rss\s*2\.0|rss\s*feed|atom|atom\s*feed|feed|xml|news\s*feed|subscribe)$/i;
const MAX_DISCOVER_BYTES = 512 * 1024;

function extractXmlFeedTitle(xml) {
    const match = String(xml || '').match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
    const raw = match?.[1]?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return raw || undefined;
}

function cleanPageTitle(raw) {
    const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return undefined;
    const primary = cleaned.split(/\s+[|—–]\s+/)[0]?.trim() || cleaned;
    return primary.length <= 80 ? primary : primary.slice(0, 80).trim();
}

async function fetchFeedText(targetUrl, timeoutMs = 7000) {
    const res = await fetch(targetUrl, {
        redirect: 'follow',
        headers: {
            'User-Agent': 'BriefRSS/1.0 (+https://brief.dautovic.com)',
            Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.5',
        },
        signal: AbortSignal.timeout(timeoutMs),
    });
    const finalUrl = res.url || targetUrl;
    if (!isSafeHttpUrl(finalUrl)) return null;
    if (!res.ok) return null;

    if (!res.body || typeof res.body.getReader !== 'function') {
        const text = await res.text();
        return { text: text.slice(0, MAX_DISCOVER_BYTES), finalUrl };
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let total = 0;
    let text = '';
    while (total < MAX_DISCOVER_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    try { await reader.cancel(); } catch {}
    return { text, finalUrl };
}

export const discoverFeed = onRequest(
    {
        region: 'us-central1',
        memory: '256MiB',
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
        const uid = await verifyAuth(req, res);
        if (!uid) return;

        const targetUrl = String(req.method === 'POST' ? (req.body?.url || '') : (req.query?.url || '')).trim();
        if (!isSafeHttpUrl(targetUrl)) {
            res.status(400).json({ ok: false, error: 'Invalid or disallowed URL' });
            return;
        }

        let origin;
        try {
            origin = new URL(targetUrl).origin;
        } catch {
            res.status(400).json({ ok: false, error: 'Invalid URL' });
            return;
        }

        try {
            const page = await fetchFeedText(targetUrl, 7000);
            if (page?.text) {
                if (FEED_XML_SNIFF_RE.test(page.text.slice(0, 1500))) {
                    res.json({ ok: true, url: page.finalUrl, title: extractXmlFeedTitle(page.text) });
                    return;
                }
                try {
                    origin = new URL(page.finalUrl).origin;
                    const { document } = parseHTML(page.text);
                    const pageTitle = cleanPageTitle(document.querySelector('title')?.textContent || '');
                    const links = Array.from(document.querySelectorAll('link[rel]')).filter((el) => {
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
                        const score = (el) => {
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
                            const resolved = new URL(href, page.finalUrl).href;
                            if (!isSafeHttpUrl(resolved)) continue;
                            const linkTitle = (link.getAttribute('title') || '').trim();
                            const title = linkTitle && !GENERIC_FEED_TITLE_RE.test(linkTitle) ? linkTitle : pageTitle;
                            res.json({ ok: true, url: resolved, title });
                            return;
                        } catch {
                            // Ignore malformed href.
                        }
                    }
                } catch {
                    // Fall through to common feed paths.
                }
            }

            for (const path of ['/feed', '/rss.xml', '/atom.xml']) {
                const candidate = `${origin}${path}`;
                if (!isSafeHttpUrl(candidate)) continue;
                try {
                    const feedRes = await fetchFeedText(candidate, 4500);
                    if (feedRes?.text && FEED_XML_SNIFF_RE.test(feedRes.text.slice(0, 1500))) {
                        res.json({ ok: true, url: feedRes.finalUrl, title: extractXmlFeedTitle(feedRes.text) });
                        return;
                    }
                } catch {
                    // Try next fallback path.
                }
            }

            res.status(404).json({ ok: false, error: 'No RSS or Atom feed found at that URL' });
        } catch (err) {
            res.status(502).json({ ok: false, error: err?.name || String(err) });
        }
    }
);
