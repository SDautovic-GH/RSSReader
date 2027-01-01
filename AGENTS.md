# AGENTS.md

Universal AI agent operating instructions for `RSSReader` — **Brief** (`brief.dautovic.com`, `app/`).
Legacy **Today** (`today.dautovic.com`, Build 804 root `index.html`) was retired on 2026-12-24 in favor of the self-contained Svelte 5 + TypeScript + Vite app in `app/`.
This file governs autonomous AI coding assistants across all platforms (Google Antigravity, Anthropic Claude Code, Gemini, OpenAI Codex, Cursor, GitHub Copilot).

---

## 1. System Navigation & Sources of Truth

Always consult the project documentation before modifying any code:

| Document | Purpose |
| :--- | :--- |
| **[Documentation/Brief-PRD-v1.0.md](Documentation/Brief-PRD-v1.0.md)** | Brief PRD v1.0: architecture/module map, views, Reader pipeline, Audio Hub, Brief-specific design/layout rules, backend topology, and settings catalog. |
| **`personal-design-system` skill** | Global design system baseline: Apple HIG Dynamic Type scale, 1x vs HiDPI rounding, neutral `#0a0a0a` / `#000000` palette, pill buttons, native `<select>`, and master-detail Settings. |
| **[Documentation/Tasks.md](Documentation/Tasks.md)** | Rolling task registry: open follow-ups, blockers, and major completed milestones (maintained automatically by agents). |
| **[Documentation/Blaze-Backend-Architecture-Plan.md](Documentation/Blaze-Backend-Architecture-Plan.md)** | Firebase Blaze backend architecture (`extractArticle`, `pollFeeds`, `synthesizeVoice`, `voiceFeed`, `podcastApi`, `discoverFeed`, 7d/90d Firestore TTL) and cost guardrails. |
| **[Documentation/Dark-Theme-Colors-Proposal.md](Documentation/Dark-Theme-Colors-Proposal.md)** | Preferred unified neutral `#0a0a0a` desktop dark canvas (`#191919` opaque header divider, `#000000` mobile OLED) and `#5d8cd7` story link contrast decision. |
| **[Documentation/Newsletter-Bridge-and-Multiuser.md](Documentation/Newsletter-Bridge-and-Multiuser.md)** | Cloudflare Email Routing + `today-newsletter-bridge` Worker + KV newsletter-to-RSS bridge and multi-tenant isolation. |

---

## 2. Non-Negotiable Repository Invariants

| Invariant | Rule |
| :--- | :--- |
| **Standalone RSS Repo** | `~/Developer/RSSReader` (Windows: `C:\.Developer\RSSReader\`) is a standalone repository for Brief (`app/`). Never touch `APPS\RSSReader\` in `ScriptLibrary` during web app work. |
| **Firebase Functions Folder (`firebase-functions/`)** | **Never name the Firebase Functions folder `functions/` at the repo root.** Cloudflare Pages automatically compiles any root `functions/` directory as Cloudflare Pages Functions, breaking deploys. Keep Firebase Functions in `firebase-functions/` (`firebase.json` `"source": "firebase-functions"`). |
| **Pure Markdown Documentation** | Documentation files use pure Markdown tables (`\| Key \| Value \|`), never YAML front-matter (`--- ... ---`). File naming follows hyphenated conventions (`<Name>-<Type>-v<X.Y>.md`). |
| **Cross-OS Sync & Deploy Pipeline** | Pushing `app/` to `origin/main` automatically deploys `https://brief.dautovic.com` via Cloudflare Pages (`Root directory: app`, `Build command: npm run build`, `Build output directory: dist`). Deploy Firebase Cloud Functions separately via `npx -y firebase-tools@latest deploy --only functions --project rss-reader-fyi`. Never edit in cloud drive mirrors. |
| **The "Calm App" Mandate** | In Today and card views, nothing on screen may move unexpectedly. Elements only move upon the user's direct, instantaneous action. |
| **Device Detection vs CSS Consistency** | Phone CSS must be scoped to `@media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse)`. Desktop CSS must be scoped to `@media (min-width: 901px), (hover: hover) and (pointer: fine)`. Never use raw width-only media queries for desktop layouts. |
| **Desktop + Mobile Styling Parity** | Any visual, card, gradient, color, or behavior change must be updated for **both** desktop and mobile in the same change — even if the user shares a screenshot from only one device. Only scope to one platform when explicitly asked or for documented differences (such as `#000000` mobile OLED vs `#0a0a0a` desktop, or mobile-only footer sizing). |
| **Comment & Code Hygiene ("Why, Not When")** | Comments state the reason or invariant in 1–3 lines. Never include build numbers, dates, user quotes, or historical narration in code comments; track history in docs. Delete replaced code in the same change. |
| **Design System & Dark Palette** | Follow the Apple HIG Dynamic Type scale and invariants in the global **`personal-design-system`** skill (plus Brief-specific rules in **[Documentation/Brief-PRD-v1.0.md](Documentation/Brief-PRD-v1.0.md)** Section 9): `27px` masthead, `20px` reader title, `20px` section/card/dialog titles, `19px` podcast titles, `17px` body, `16px` callout/inputs, `15px` subheadline/pills, `13px` footnote; `round(nearest, ..., 1px)` gated to `max-resolution: 1.25dppx`; `0 !important`, `0 text-decoration: underline`, all buttons borderless pill-shaped `9999px` with transparent borders, no inset highlight, `1px` `:focus-visible` ring, plain same-size tabular counts on `.jump-pill`, selective `--accent` icon tinting, and unified recessed `.zoom-stepper`. **Preferred desktop dark canvas:** unified pure neutral **`#0a0a0a`** (`#191919` opaque header divider, `#161616` story hairlines, `#131313` hover lift, `#0d0d0d` quoted cards, `#1f1f1f` pane borders, `#2a2a2a` byline rules). Mobile dark mode stays pure OLED **`#000000`**. Use `--accent: #4d7cc7` (`#3d6bb0` light) and `#5d8cd7` for dark-mode links. |
| **Auto-Stamped Build Versioning** | `APP_VERSION` (`app/src/lib/version.ts`) and `dist/sw.js` `CACHE_NAME` are auto-stamped at build time by `app/vite.config.ts` from UTC date + short commit SHA (`YYYY.MM.DD-<sha>`). Never manually bump version numbers in `version.ts` or `public/sw.js`. |
| **Zero CORS Proxies in Brief** | All RSS polling, article extraction, podcast APIs, feed discovery, and TTS run server-side through Firebase Cloud Functions. Only Bluesky and the Newsletter Bridge Worker are fetched directly (both send CORS headers). Never re-introduce `allorigins.win` or `still-shadow` in `app/src/`. |
| **Universal-First Reader Pipeline** | All Reader cleanup and media handling must apply universally across all feeds (zero domain-gated hacks) and stay in sync across `firebase-functions/index.js` (`preCleanDocument`) and Brief's Reader cleanup (`app/src/lib/tidyArticle.ts`). |
| **Read/Unread Persistence Invariant** | Any read/unread state change must update all four stores in lockstep: `localStorage`, IndexedDB, Firestore `state/readState.readHashes` (`arrayUnion` / `arrayRemove`), and `readArchive` (History). |
| **Task Registry Maintenance** | Keep [Documentation/Tasks.md](Documentation/Tasks.md) updated automatically whenever open tasks/blockers are added or resolved, or when a major milestone ships. Skip logging minor one-off UI/CSS tweaks. |

---

## 3. Firebase Blaze Backend Architecture (`rss-reader-fyi`)

- **`extractArticle` (`us-central1`, Node 22, 512 MiB, `minInstances: 0`, `maxInstances: 2`):** HTTPS v2 function verifying Firebase Auth ID tokens, blocking SSRF/private IPs, running `@mozilla/readability` + `linkedom`.
- **`pollFeeds` (`us-central1`, Node 22, 512 MiB, `minInstances: 0`, `maxInstances: 1`):** 15-minute Cloud Scheduler tick honoring each user's `state/uiPrefs.autoRefresh` interval and `ETag` / `If-Modified-Since` (`304` skip). Writes stories to `users/{uid}/stories` (7-day TTL on `expireAt`).
- **`synthesizeVoice` (`us-central1`, Node 22, 512 MiB, `minInstances: 0`, `maxInstances: 2`):** Cloud TTS (Chirp 3 HD / WaveNet with free-tier caps), Cloud Storage MP3 caching, `getToken`/`rotateToken`/`deleteAudio` actions.
- **`voiceFeed` (`us-central1`, Node 22, 256 MiB, `minInstances: 0`, `maxInstances: 2`):** Token-protected private Podcast RSS feed synced from `users/{uid}/voiceQueue`.
- **`podcastApi` (`us-central1`, Node 22, 512 MiB, `minInstances: 0`, `maxInstances: 2`):** iTunes Search, RSS subscribe/refresh/unsubscribe, and artwork proxy.
- **`discoverFeed` (`us-central1`, Node 22, 256 MiB, `minInstances: 0`, `maxInstances: 2`):** Auth-protected RSS/Atom autodiscovery (`<link rel="alternate">` + `/feed`, `/rss.xml`, `/atom.xml` fallbacks), replacing client CORS proxies.
- **`history` (`users/{uid}/history`, 90-day TTL on `expireAt`):** Metadata-only (~1 KB/doc) cross-device Reading History synced into local IndexedDB.
- **Billing & Ops Guardrails:** \$5/month hard spend cap on Cloud Run Functions; 1-day Artifact Registry image cleanup policy; **never** set `minInstances > 0`; Firestore TTL policies active on `stories.expireAt` and `history.expireAt`.

---

## 4. Platform Pitfalls & Dead Ends (DO NOT REPEAT)

| Pitfall / Dead End | Root Cause & Mandate |
| :--- | :--- |
| **Root `functions/` Breaks Cloudflare Pages** | Cloudflare Pages mistakes `functions/` for Pages Functions. Always keep Firebase Functions in `firebase-functions/`. |
| **1x Monitor Font Rounding on HiDPI** | Unconditional `round(nearest, ..., 1px)` collapses 1% App Zoom steps on Retina/iPhone. Always gate `round()` to `@media (max-resolution: 1.25dppx)`. |
| **iOS Native `<select>` Double Right Padding** | Adding `padding-inline-end: 24px` unconditionally bloats native iOS Safari selects. Apply custom chevron padding only inside `@supports not (appearance: base-select)` and use `field-sizing: content`. |
| **iPhone Safari 115% Zoom & Viewport Deception** | User runs Safari Page Zoom at 115%. Fixed bottom bars/overlays must respect `lockMobileLayoutHeight()` — never suggest disabling 115% zoom. |
| **Dark `#0b0d10` Sidebar Stripe & Cool `#16191f` Washout** | Superseded by unified pure neutral `#0a0a0a` across desktop sidebar, header, and reading panes. |

---

## 5. Operational Verification Protocol

Before declaring any task, bugfix, or deploy complete:

1. **Run `scripts/check-brief.mjs`:**
   - Use `node scripts/check-brief.mjs --smoke` (or without `--smoke` for fast checks).
   - Verifies `APP_VERSION` ↔ `app/public/sw.js` `CACHE_NAME` sync, `0 !important` / `0 text-decoration: underline` / `0` CORS proxies in `app/src/`, `node --check firebase-functions/index.js`, `npm run check && npm run build` in `app/`, and 4 headless Chrome viewports (`desktop-dark`, `desktop-light`, `mobile-dark`, `mobile-light`) for zero uncaught errors and zero horizontal overflow.
2. **Clean Git State:**
   Ensure `git status` reports only intended files modified, with zero stray temp files or unvetted diffs.
3. **Commit & Push to `origin/main` (Always):**
   - Never leave completed changes local-only. After `check-brief.mjs` passes, automatically stage, commit (with the `Brief vYYYY.MM.DD.N: ...` summary), and `git push origin main` so Cloudflare Pages deploys `https://brief.dautovic.com` immediately.
   - If the push is rejected because `origin/main` moved ahead, fetch/rebase cleanly, bump `APP_VERSION` + `CACHE_NAME` if another commit already took that number, re-run `check-brief.mjs --smoke`, and push.
   - In the final reply, always include the pushed commit SHA and `APP_VERSION` (and note if changes were intentionally kept local).
