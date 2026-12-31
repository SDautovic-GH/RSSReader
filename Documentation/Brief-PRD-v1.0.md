# Brief — Product Requirements Document (v1.0)

| Field | Value |
| :--- | :--- |
| **Document Type** | Product Requirements Document (Living Reference) |
| **App Name** | Brief (`brief.dautovic.com`) |
| **Current Version** | `v2026.12.31.6` |
| **Stack** | Svelte 5 + TypeScript + Vite (`app/`), Firebase Blaze (`firebase-functions/`), Cloudflare Pages & Email Worker |
| **Design Standard** | Apple HIG Dynamic Type — global `personal-design-system` skill (+ Brief-specific rules in Section 9) |
| **Last Updated** | 2026-12-31 |

---

## 1. Product Overview & Core Principles

**Brief** is a fast, calm, personal RSS, social, newsletter, and podcast reader PWA replacing legacy Today (Build 804, retired 2026-12-24).

| Principle | Requirement |
| :--- | :--- |
| **The "Calm App" Mandate** | Nothing on screen shifts unexpectedly during background refreshes; elements move only on direct user action. |
| **Desktop + Mobile Parity** | Every visual, color, typography, and behavioral change lands on both desktop and mobile in the same commit, respecting only intentional platform differences (`#0a0a0a` desktop dark vs. `#000000` mobile OLED; mobile `•••` popover vs. desktop inline triage icons). |
| **Zero CORS Proxies** | All RSS polling, article extraction, feed discovery, podcast APIs, and neural TTS run server-side through Firebase Cloud Functions. Only Bluesky and the Newsletter Bridge Worker are fetched directly (both send CORS headers). |
| **Universal-First Reader Cleanup** | Reader cleanup and media handling apply universally across all feeds (zero domain-gated hacks) and stay aligned across `firebase-functions/index.js` (`preCleanDocument`) and `app/src/lib/tidyArticle.ts`. |
| **Apple HIG Typography & Clean CSS** | Follow the global `personal-design-system` skill: `0 !important`, `0 text-decoration: underline`, pill-shaped buttons (`9999px`), 1x monitor font rounding gated to `max-resolution: 1.25dppx`, and exact device media queries. |

---

## 2. Architecture & Module Map (`app/src/`)

| Layer | Files | Responsibility |
| :--- | :--- | :--- |
| **Entry & Types** | `main.ts`, `App.svelte`, `types.ts`, `vite-env.d.ts` | Mount root shell, top-level view orchestration, shared domain interfaces. |
| **State** | `state/app.svelte.ts`, `state/audio.svelte.ts` | Reactive Svelte 5 rune stores for stories, buckets, Top Stories, reading prefs, podcasts, Listen Later queue, and persistent audio playback (`Media Session API`). |
| **Adapters** | `adapters/types.ts`, `adapters/firebase.ts`, `adapters/local.ts` | `DataAdapter` interface with dual cloud (`FirebaseAdapter`: Firestore + Cloud Functions) and offline preview (`LocalAdapter`: IndexedDB/sample seed) implementations. |
| **Engine** | `engine/clientFeeds.ts`, `engine/topStories.ts` | Direct client fetchers for Bluesky & Newsletter Bridge; habit-based Top Stories ranking engine (30-day reading tally + consensus + recency, max 2/source). |
| **Storage** | `storage/boot.ts`, `storage/db.ts` | Synchronous pre-paint boot prefs (`localStorage` key `today_v2_boot`), CSS custom property application, and IndexedDB wrapper (`TodayV2DB`, v1). |
| **Utilities** | `lib/feedShortcuts.ts`, `lib/hash.ts`, `lib/mobileViewport.ts`, `lib/sanitize.ts`, `lib/scrollAnchor.ts`, `lib/tidyArticle.ts`, `lib/version.ts` | Feed input normalization (`@handle`, `medium:`, `youtube:`), OPML import/export, SHA-256 hashing, standalone iOS viewport height lock, DOMPurify/URL sanitization, post-read scroll anchoring, universal Reader cleanup, and `APP_VERSION`. |
| **Components** | `Sidebar.svelte`, `MobileTabBar.svelte`, `StoryPreviewCard.svelte`, `ReaderView.svelte`, `AudioHubView.svelte`, `AudioMiniPlayer.svelte`, `SearchSheet.svelte`, `SettingsDialog.svelte`, `AddFeedDialog.svelte`, `AddPodcastDialog.svelte`, `SignInDialog.svelte`, `UndoToast.svelte`, `Icon.svelte` | Focused UI components using native `<dialog>` sheets and top-layer `popover="auto"` menus. |
| **Styles** | `styles/layers.css`, `styles/tokens.css`, `styles/base.css`, `styles/selects.css`, `styles/sheets.css` | CSS cascade layer order, light/dark/sepia color tokens, font stacks, optical sizing, native `<select>` progressive enhancement (`base-select` on desktop, native picker on iOS), and shared modal/sheet styles. |

---

## 3. Views & Navigation

| Surface | Behavior |
| :--- | :--- |
| **Desktop 2-Pane Layout** | Collapsible left sidebar (expanded list or compact icon rail with optically centered badges & active accent fill) + sticky top header + centered single-column reading stream or Reader pane. |
| **Mobile 5-Tab Floating Capsule** | Fixed bottom Liquid Glass capsule (`Unread`, `Bookmarks`, `Audio`, `Library`, `Search`) respecting `lockMobileLayoutHeight()` for iOS Safari 115% zoom. Double-tapping a multi-tab screen (`Bookmarks`, `Audio`) toggles between its sub-tabs. |
| **Unread (Grouped Home)** | Groups unread stories by section order (with optional **Top Stories** section first), paired with a horizontal ghost-pill **Jump Bar** (desktop `14px` left axis aligned with section title and story text), `Mark N read` per section, and `Mark All Read` with Undo toast. |
| **Top Stories** | Purely habit-based (no hardcoded authority tables): scores recent unread stories using the user's 30-day reading tally (synced via `uiPrefs.readingTally` + History fallback), multi-feed consensus, and recency, capped at 2 stories per source. Toggleable in Settings. |
| **Bookmarks & History** | Sub-tabs for **Read Later**, **Saved**, and **History** (cross-device 90-day reading archive). |
| **Library (Mobile)** | Compact folder/feed browser with quick `Add Feed` / `Add Podcast` actions, per-feed pre-fetch toggle, intro-skip dropdown, and delete action. |
| **Search (`/` & 5th tab)** | Top-anchored Spotlight-style `<dialog>` (fixed header, dynamic results height) searching across Unread, Read Later, Saved, Listen Later, Podcasts, and History with scope chips. |

---

## 4. Reading Experience & Story Cards

| Feature | Specification |
| :--- | :--- |
| **Card Anatomy** | Optional repost attribution pill, single compact **top header** (`[Icon · Source · Time]` left + triage actions right), headline/excerpt (or merged title + excerpt), optional quoted/reposted card (`.social-parent-card` with `flow-root` wrapping), and optional media. Source favicons scale at `1em × 1em` (`.source-dot` fallback `0.85em`) across cards, Reader View, Sidebar, and Library so icons align with the source name font and scale with App Zoom / text scale. |
| **Triage Controls** | **Desktop:** inline actions ordered right-to-left by frequency — `Star` (Save), `Headphones` (Listen Later), `Bookmark` (Read Later), `✓` (Mark Read furthest right; `34×32px` buttons; `14px` meta). **Mobile:** `•••` (`36×34px` button; `15px` meta) opening a native top-layer `popover="auto"` frosted menu (includes `Mark Read` fallback, opens downward by default, flips near bottom bar, synchronous `onbeforetoggle` prevents click-through), paired with **swipe-left Mark Read** and **swipe-right Read Later**. Adding to Read Later or Saved auto-marks unread stories read; removing the active story in Reader closes Reader. |
| **Picture Modes** | `Off`, `Small` (right-floating thumbnail inside `display: flow-root`), and `Large` (default, full-width 16:9 card image). |
| **Social Formatting** | Bolds the opening sentence/lead (first ~8 words) when no separate title exists, respects separate **Social Preview Lines** (default `10`) vs. **Preview Lines** (default `4`), and preserves quoted/reposted cards. |
| **In-App `ReaderView`** | Focused distraction-free reader (`20px` title, `17px` prose, `Sepia` theme + `Line Spacing` + desktop `Reading Width`), floating Liquid Glass mobile toolbar, **Mark unread** button (icon-only on desktop and mobile; `r` shortcut), no `"Read at {host}"` footer button (linked headline opens the original article), `extractArticle` on-demand Tier B fetch, `tidyArticle` cleanup, image lightbox with multi-touch **pinch-to-zoom**, and scroll position restore on Back. |

---

## 5. Audio Hub (Listen Later & Podcasts)

| Feature | Specification |
| :--- | :--- |
| **Listen Later (Neural TTS)** | Uses Cloud TTS (`synthesizeVoice`, Chirp 3 HD / WaveNet with monthly free-tier caps, paywall snippet guard, and Cloud Storage MP3 caching) plus native public audio passthrough when feeds include an enclosure. |
| **Queue Extras** | Reorder queue via `chevron-up` / `chevron-down` buttons (`reorderVoiceQueue` persisting sequential `order: 1..N`); **+ Add URL** inline form (`addVoiceUrl`) that extracts article metadata/content via `extractArticle` and queues TTS or native audio; **Show/Hide played** toggle. |
| **Private Podcast RSS** | Settings → Voice & Audio shows the token-protected `voiceFeed` RSS URL (`?u=...&t=...`) with auto-load, **Copy link** (`Copied` feedback), and **Rotate token** (with confirmation). |
| **Podcasts** | iTunes Search + RSS subscribe/refresh/unsubscribe via `podcastApi`; full-width `All Podcasts (N)` filter and sort (`Most recent`, `Oldest first`, `By podcast`) on Row 1; subbar with per-show **Intro Skip (`0/15/30/60s`)**, **Show/Hide played**, `+ Add Podcast`, and `↻ Refresh`; artwork proxy fallback. |
| **Persistent Mini-Player** | `AudioMiniPlayer` floats across all views (swiping/collapsing to compact pill), integrates Media Session API (lock-screen/background controls), ±15s skip, seek slider, per-show speed, and synced resume positions. |

---

## 6. Data, Sync & Backend (`rss-reader-fyi`)

| Component | Purpose |
| :--- | :--- |
| **4-Store Read/Unread Lockstep** | Every read/unread change updates `localStorage`, IndexedDB (`TodayV2DB`), Firestore `state/readState.readHashes` (`arrayUnion`/`arrayRemove`), and `history` in sync. |
| **`pollFeeds`** | 15-minute Cloud Scheduler tick (`us-central1`, Node 22, `512 MiB`, `minInstances: 0`, `maxInstances: 1`) honoring per-user `autoRefresh` and `ETag` / `If-Modified-Since` (`304` skip). Writes `users/{uid}/stories` (7d TTL). |
| **`extractArticle`** | Auth-protected, SSRF-guarded `@mozilla/readability` + `linkedom` extractor returning `{ ok, title, byline, content, wordCount, ogImage, audioUrl }`. |
| **`synthesizeVoice`** | Auth-protected TTS synthesizer + `getToken` / `rotateToken` / `deleteAudio` actions. |
| **`voiceFeed`** | Token-protected private Podcast RSS feed (`timingSafeEqual` token check) synced from `users/{uid}/voiceQueue`. |
| **`podcastApi`** | Auth-protected iTunes Search, RSS subscribe/refresh/unsubscribe, and artwork proxy. |
| **`discoverFeed`** | Auth-protected, SSRF-guarded RSS/Atom autodiscovery (`<link rel="alternate">` + `/feed`, `/rss.xml`, `/atom.xml` fallbacks), replacing all client CORS proxies. |
| **Direct Client Feeds** | Bluesky public API and `today-newsletter-bridge` Cloudflare Worker (`proxy/cloudflare-newsletter-worker.js`). |
| **Ops & Cost Guardrails** | \$5/mo Cloud Run Functions spend cap, `minInstances: 0`, 1-day Artifact Registry cleanup, Firestore TTL on `stories.expireAt` (7d) and `history.expireAt` (90d). |

---

## 7. Settings & Feed Management

Responsive master-detail native `<dialog>` — **2-pane sidebar + detail** on desktop (`840px` modal, auto-collapses via `@container` below `680px`) and **2-level iOS drill-down** (`root` category list → `detail` with `< Settings` pill back button) on mobile:

| Group | Category | Settings |
| :--- | :--- | :--- |
| **Preferences** | **Appearance** | **Theme** (`Auto` / `Light` / `Dark` / `Sepia`), **App Zoom** (`100%–150%`, default `110%`), **Font** (`San Francisco`, `Inter`, `Georgia`, `Charter`, `Rounded`), **Title Size** & **Text Size** (`Default` / `Large`), **Line Spacing** (`Default` / `Relaxed`), **Reading Width** (desktop only: `Narrow` / `Standard` / `Wide`), **Show source icons**. |
| **Preferences** | **Reading & Cards** | **Top Stories** toggle, **Pictures** (`Off` / `Small` / `Large`), **Merge heading with text**, **Feed preview lines** (default `4`), **Social preview lines** (default `10`), **Sort order** (default `Oldest first`), **Deduplicate by title**, **Hide social reposts** (default off), **Muted words** chip manager. |
| **Preferences** | **Voice & Audio** | **Voice** (Chirp 3 HD / WaveNet), **Default playback speed** (`1×` / `1.25×` / `1.5×` / `1.75×` / `2×`), **Auto-mark read when finished**, **Show played episodes** (persisted), **Private Podcast RSS** (Copy / Rotate token). |
| **Library** | **Feeds** | Add feed (`@handle`, `medium:`, `youtube:`, bare URL autodiscovery via `discoverFeed`), **OPML import & export**, section ordering (up/down), per-feed pre-fetch / edit / remove. |
| **Library** | **Podcasts** | Add podcast, per-show intro skip (`0/15/30/60s`) & unsubscribe. |
| **System** | **General & Account** | **Auto-Refresh** interval, full-width email & counts, Sync, Sign Out, Reset display defaults. |

---

## 8. Build, Versioning & Verification

| Step | Command / Rule |
| :--- | :--- |
| **Deploy (`brief.dautovic.com`)** | Pushing `app/` to `origin/main` auto-deploys via Cloudflare Pages (`Root directory: app`, `Build command: npm run build`, `Build output directory: dist`). |
| **Deploy Cloud Functions** | `npx -y firebase-tools@latest deploy --only functions --project rss-reader-fyi` (keep source in `firebase-functions/`, never root `functions/`). |
| **Version Sync** | Bump `APP_VERSION` in `app/src/lib/version.ts` (`'YYYY.MM.DD.N'`) and match `CACHE_NAME = 'brief-YYYY.MM.DD.N'` in `app/public/sw.js` on every deployable change. |
| **Verification Gate** | `node scripts/check-brief.mjs --smoke` — verifies version sync, `0 !important` / `0 text-decoration: underline` / `0` CORS proxies, `node --check firebase-functions/index.js`, `svelte-check`, `vite build`, and 4 headless Chrome viewports (`desktop-dark`, `desktop-light`, `mobile-dark`, `mobile-light`). |

---

## 9. Brief-Specific Design & Layout Rules

Global typography, colors, pill buttons, media queries, and Settings patterns live in the **`personal-design-system`** skill. This section records only Brief-specific overrides and layout contracts:

| Area | Brief-Specific Rule |
| :--- | :--- |
| **Podcast Headline** | `19px` (`calc(19px * var(--title-scale, 1) * var(--app-zoom, 1))`) for podcast episode card titles (`AudioHubView`). |
| **Neutral Button Tokens & Focus Ring** | Dark: `#151515` rest / `#1c1c1c` hover / `#1f1f1f` active / `#101010` recessed. Light: `#f6f7f9` rest / `#eff1f5` hover / `#e8ecf2` active / `rgba(0,0,0,0.035)` recessed. Hairline `1px solid var(--accent)` `:focus-visible` ring (`outline-offset: 1px`). Plain same-size (`inherit`) tabular counts on `.jump-pill` (no nested count pill) and unified recessed `.zoom-stepper` (`- 100% +`). |
| **Desktop & Mobile Axes** | Unified `--header-h: 72px` desktop header (`padding-inline: 28px 20px`), `content-inner` (`16px 14px 56px`), `.jump-bar` (`4px 0 18px`), `.cat-header` (`4px 14px 8px`), story cards, Audio Hub toolbars/cards, and Reader (`max-width: 704px`) share exact left (`28px`) and right (`732px`) visual axes. Collapsed `Unread` circle, expanded `Unread` pill (`padding: 19px 12px 16px`), and the jump bar share one `38px` horizontal centerline below the header divider. Mobile uses symmetrical `14px` axes (`header-inner: 10px 7px 10px 14px`, top `card-meta: 10px 6.5px 4px 14px`, desktop `10px 5.5px 4px 14px`) with `14px`-inset card hairlines. |
| **Section Actions & Jump Bars** | `.cat-end` uses `padding: 12px 14px 0;` for breathing room above `Mark N read`. **Saved**, **Read Later**, and **History** intentionally omit jump bars. |
| **Audio Hub Controls** | Podcasts controls (`All Podcasts`, sort dropdown, `Show played`, add/refresh) share one wrapping flex row so `Show played` sits inline next to sort on desktop and wraps cleanly on mobile. Listen Later `.toolbar-meta` (`"x unplayed"`) and `.pill-btn` use `white-space: nowrap`. |
| **Reader Newsletter Styling** | `.reader-prose.is-newsletter` applies universal table/cell/list/image/tweet-embed styling (zero `!important`). |
| **View Persistence, Scroll Restore & Anchoring** | Active `{ view, folder, feedUrl, mobileTab }` persists in `localStorage` (`brief_last_view_v1`) across reloads. `closeStory()` restores exact `savedScrollTop` after `tick()` + `requestAnimationFrame()` on every return path (top Back, footer Back, active bottom tab, or same sidebar view). Marking a scrolled card or section read uses `lib/scrollAnchor.ts` after `tick()` to align the next item cleanly from the top. Pending read/unread writes persist in a local sync queue and reconcile on resume/refresh. |

---

*Brief • PRD v1.0 • 2026-12-31*
