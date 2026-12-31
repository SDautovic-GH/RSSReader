# Tasks: Today (RSSReader)

| Field | Value |
| :--- | :--- |
| **Document Type** | Task Registry & Operational Roadmap |
| **App Name** | Brief — RSS Reader Web App (`brief.dautovic.com`) |
| **Current Build** | `v2026.12.31.6` (Today Build 804 retired) |
| **Status** | Active & Deployed |
| **Last Updated** | 2026-12-31 |

---

## 1. Immediate Next Steps / Active Sprint

- [x] **Phase 0 Audio Hub Console setup (one-time):** Cloud Text-to-Speech API enabled on `rss-reader-fyi`, Firebase Cloud Storage bucket `rss-reader-fyi.firebasestorage.app` initialized in `us-east1` with 14-day delete lifecycle rule on `voice-audio/`, and Firestore Rules verified active. *(Completed: 2026-12-23)*

- [x] **Brief clean rebuild & cutover (`brief.dautovic.com`, `app/`):** *(Completed: 2026-12-24)*
  - [x] **Phase 0:** Scaffold self-contained Svelte 5 + TypeScript + Vite app in `app/` as **Brief** (`brief.dautovic.com`; pure 2-pane + single-column layout, layered CSS tokens with 0 `!important`, dual `FirebaseAdapter`/`LocalAdapter`, read-only Firestore sync, `TodayV2DB`, root SW/manifest, native `<dialog>` sign-in). *(Completed: 2026-12-24)*
  - [x] **Phase 1 & 2 (Today Parity):** Fixed fresh-device `pullCloudStories` query (`orderBy('fetchedAt', 'desc'), limit(400)` on cold start + backlog merge + `cloud_stories_v2` migration key), added direct client-only fetchers for **Bluesky** and **Newsletter Bridge** (`clientFeeds.ts`), mirrored Today's exact **5-tab floating glass capsule** (`Unread` wave mark, `Bookmarks`, `Audio`, `Library`, `Search`) with standalone iOS viewport height lock (`lockMobileLayoutHeight`), clean status header, grouped Today view with Today-mirror **ghost-pill Jump Bar** + editorial `.cat-rule` section headers + ghost-pill `Mark N read` / `Mark All Read` + Undo, focused in-app **ReaderView** (floating Liquid Glass mobile bar, `Mark unread` top/bottom + `r` shortcut, Media-mode gradient body surface, edge-to-edge mobile photos, `extractArticle`, `tidyArticle`/`tidyEmail`, lightbox, scroll restore), **SearchSheet** (`/` & 5th tab), **AddFeedDialog** (Add + Edit Feed), **AddPodcastDialog**, single-line Podcast controls + synced **Intro Skip (`0/15/30/60s`)** + per-show speed, two-tab iOS-style **Settings** (`Settings` | `Feeds & Podcasts`) with **whole-app `App Zoom` (`100%–150%`)**, reading font, `Show source icons`, `Sort order`, `Deduplicate by title`, `Muted words` (`uiPrefs` sync), `Auto-Refresh`, `Article voice` & `Auto-mark read` (`voiceConfig` sync), and OPML import/export. *(Completed: 2026-12-24)*
  - [x] **Phase 3 (Audio Hub extras):** Queue reorder, paste-a-URL TTS, and showing the private `voiceFeed` RSS link inside Settings. *(Completed: 2026-12-24)*
  - [x] **Phase 4 (Cutover & Cleanup):** Deployed `discoverFeed` Cloud Function, removed the last CORS proxy from Brief (`v2026.12.24.53`), deleted Today-only root files (`index.html`, `sw.js`, root icons/manifest, `MajorRevisions/`, `tempCodeRunnerFile.ps1`, `scripts/check-rss.mjs`), replaced verifier with `scripts/check-brief.mjs`, and updated `AGENTS.md`. *(Completed: 2026-12-24)*
- [ ] **Optional manual backend deploy — Firebase Cloud Functions (`ce8022e`):** Deploy `firebase-functions/index.js` (server-side parity for Verge follow-topic cleanup + invisible-char/entity decoding) via `npx -y firebase-tools@latest deploy --only functions --project rss-reader-fyi`.
- [ ] **Optional manual backend deploy — Cloudflare Newsletter Worker (`34067c4`):** Deploy `proxy/cloudflare-newsletter-worker.js` (prefer `From:` header over SMTP bounce envelope) to Cloudflare Workers.
- [ ] **Windows Companion target (later):** Point Windows Companion to Brief once that environment is ready (weeks out).
- [ ] **Firebase Blaze billing sanity check:** Confirm spend at https://console.firebase.google.com/project/rss-reader-fyi/usage/details stays at ~\$0.00/mo under 15-minute `pollFeeds` + `304` `ETag`/`If-Modified-Since` caching.
- [ ] **Optional Firestore backups / PITR:** Decide whether to enable scheduled Firestore backups or Point-in-Time Recovery (~\$0.05–\$0.15/mo for `feeds`, `saved`, and `readLater`).

---

## 2. Blocked / Open Questions

- *(None currently blocking)*

---

## 3. Completed Milestones

- [x] **Story Card Header, Mobile Swipes & Icon Alignment (`v2026.12.31.1–v2026.12.31.6`):** Moved the story card meta/actions bar to the top of cards, ordered desktop triage icons right-to-left by frequency (`Star`, `Headphones`, `Bookmark`, `✓` furthest right), added mobile swipe-left Mark Read and swipe-right Read Later, hid the mobile inline `✓` button (keeping `Mark Read` inside the `•••` menu fallback), and aligned all source feed icons to `1em × 1em` (`0.85em` fallback dot) across Story Cards, Reader View, Desktop Sidebar, and Mobile Library so they scale with App Zoom and text scale. *(Completed: 2026-12-31)*
- [x] **Themes, Reader Controls, Scroll Anchoring & Sync Resilience (`v2026.12.27.2–v2026.12.29.12`):** Added Sepia theme, Line Spacing, desktop Reading Width, default playback speed, Hide social reposts, persisted played toggle, Reset theme; removed Compact and XL from Title/Text Size; fitted Feeds action pills and Playback speed row on one line; fixed Podcasts sidebar unplayed count mismatch, lazy RSS images, lead image suppression, and distorted `sizes=auto` images; added multi-touch pinch-to-zoom in Reader image lightbox; introduced `lib/scrollAnchor.ts` post-read alignment (`tick()` measurement); deduplicated shared modal styles into `styles/sheets.css`; added persistent pending read/unread sync queue with resume/refresh reconciliation; and auto-marked stories read on Read Later/Save (closing Reader on remove). *(Completed: 2026-12-29)*
- [x] **Brief Post-Migration Fixes, Newsletter Cleanup & Apple Pill Unification (`v2026.12.25.2–2026.12.26.5`):** Ported Today Build 804 universal Reader cleanup (`cleanStoryBody`) with client/server parity (`firebase-functions/index.js`), stripped empty Verge follow-topic lists, removed newsletter AT/monogram watermarks, bounce `From:` addresses, gift/support promos, and stale Read Later snapshots, fixed `subscribeHistory()` descending query (`orderBy('readAt', 'desc'), limit(500)`) + optimistic History updates, persisted active view across reloads (`brief_last_view_v1`), restored exact scroll position across all Reader return paths, lowered Reader title to `20px`, removed `"Read at {host}"` footer button, made desktop `Mark unread` icon-only, added breathing room above `Mark N read`, unified Jump Bar / Library / Audio Hub pills onto borderless Apple style, put header count inline & merged Podcasts controls onto one wrapping row, kept Listen Later `"x unplayed"` on one line, and added one-shot SW/client recovery for superseded hashed CSS during deploys. *(Completed: 2026-12-26)*
- [x] **Brief Apple HIG Dynamic Type Alignment & Design System (`v2026.12.24.44–46`):** Realigned all Brief typography across reading cards, Reader, Settings, Jump Bar, Sidebar, Podcasts, Audio Mini-Player, Search, dialogs, and dropdowns to the Apple HIG Dynamic Type scale (`27px` masthead, `24px` reader title — later lowered to `20px`, `20px` section/card/dialog titles, `19px` podcast titles, `17px` body, `16px` callout/inputs, `15px` subheadline/pills, `13px` footnote) with `TEXT_SCALE_VALUES` (`0.8824 / 1 / 1.1176 / 1.2353`), aligned desktop section header / jump pill text / story text on the `14px` left axis, and codified the standard (later consolidated into the global `personal-design-system` skill with Brief-specific rules in [Brief-PRD-v1.0.md](Brief-PRD-v1.0.md)). *(Completed: 2026-12-24)*
- [x] **Listen Later (Neural TTS + Private Podcast RSS) & Lightweight Podcast Subscriptions (Builds 772–774):** Deployed `synthesizeVoice` (Chirp 3 HD / WaveNet with hard 850k/3.5M free-tier monthly caps, 20k-char per-article cap, paywall snippet guard, ID3v2 stripping, native public audio passthrough), `voiceFeed` (token-protected private Podcast RSS feed), `podcastApi` (iTunes Search + RSS subscribe/refresh/unsubscribe + authenticated artwork fallback), universal `audioUrl` detection across client + `pollFeeds`, separate **Listen Later** and **Podcasts** areas (desktop sidebar + collapsed rail + mobile Audio tab), episode clearing & Hide/Show Played toggle, upgraded shared persistent Audio Mini-Player (Media Session API, ±15s, seek, speed, synced resume progress), and `firestore.rules` (validated dry-run). *(Completed: 2026-12-23)*
- [x] **Media Cards Visual Overhaul & Ambient Photo Reflection (Builds 761–771):** Shipped YouTube-inspired solid photo cards with subtle top-fade transitions, pure-CSS `color`-blended ambient hero reflection, softened dark hover lifts, `referrerpolicy="no-referrer"` on external images, `fetchpriority="high"` on lead heroes, and desktop Today Reader Back-button scroll preservation. *(Completed: 2026-12-18)*
- [x] **Universal Reader Pipeline & 4-Store Read/Unread Sync (Builds 718–760):** Unified client/server Reader cleanup (`preCleanDocument` + `tidyArticle`), fixed end-to-end Mark Unread across `localStorage`, IndexedDB, Firestore, and History, deduplicated related-sources dropdowns, and polished collapsed desktop rail and mobile Media Cards. *(Completed: 2026-12-10)*
- [x] **Firebase Blaze Backend (Phases 0–3):** Deployed `extractArticle` and 15-minute `pollFeeds` Cloud Functions v2 (`firebase-functions/`), 7-day TTL `stories`, and 90-day TTL cross-device `history` with \$5/mo spend cap and 1-day Artifact Registry cleanup. *(Completed: 2026-11-27)*
- [x] **Inbound Newsletter Bridge (Build 368+):** Launched Cloudflare Email Routing (`newsletters@dautovic.com`) + `today-newsletter-bridge` Worker + `NEWSLETTER_KV` feed delivery. *(Completed: 2026-10-18)*

---

*Brief (RSSReader) • Tasks • 2026-12-31*
