# Website "Living" Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the six public static pages in the approved A3 · Living design without breaking any data feed.

**Architecture:** One shared system (`css/site.css`, `js/site.js`, identical header/footer markup) built with the homepage in Task 2, then frozen. Each other page gets its own `css/pages/<page>.css` and rewritten markup, so Tasks 3-6 touch disjoint files and can run in parallel. Inline page scripts keep their Firestore queries, element ids and function names; only their HTML template strings change.

**Tech Stack:** Static HTML, CSS, vanilla JS, Firebase compat 9.23 (homepage/calendar) and module imports (communities/kete/post/resources), Vite dev server for preview.

**Spec:** `docs/superpowers/specs/2026-11-24-website-living-redesign-design.md` (visual truth: `docs/superpowers/specs/assets/2026-11-24-website-living-mockup.html#a3`)

## Global Constraints
- No copy changes. Every existing heading, sentence, label, button text stays word-for-word. Short wayfinding labels in the trunk label column are allowed (spec "Calls made").
- Palette only: Forest `#1c3d31`, Forest Dark `#0f251e`, Forest Light `#2d5a4a`, Ivory `#faf8f4`, Parchment `#f5f1eb`, Warm Sand `#ebe6dc`, Sage `#7d9a87`, Sage Light `#a8c4b0`, Terracotta `#c17f59` (sparingly), Gold `#d4a574` (tiny accents), Bark `#2c3530`, Stone `#6b7c72`, Clay `#e0dbd2`. No yellow, no black.
- Font: Rubik via Google Fonts CDN. Redesigned pages stop linking `css/styles.css`.
- Koru = botanical ponga/mamaku crozier only, never stylised carving koru, never tiled. Max one or two motion moments per page; all motion off under `prefers-reduced-motion: reduce`.
- No rows of three equal cards. No em dashes in design-added strings.
- Do not touch: `src/`, `index.html`, `app.html`, `portal.html`, `setup.html`, `index-old.html`, `js/portal.js`, `css/styles.css`, any Firestore query/rules/index.
- Keep loading `js/main.js` (it provides `KiwiChurch.formatTime`, toasts, contact form, `toggleMobileMenu`, header `scrolled`); keep the ids it reads: `header`, `mobile-nav`, `mobile-menu-btn`, `toast-container`, `contact-form` (fields `name`, `email`, `website` honeypot, `message`). `js/site.js` loads after it.
- Links: Home → `homepage.html`, Login → `/login`.

## Review Focus
1. Firestore returns zero docs (kete, resources, gatherings are likely empty in prod): each list shows a designed empty state, never a blank region. Covered by smoke check `nonEmpty` (empty-state element counts as content).
2. Long real-world strings (a 60-char event title, a long location, a Kete post with a huge image or embedded YouTube iframe): layout must not overflow at 390px. Covered by smoke `noHorizontalScroll` at 390px.
3. Modal + mobile menu keyboard use: Escape closes, focus is visible. Covered by each page task's manual check step.
4. Firebase blocked/offline (script load fails): fallback sample events still render on homepage/calendar; other pages show the empty state, no uncaught error. Covered by smoke run with `--block-firebase`.
5. Reduced motion: frond renders fully unfurled and static, reveals are visible without scrolling. Covered by smoke run with `--reduced-motion` (content visible, opacity 1).

---

### Task 1: Smoke harness (orchestrator does this, not a page builder)

**Files:** Create (outside repo): `<scratchpad>/smoke/smoke.mjs`, `<scratchpad>/smoke/package.json`

**Interfaces:**
- Produces: `node smoke.mjs <baseUrl> <page.html> [--block-firebase] [--reduced-motion]` → prints `PASS`/`FAIL <reason>` per check, writes `shots/<page>-1440.png` and `shots/<page>-390.png`, exit code 1 on any FAIL.

- [ ] **Step 1:** `npm i playwright-core` in `<scratchpad>/smoke`; launch with `channel: 'chrome'` (system Chrome, no browser download).
- [ ] **Step 2:** Implement checks per page: `loads` (HTTP 200), `noConsoleErrors` (ignore Firestore permission/offline warnings), `idsPresent` (page's required ids, table below), `nonEmpty` (data containers have ≥1 child after 5s), `noHorizontalScroll` at 390px (`scrollWidth <= innerWidth`), `noStylesCss` (no link to `css/styles.css`), `reducedMotionVisible` (with flag: no `.rv` element has computed opacity < 1).
- [ ] **Step 3:** Run against current `homepage.html` on `npm run dev`; expected FAIL on `noStylesCss` only (proves harness bites).

Required ids (must exist after redesign):
| Page | ids | Data containers (`nonEmpty`) |
|---|---|---|
| homepage | home-upcoming-events, event-modal-overlay, event-modal-content, contact-form | home-upcoming-events |
| communities | gatherings-list, contact-form | gatherings-list |
| calendar | calendar-grid, calendar-title, day-events-panel, day-events-list, selected-date-title, upcoming-events-list, event-modal-overlay, event-modal-content | calendar-grid, upcoming-events-list |
| kete | kete-posts, category-filters, kete-search, posts-count, post-modal, post-modal-content | kete-posts |
| post | loading-state, not-found, post-content | (none; check `not-found` visible for `?id=missing`) |
| resources | resources-grid, resource-search-input, empty-state | resources-grid or visible empty-state |

### Task 2: Design system + homepage

**Files:**
- Create: `css/site.css` (tokens, trunk, label column, markers, blade, frond, header, footer, modal, buttons, form, reveal, empty state, reduced-motion), `js/site.js` (frond unfurl on scroll, reveal observer, trunk marker lighting; no-ops when elements absent)
- Modify: `homepage.html` (full markup rewrite; inline script: only `renderHomeUpcoming` and `showEventDetail` template strings change)

**Interfaces:**
- Produces for Tasks 3-6 (document these at the top of `css/site.css` as a comment block): page shell `<div class="living">` containing `<div class="trunk">`; section `<section class="limb">` with `.limb-label`, `.limb-marker`, `.limb-body`; block `.blade` (+ `.blade--terra` primary, `a.blade` hover nudge); `.board` (large forest panel); `.slot` + `data-label` photo slot; `.frond` SVG via `<svg class="frond" data-unfurl>`; `.empty` empty-state blade; `.modal-overlay.open` / `.modal`; reveal `.rv` → `.rv.on`. Header and footer markup copied verbatim from `homepage.html` into every page.

- [ ] **Step 1:** Run smoke on homepage: expect FAIL `noStylesCss`.
- [ ] **Step 2:** Build `site.css`, `site.js`, homepage to match mockup A3 (desktop + 390px). Mobile menu uses existing `toggleMobileMenu` + ids.
- [ ] **Step 3:** Smoke homepage (normal, `--block-firebase`, `--reduced-motion`): all PASS. View both screenshots against mockup A3.
- [ ] **Step 4:** Manual: Tab to event card, Enter opens modal, Escape closes, focus ring visible.
- [ ] **Step 5:** Commit `feat(site): Living design system + homepage`.

### Task 3: Communities (parallel with 4-6 after Task 2)

**Files:** Create `css/pages/communities.css`; Modify `communities.html` (markup + `renderGatherings` template strings). Do not edit `css/site.css` or `js/site.js`; if a shared change seems needed, note it in the report instead.

- [ ] **Step 1:** Smoke communities: expect FAIL `noStylesCss`.
- [ ] **Step 2:** Rebuild: page hero as `.board`; values section (Authentic Community, Table Fellowship, Honest Questions, Safe Space, Living Faith, Generous Love) as blades hanging off the trunk, not a card grid; "Find a Community" gatherings as limbs branching off the trunk; "Ready to visit?" closing limb; one photo slot.
- [ ] **Step 3:** Smoke (3 modes) all PASS; review screenshots.
- [ ] **Step 4:** Report changed files; orchestrator commits.

### Task 4: Calendar

**Files:** Create `css/pages/calendar.css`; Modify `calendar.html` (markup + template strings in `renderCalendar`, `showDayEvents`, `showEventDetail`, `renderUpcomingEvents`).

- [ ] **Step 1:** Smoke calendar: expect FAIL.
- [ ] **Step 2:** Rebuild: month grid as a board hanging off the trunk (prev/next via existing `changeMonth`), day panel as a blade, upcoming events as fingerpost blades (date leading, time/location trailing). Days with events marked with a sage dot; today in terracotta outline. Grid usable at 390px (7 columns, no overflow).
- [ ] **Step 3:** Smoke (3 modes) PASS; manual: click a day, open an event, Escape closes.
- [ ] **Step 4:** Report; orchestrator commits.

### Task 5: Kete + single post

**Files:** Create `css/pages/kete.css` (used by both pages); Modify `kete.html` (`renderCategoryFilters`, `renderPosts` templates), `post.html` (`renderPost`, `showNotFound` templates). Keep DOMPurify + `js/sanitize.js` exactly as wired.

- [ ] **Step 1:** Smoke kete + post: expect FAIL.
- [ ] **Step 2:** Rebuild kete as the "hut book": entries as a ruled list of blades (title, date, reading time, category), filters + search as one quiet bar on the trunk. Post page: readable article column (max ~68ch) right of the trunk, rich-text styles for headings, lists, blockquote, images, YouTube/Vimeo iframes (16:9, max-width 100%).
- [ ] **Step 3:** Smoke (3 modes) PASS; `post.html?id=missing` shows designed not-found.
- [ ] **Step 4:** Report; orchestrator commits.

### Task 6: Resources

**Files:** Create `css/pages/resources.css`; Modify `resources.html` (`renderResources`, `getIconBg`, `getTypeBadge` templates; palette-only colours in `getIconBg`).

- [ ] **Step 1:** Smoke resources: expect FAIL.
- [ ] **Step 2:** Rebuild: search on the trunk, resources as a list of blades (type badge, title, link), designed `#empty-state`.
- [ ] **Step 3:** Smoke (3 modes) PASS.
- [ ] **Step 4:** Report; orchestrator commits.

### Task 7: Consistency pass + handover

- [ ] **Step 1:** Fresh reviewer reads the whole branch diff against spec + Global Constraints (header/footer identical, palette, no copy changes via `git diff` on text nodes, untouched-files list).
- [ ] **Step 2:** Fix findings; re-run smoke on all six pages, all modes PASS.
- [ ] **Step 3:** `npm run build` succeeds and `dist/` contains `css/site.css`, `css/pages/*.css`, `js/site.js`.
- [ ] **Step 4:** Start `npm run dev` in background; hand Joel the six localhost URLs. Update CLAUDE.md session log.
