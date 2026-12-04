# Dark Theme Colors: Proposal

| Key | Value |
| :--- | :--- |
| Project | RSS Reader Web Application (`today.dautovic.com`) |
| Document | Proposal: dark-theme background and link colors |
| Target File | `index.html` |
| Measured On | Build 531 (commit `38741cd`) |
| Date | 2026-12-04 |
| Status | Updated & Preferred in Build 653 (Neutral `#0a0a0a` + `#191919` opaque divider) |

---

## 1. Why

The dark theme draws every pane on `#0d1117`, a near-black with a blue tint (GitHub's dark canvas). Light text on near-black has the strongest possible contrast, and over long reading it glows: letters seem to bleed into the background (halation), more so for readers with astigmatism. A reading page compared side by side (Dave Winer's Markdown web page) uses a dark grey, `#1a1c1f`, and reads noticeably softer. Apple's and Google's dark themes use grey backgrounds for the same reason.

The proposal lifts the desktop panes and sidebar to the house dark "paper" color (`#16191f`) for a unified surface without harsh edge contrast, and adjusts the one color that the change pushes below the contrast minimum. (Originally proposed with a `#0b0d10` sidebar in Build 622, then unified to `#16191f` in Build 623.)

House tokens (`ScriptLibrary\DesignSystem\README.md`): dark canvas `#0b0d10`, dark paper `#16191f`, dark accent `#4d7cc7`, dark accent hover `#5d8cd7`.

## 2. Replacements

### 2.1 Pane backgrounds

Where: `.dark body`, `.dark #app-container`, `.dark #timeline-pane`, `.dark #viewer-pane` (the "DEEP DARK THEME" block, about line 2318); `--surface-sheet` in the `html.dark` tokens (line 459); `.dark .brief-jump-bar` (line 5408); `.jump-top-btn` on the desktop (line 4412).

replace:
`#0d1117` with `#16191f`

### 2.2 Sidebar

Where: `.dark #sidebar-pane` and `.dark #sidebar-pane .p-4`; the sidebar's `dark:bg-[#16191f]` class; the unread badge's ring `box-shadow: 0 0 0 2px #16191f`.

replace:
`#0d1117` with `#16191f` (unified with the reading panes; `#0b0d10` was tested in Build 622 and created an unwanted dark stripe along the left edge, so Build 623 unified the sidebar to `#16191f`).

### 2.3 Link text in stories (dark theme only)

replace:
`#4d7cc7` with `#5d8cd7`

Required by 2.1, not a matter of taste: the current link blue passes the 4.5:1 minimum for body text on `#0d1117` by a hair (4.53:1) and fails on `#16191f` (4.21:1). Buttons keep `#4d7cc7`, because white text on `#5d8cd7` would fall to 3.39:1.

> **Implementation note (Build 622–623):** `--accent` remains `#4d7cc7` for buttons and the collapsed-rail active state (`4.21:1` / crisp icon+label on `#16191f`), while dark-mode story link text (`.dark .article-content a` and `.dark #article-body a:not(.brief-jump-pill)`) explicitly uses `#5d8cd7` (`5.20:1` on `#16191f`).

### 2.4 Kept as they are

| Element | Color | On `#0d1117` (now) | On `#16191f` (proposed) |
| :--- | :--- | :--- | :--- |
| Headlines | `#f0f6fc` | 17.39:1 | 16.17:1 |
| Summaries (`--text-2`) | `#ccd2d8` | 12.42:1 | 11.55:1 |
| Source, time, counts (`--text-3`) | `#8b949e` | 6.15:1 | 5.72:1 |
| Link blue (current) | `#4d7cc7` | 4.53:1 | 4.21:1 (fails; see 2.3) |
| Link blue (proposed) | `#5d8cd7` | n/a | 5.20:1 |

Contrast is WCAG 2 relative luminance. The headlines are already semibold (600) and the summaries already a bright grey, so neither needs a change; what makes them look dim today is the near-black background.

## 3. Checks Before Publishing

- Line numbers are from build 531; re-find each rule by its selector before editing. `#0d1117` appears 15 times in `index.html` (some in comments, which should be updated to match).
- Light theme is untouched.
- Screenshots before and after, desktop dark: Today, a folder, an open story (full page and beside the list), the collapsed rail, Settings. Phone dark keeps its own black and is out of scope unless asked.
- Look for anything else painted `#0d1117` to blend with the pane (sticky headers, masks, the new-stories pill's backing) and move it with the pane, or it shows as a dark strip on `#16191f`.
- Record the change in `Today-PRD-v3.0.md` once applied.
- The desktop app (`ScriptLibrary\APPS\RSSReader`) takes the change on its next `Sync-WebUI.py` run; nothing to do there.

---

## 4. Preferred Neutral Dark Palette (Build 653 — Current Standard)

`#16191f` (cool blue-slate) and `#141414` (mid-charcoal) both looked chalky next to iPhone's `#000000` and Edge's `#000000` browser chrome. Build 653 established the **preferred neutral near-black design system** for Today:

| Surface / Element | Preferred Color | Notes |
| :--- | :--- | :--- |
| **Desktop Dark Canvas (Unified)** | **`#0a0a0a`** (`rgb(10, 10, 10)`) | Pure neutral near-black (zero blue tint) across `body`, `#app-container`, `#sidebar-pane`, `#timeline-pane`, `#viewer-pane`, `--surface-sheet`, `.brief-jump-bar`, and desktop header (no separate header tint). |
| **Desktop Header Divider** | **`#191919`** (opaque) | Applied uniformly to `#app-container::before`, `#sidebar-header::before`, `#sidebar-header`, `#timeline-header`, and `#viewer-header` (opaque prevents alpha-stacking seams). |
| **Card Hover / Hairlines / Chapter Rule** | **`#131313`** / **`#161616`** / **`#1c1c1c`** | Subtle tonal elevation ladder on `#0a0a0a`. |
| **Repost / Quote Cards (`.brief-social-parent`)** | **`rgba(255,255,255,0.055)`** + `1px` border | Intentionally lifted lighter than `#0a0a0a` / `#131313` hover so embedded quotes and reposts stand out clearly. |
| **Desktop Pane Border / Byline Rule** | **`#1f1f1f`** / **`#2a2a2a`** | Neutral dividers. |
| **Mobile Dark Canvas (iPhone)** | **`#000000`** | Pure OLED black to blend seamlessly with the iPhone display and status bar. |
| **Accent / Story Links** | **`#4d7cc7`** / **`#5d8cd7`** | Buttons & active rail keep `#4d7cc7`; dark-mode story link text uses `#5d8cd7`. |
