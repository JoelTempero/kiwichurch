# Kiwi Church public website: "Living" redesign

**Date:** 2026-11-24 · **Branch:** `feat/website-living` · **Status:** design, awaiting approval

## Intent
The public website (the static pages, not the member app) looks like an early-2026 template: cream
background, serif headline, a small uppercase label over every heading, pill buttons, a hero followed
by rows of three cards. Joel wants it to feel like Kiwi Church itself: a simple, relaxed network of
small house churches in Ōtautahi, with Kiwi culture and native bush at the heart of it. Content
feedback from the church is coming separately, so **this pass is purely visual**. Joel will preview
it on localhost and send tweaks.

## Visual source of truth
`docs/superpowers/specs/assets/2026-11-24-website-living-mockup.html`, version **A3 · Living** (open it,
then press "A3 · Living" in the switcher; append `#a3`). The mockup is the homepage only. Ignore the
A1/A2 versions except as context for what was removed.

The idea in one line: **a living ponga trunk runs down the left of every page, and each section hangs
off it.** Section names sit as small labels left of the trunk, small sage markers sit on it, and the
content blocks (forest-green "blades" with one rounded leading edge) grow out to the right. Two
botanical ponga croziers (koru) unfurl as you scroll to them. On mobile the trunk runs down the left edge.

How we got here (so the builder doesn't drift back): round 1 (field journal / hill silhouettes / bach
polaroids) was rejected as "classic AI territory" because all three shared the hero → three cards
skeleton. Round 2 offered DOC signage, Topo50 map, and Railways-poster concepts; Joel picked the
signage one for its construction. Round 3 stripped it back, swapped to the original palette, and
replaced milled timber with living bush. Joel picked Living.

## Goals
- All six live public pages redesigned in the Living language: `homepage.html`, `communities.html`,
  `calendar.html`, `kete.html`, `post.html`, `resources.html`.
- One consistent system across pages (trunk, label column, markers, blade, frond), so each page reads
  as the same place, but each page's layout fits its job (a calendar is not a homepage).
- Mobile-first and solid at 390px; desktop is where the trunk/label column breathes.
- Everything that works today still works: Firebase-powered upcoming events, calendar month view +
  event modal, Kete list + single post (rich text), communities/gatherings list, resources list +
  filters, footer contact form (Firestore, honeypot), mobile menu, Login links to `/login`.
- WCAG basics: contrast AA (ivory on forest, bark on parchment), focus-visible styles, real headings,
  `prefers-reduced-motion` disables sway/unfurl/reveal, keyboard-usable modal and menu.

## Non-goals
- **No copy changes.** Keep every heading, sentence, label and button text. Hierarchy, ordering of
  presentation and emphasis may change; words don't. (The client knows "Welcome to the Table" is a
  cliché; keep the words, stage them well.) Exception: strip em dashes only if they appear in
  *design-added* strings; leave the client's own copy alone.
- No changes to the React member app (`src/`), its styles, or `app.html`.
- No Firestore query, rules, index or data changes.
- No deploy. Local preview only until Joel approves.
- Legacy pages untouched: `portal.html`, `setup.html`, `index-old.html`, `index.html`, and `js/portal.js`.

## Anti-goals (would be a failure even if it works)
- Sliding back into the template: hero → three equal cards → alternating sections. No rows of three
  equal cards for events, posts, gatherings or resources.
- Decoration creep: tiling koru, texture overlays, many motion effects. Joel's word is *simple*. One or
  two signature moments per page, max. Fronds are drawn botanically (unfurling ponga/mamaku crozier),
  never as the stylised carving/kōwhaiwhai koru or a logo-like mark, never as a repeating pattern.
- Yellow or black anywhere (Bark `#2c3530` replaces black).
- Broken data: a page that renders blank because a container id or render function changed.

## Constraints
- **Palette (original Kiwi Church):** Forest `#1c3d31`, Forest Dark `#0f251e`, Forest Light `#2d5a4a`,
  Ivory `#faf8f4`, Parchment `#f5f1eb`, Warm Sand `#ebe6dc`, Sage `#7d9a87`, Sage Light `#a8c4b0`,
  Terracotta `#c17f59` (sparingly: primary CTA, lit markers), Gold `#d4a574` (tiny accents), Bark
  `#2c3530`, Stone `#6b7c72`, Clay `#e0dbd2`.
- **Type:** as in the mockup (Rubik). Replaces Cormorant Garamond + Source Sans 3 on these pages.
- **Imagery:** custom inline SVG now (ponga trunk, croziers, simple native-bush forms), plus designed
  photo slots for real photos later. Empty slots must look intentional (sage field + small label such
  as "Photo: a shared meal"), not grey boxes. The existing hero photo
  `Images/HansonsLaneOpening-2131a.jpg` may fill one slot. Logo: the white PNG
  `KiwiChurch_Old_White.png` works on forest; a text wordmark is acceptable where it sits on parchment.
- **Plain static HTML + CSS + vanilla JS.** Pages are copied into `dist/` by `vite-plugin-static-copy`
  (see `vite.config.ts`). Any new file under `css/` or `js/` is covered by the existing `css`/`js` copy
  targets; any new top-level asset needs a copy target added.
- Firebase compat SDK scripts stay as they are on each page.

## Approaches considered
1. **Rebuild each page's markup + new shared stylesheet, keep the data scripts (chosen).** New
   `css/site.css` (+ small `js/site.js` for trunk/frond/reveal/nav). Each page's HTML is rewritten
   to the Living structure; the inline scripts keep their Firestore queries, container ids and
   function names, and only their HTML template strings change to emit the new markup.
2. Restyle `css/styles.css` only. Rejected: Living is a structural change (trunk column, blades,
   label column); CSS alone can't get there over the current markup.
3. Port the static site into the React/Vite app. Rejected: much bigger, risks SEO/first-load of the
   public site, and gains nothing visually.

Approach was Claude's call (Joel handed over the how).

## Decided
- Direction A3 · Living, built on the A2 "Bare" structure. Forest palette. Trees/koru instead of timber.
- `css/styles.css` is left in place for the legacy pages; the six redesigned pages stop linking it.
- Shared behaviours currently in `js/main.js` (mobile menu, contact form submit, toasts, `formatTime`,
  `KiwiChurch.*` helpers) keep working. Either keep loading `main.js` with matching ids, or move what's
  needed into `js/site.js`; builder's call, but don't break `KiwiChurch.formatTime` callers.
- Header and footer identical across all six pages.

## Left to the builder
- Per-page layout within the system, e.g. calendar month grid as a blade/board hanging off the trunk,
  Kete list as the "hut book" of entries, communities as gatherings branching off the trunk, resources
  as a filterable list of blades. Keep each page's existing sections and their order.
- Exact motion (trunk sway, frond unfurl on scroll, gentle reveal), within the "one or two moments" rule.
- Responsive details, modal styling, empty/loading/error states for Firebase lists (must look
  designed, e.g. a calm "Nothing on just now" blade).

## Calls made after the builder check (Claude's, Joel can override)
- **Trunk labels on other pages:** short wayfinding labels (e.g. "Events", "Gatherings", "Posts",
  "Browse") may be added in the label column, taken from existing headings or nav names where
  possible. These are wayfinding, not copy; Joel reviews them with the content pass.
- **Links:** `index.html` stays untouched. Redesigned pages link Home to `homepage.html`, Login to `/login`.
- **JS:** keep loading `js/main.js` (contact form, toasts, `KiwiChurch.*`), add `js/site.js` after it
  for trunk/frond/reveal. Keep the mobile-menu ids `main.js` expects rather than duplicating that logic.
- **Fonts:** Rubik via Google Fonts CDN, same as fonts load today.
- **Logo:** white PNG on forest surfaces; text wordmark on parchment.
- **Photo slots:** homepage and communities get photo slots; only the two Hansons Lane photos exist,
  reuse them, label the rest as empty slots.
- **Fallback events:** the homepage/calendar fallback sample data stays exactly as is.
- **Testing:** Chrome desktop + 390px emulation by screenshot. No real iOS device test this pass.

## Preview
`npm run dev`, then open `http://localhost:5173/homepage.html` (and the other `*.html` pages). Firebase
reads are live (public events, public Kete posts); fallback sample events render when none exist.

## Done means
All six pages match the Living system on desktop and at 390px, every data-driven list renders (or
shows its designed empty state), the contact form submits, no console errors, reduced-motion honoured,
and Joel has the localhost links to review.
