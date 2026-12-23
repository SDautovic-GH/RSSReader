# Tasks: Today (RSSReader)

| Field | Value |
| :--- | :--- |
| **Document Type** | Task Registry & Operational Roadmap |
| **App Name** | Today — RSS Reader Web App (`today.dautovic.com`) |
| **Current Build** | Build 772 |
| **Status** | Active & Deployed |
| **Last Updated** | 2026-12-23 |

---

## 1. Immediate Next Steps / Active Sprint

- [ ] **Phase 0 Audio Hub Console setup (one-time):** (1) Enable Cloud Text-to-Speech API on `rss-reader-fyi`, (2) initialize Firebase Cloud Storage bucket `rss-reader-fyi.firebasestorage.app` in `us-central1` and add a 14-day delete lifecycle rule for prefix `voice-audio/`, and (3) review & apply `firestore.rules` in Firebase Console → Firestore Database → Rules.

- [ ] **Firebase Blaze billing sanity check:** Confirm spend at https://console.firebase.google.com/project/rss-reader-fyi/usage/details stays at ~\$0.00/mo under 15-minute `pollFeeds` + `304` `ETag`/`If-Modified-Since` caching.
- [ ] **Optional Firestore backups / PITR:** Decide whether to enable scheduled Firestore backups or Point-in-Time Recovery (~\$0.05–\$0.15/mo for `feeds`, `saved`, and `readLater`).
- [ ] **Retire `allorigins.win` fallback:** Remove `allorigins.win` once `extractArticle` and `pollFeeds` prove stable over 2+ weeks.
- [ ] **Update `Documentation/Today-PRD-v3.0.md`:** Record the Blaze backend topology, current unified neutral `#0a0a0a` dark desktop theme, and Media Cards updates.

---

## 2. Blocked / Open Questions

- *(None currently blocking)*

---

## 3. Completed Milestones

- [x] **Automated Voice (Neural TTS + Private Podcast RSS) & Lightweight Podcast Subscriptions (Build 772):** Deployed `synthesizeVoice` (Chirp 3 HD / WaveNet with hard 850k/3.5M free-tier monthly caps, 20k-char per-article cap, paywall snippet guard, ID3v2 stripping, native public audio passthrough), `voiceFeed` (token-protected private Podcast RSS feed), `podcastApi` (iTunes Search + RSS subscribe/refresh/unsubscribe), universal `audioUrl` detection across client + `pollFeeds`, separate **Automated Voice** and **Podcasts** areas (desktop sidebar + collapsed rail + mobile Audio tab), upgraded shared persistent Audio Mini-Player (Media Session API, ±15s, seek, speed, synced resume progress), and `firestore.rules` (validated dry-run, ready to apply in Console). *(Completed: 2026-12-23)*
- [x] **Media Cards Visual Overhaul & Ambient Photo Reflection (Builds 761–771):** Shipped YouTube-inspired solid photo cards with subtle top-fade transitions, pure-CSS `color`-blended ambient hero reflection, softened dark hover lifts, `referrerpolicy="no-referrer"` on external images, `fetchpriority="high"` on lead heroes, and desktop Today Reader Back-button scroll preservation. *(Completed: 2026-12-18)*
- [x] **Universal Reader Pipeline & 4-Store Read/Unread Sync (Builds 718–760):** Unified client/server Reader cleanup (`preCleanDocument` + `tidyArticle`), fixed end-to-end Mark Unread across `localStorage`, IndexedDB, Firestore, and History, deduplicated related-sources dropdowns, and polished collapsed desktop rail and mobile Media Cards. *(Completed: 2026-12-10)*
- [x] **Firebase Blaze Backend (Phases 0–3):** Deployed `extractArticle` and 15-minute `pollFeeds` Cloud Functions v2 (`firebase-functions/`), 7-day TTL `stories`, and 90-day TTL cross-device `history` with \$5/mo spend cap and 1-day Artifact Registry cleanup. *(Completed: 2026-11-27)*
- [x] **Inbound Newsletter Bridge (Build 368+):** Launched Cloudflare Email Routing (`newsletters@dautovic.com`) + `today-newsletter-bridge` Worker + `NEWSLETTER_KV` feed delivery. *(Completed: 2026-10-18)*

---

*Today (RSSReader) • Tasks • 2026-12-18*
