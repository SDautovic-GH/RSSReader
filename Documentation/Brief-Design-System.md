# Brief Design System

| Field | Value |
| :--- | :--- |
| **Document Type** | Design System & Typography Standard |
| **App Name** | Brief (`brief.dautovic.com`, `app/`) |
| **Standard Baseline** | Apple Human Interface Guidelines (Dynamic Type) + global `personal-design-system` skill |
| **Version** | `v2026.12.26.5` |
| **Last Updated** | 2026-12-26 |

---

## 1. Typography — Apple HIG Dynamic Type Scale

All Brief base font sizes follow Apple HIG Dynamic Type roles. Structural chrome scales with `--app-zoom` only, while reading content (headlines, body copy, merged copy, social leads, podcast cards, and card metadata) also scales with `--title-scale` or `--text-scale`.

| HIG Role | Base Size | CSS Formula | Where Used |
| :--- | :---: | :--- | :--- |
| **Title 1 (Masthead)** | `27px` desktop / `clamp(20px, 5.9vw, 24px)` mobile | `calc(27px * var(--app-zoom, 1))` | Screen header titles (`.header-title`, date masthead) |
| **Title 2 / Reader Title** | `20px` | `calc(20px * var(--title-scale, 1) * var(--app-zoom, 1))` | Reader article title (`.reader-title`, lowered from `24px` in `v2026.12.25.9` to stay calm and proportional with cards) |
| **Title 3** | `20px` | `calc(20px * var(--app-zoom, 1))` (chrome) / `* var(--title-scale, 1)` (cards) | Section titles (`.cat-title`, bold Title Case, `--text-1`), card headlines (`.card-title`), Settings / Add Feed / Add Podcast dialog titles, empty-state titles |
| **Podcast Headline** | `19px` | `calc(19px * var(--title-scale, 1) * var(--app-zoom, 1))` | Podcast episode card titles (`AudioHubView`) |
| **Body** | `17px` | `calc(17px * var(--text-scale, 1) * var(--app-zoom, 1))` | `body` base, story previews, Reader prose, merged title/excerpt inline leads (`--title-scale` on bold lead), social lead, Mobile Library folder rows, Sidebar brand |
| **Callout** | `16px` | `calc(16px * var(--app-zoom, 1))` | Settings row labels/values/actions, feed names, Sidebar primary nav, Mobile Library feed rows, Search result titles, all text `<input>` fields (also prevents iOS Safari auto-zoom on focus) |
| **Subheadline** | `15px` | `calc(15px * var(--app-zoom, 1))` | Jump bar pills, `Mark read` / `Mark All Read` / `Sort` / Settings pills, segmented controls, native `<select>` dropdowns & `<option>` items, Sidebar folders/feeds/dock buttons, quoted post body, Audio mini-player track title, Reader back & footer pills, Podcast filter/sort controls, Undo toast |
| **Footnote** | `13px`–`13.5px` | `calc(13px * var(--app-zoom, 1))` (or `* var(--text-scale, 1)` in cards) | Top header subtitle, section counts (`13.5px`), Settings section labels/hints/folder headers, card source/time footer & repost pill, quoted post header (`14px`), Audio mini-player subtitle/controls, Search metadata & scope chips (`13.5px`), Reader metadata (`13.5px`) |
| **Micro Chrome** | `9px`–`11px` | Fixed `px` | Collapsed sidebar rail labels (`10px`–`10.5px`), unread badges (`9px`–`10px`), build stamp (`11px`) |

### User Text & Title Scale Multipliers (`TEXT_SCALE_VALUES`)

Defined in `app/src/storage/boot.ts` and mirrored in `app/index.html` pre-paint script. Both **Title Size** (`--title-scale`) and **Text Size** (`--text-scale`) share the same Apple HIG-aligned step ratios anchored at `17px`:

| Setting Label | Key | Multiplier | On `17px` Body | On `20px` Card Title | On `20px` Reader Title |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Compact** | `compact` | `0.8824` | `15px` | `17.6px` | `17.6px` |
| **Default** | `default` | `1` | `17px` | `20px` | `20px` |
| **Large** | `comfortable` | `1.1176` | `19px` | `22.4px` | `22.4px` |
| **XL** | `large` | `1.2353` | `21px` | `24.7px` | `24.7px` |

**App Zoom default:** `110%` (`--app-zoom: 1.1`), range `100%–150%`. Every text element multiplies by `var(--app-zoom, 1)` so 1% increments scale cleanly across the entire app.

---

## 2. Display-Density & Rendering Rules

| Rule | Implementation | Rationale |
| :--- | :--- | :--- |
| **1x Monitor Font Rounding** | Wrap `font-size: round(nearest, calc(...), 1px);` inside `@media (max-resolution: 1.25dppx)` only | Gives crisp integer-pixel ClearType rendering on 1x external monitors (e.g. Windows Edge) without breaking smooth 1% App Zoom steps on Retina/iPhone displays. |
| **HiDPI Smoothing** | Apply `-webkit-font-smoothing: antialiased` only inside `@media (min-resolution: 1.5dppx)` | Prevents thin washed-out stems on 1x non-Retina monitors. |
| **Font Stack (`system`)** | `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` | Native San Francisco on Apple devices, Segoe UI Variable on Windows. `Inter` lazy-loaded only when selected. |
| **Optical Sizing** | `font-optical-sizing: auto` on `body` (no `text-rendering: optimizeLegibility`) | Keeps glyph kerning and weight smooth across both desktop and mobile browsers. |

---

## 3. Color Palette & Surfaces

| Token / Role | Desktop Dark | Mobile Dark (OLED) | Light |
| :--- | :---: | :---: | :---: |
| **App Canvas** | `#0a0a0a` (pure neutral, zero blue tint) | `#000000` (pure OLED) | White / neutral canvas |
| **Header Divider** | `#191919` (opaque) | Hairline | Hairline |
| **Story Divider** | `#161616` | `rgba(..., 0.09)` | Hairline |
| **Hover Lift** | `#131313` | — | Subtle neutral tint |
| **Quoted / Repost Card** | `#0d0d0d` + `rgba(255,255,255,0.045)` border | Subtle elevated card | Subtle elevated card |
| **Pane Border** | `#1f1f1f` | — | Hairline |
| **Article Byline Rule** | `#2a2a2a` | `#2a2a2a` | Hairline |
| **Accent (`--accent`)** | `#4d7cc7` | `#4d7cc7` | `#3d6bb0` |
| **Story Link (`--link`)** | `#5d8cd7` | `#5d8cd7` | `#3d6bb0` |

---

## 4. Layout & Component Invariants

| Component / Pattern | Standard |
| :--- | :--- |
| **Buttons & Pills (Default Borderless Capsule)** | **All buttons pill-shaped (`border-radius: 9999px` / `var(--radius-pill)`), no exceptions.** Jump pills, sub-tab switchers, Library action pills, Audio Hub selects/icon controls/pills, Settings pills, and Reader back pills (`.jump-pill`, `.switch-btn`, `.lib-action-pill`, `.select-pill`, `.ctrl-icon-btn`, `.pill-btn`, `.mark-section-btn`, `.mark-all-btn`, `.footer-back-btn`) share calm borderless neutral capsules: **no resting/hover/active border or inset highlight** (`--ghost-*-border: transparent`, `--ghost-*-shadow: none`). Neutral fills: `#151515` rest / `#1c1c1c` hover / `#1f1f1f` active / `#101010` recessed (dark); `#f6f7f9` rest / `#eff1f5` hover / `#e8ecf2` active / `rgba(0,0,0,0.035)` recessed (light). Selective `--accent` icon tinting on accent controls, plain same-size (`inherit`) tabular counts on `.jump-pill` (`--text-3` inactive, `--accent` active; no nested count pill), unified recessed `.zoom-stepper` (`- 100% +`), and a hairline `1px solid var(--accent)` `:focus-visible` ring (`outline-offset: 1px`). |
| **Header Meta & Audio Controls** | Top-level `.header-meta` count sits inline inside `.title-row` on the heading baseline. Podcasts controls (`All Podcasts`, sort dropdown, `Show played`, add/refresh) share one wrapping flex row so `Show played` sits inline next to sort on desktop and wraps cleanly on mobile. Listen Later `.toolbar-meta` (`"x unplayed"`) and `.pill-btn` use `white-space: nowrap` so counts never break across two lines. |
| **Section Actions & Jump Bars** | `.cat-end` uses `padding: 12px 14px 0;` for breathing room above `Mark N read`. Saved, Read Later, and History intentionally **omit** jump bars to stay uncluttered. |
| **Reader Chrome & Newsletter Styling** | Reader `Mark unread` is icon-only on **both** desktop and mobile for parity. No `"Read at {host}"` footer button — the linked Reader headline opens the original article. `.reader-prose.is-newsletter` adds universal table/cell/list/img/tweet-embed styling (zero `!important`). |
| **View Persistence & Scroll Restore** | Active `{ view, folder, feedUrl, mobileTab }` persists in `localStorage` (`brief_last_view_v1`) across reloads so Read Later and other views don't bounce back to Unread. `closeStory()` restores exact `savedScrollTop` after `tick()` + `requestAnimationFrame()` on every return path (top Back, footer Back, active bottom tab, or same sidebar view). |
| **CSS Discipline** | **Zero `!important`** and **zero `text-decoration: underline`** anywhere in `app/src/`. |
| **Desktop Editorial Grid (`28px..732px`, `704px`)** | Unified `--header-h: 72px` desktop header (`padding-inline: 28px 20px`), `content-inner` (`padding: 16px 14px 56px`), `.jump-bar` (`padding: 4px 0 18px`), `.cat-header` (`4px 14px 8px`), story cards, Audio Hub toolbars/cards, and Reader (`max-width: 704px`) share exact left (`28px`) and right (`732px`) visual axes. Collapsed `Unread` circle, expanded `Unread` pill (`padding: 19px 12px 16px`), and the jump bar share one `38px` horizontal centerline below the header divider. Story/audio card dividers use `14px`-inset `::after` hairlines (hidden on hover and adjacent hover). Mobile uses symmetrical `14px` left/right visual axes (`header-inner: 10px 7px 10px 14px`, `card-meta: 8px 6.5px 11px 14px`). |
| **Story Card Footer** | Single balanced bottom line: `[Icon 17px · Source · Time]` left-aligned + right-side triage actions (`✓ 🔖 🎧 ★` on desktop; `✓` + `•••` native `popover="auto"` menu on mobile). |
| **Dropdown Controls** | Native `<select>` elements styled with custom pill appearance and `base-select` enhancements on supporting desktop browsers. |
| **Media & Wrapping** | Quoted/reposted `.social-parent-card` and small right-floating thumbnails use `display: flow-root` so copy wraps cleanly full-width underneath. |
| **Section Headings** | Title Case (`20px` Bold, `--text-1`, `letter-spacing: -0.02em`), never muted uppercase. |
| **Device Media Queries** | Phone: `@media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse)`<br>Desktop: `@media (min-width: 901px), (hover: hover) and (pointer: fine)` |
| **Versioning** | Date-based `YYYY.MM.DD.N` kept in sync between `app/src/lib/version.ts` and `app/public/sw.js` `CACHE_NAME`. |

---

## 5. Settings Architecture

Follows the responsive master-detail Settings pattern from the global `personal-design-system` skill (`app/src/components/SettingsDialog.svelte`):

| Aspect | Brief Implementation |
| :--- | :--- |
| **Desktop / Mobile Shell** | Desktop `840px` × `min(84vh, 660px)` 2-pane native `<dialog>` (`228px` nav sidebar + scrollable detail pane); narrow desktop (`@container settings-shell (max-width: 679px)`) and mobile full-screen (`100dvh`) switch to a 2-level `< Settings` drill-down with section heading + subtitle inside the detail pane. |
| **Navigation Groups** | 3 groups / 6 categories — **Preferences:** `Appearance`, `Reading & Cards`, `Voice & Audio` (includes Listen Later voice, playback, and private podcast RSS); **Library:** `Feeds`, `Podcasts` (subscription managers only; transient Listen Later queue stays in Audio Hub); **System:** `General & Account`. |
| **Card & Row Rules** | Every section (including `Feeds` folders and `Podcasts`) uses grouped `.settings-list` cards (`border-radius: 12px`, `12px 14px` row padding), right-aligned `.pill-btn` row actions (e.g., `Reset`), dark mobile-root nav fills scoped inside `@container`/phone `@media`, and zero-clipping ellipsis strictly on inner `<span>` elements rather than zero-padded pill `<button>` containers. |

---

*Brief • Design System • 2026-12-26*
