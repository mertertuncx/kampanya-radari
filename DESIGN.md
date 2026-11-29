# Design — "Değerli kâğıt" (security print)

Adopted 2026-11-29 (owner chose direction A). Replaces the 2026-11-25 dark/neon
minimal look, which is now an anti-reference.

## World

Turkish security printing: the Milli Piyango New Year ticket and banknote / cheque
paper. Every live campaign is a printed ticket; the page is a sheet of them.

- **Ground:** mint-grey cheque paper (`--bg-deep`) with a faint three-phase wave weave
  (`--paper-weave`, ink at ~7%). Tickets are whiter paper (`--panel`), stubs slightly
  tinted (`--panel-2`).
- **Inks (flat, never gradients or glow):** ultramarine `--bes` (also the interaction
  accent), vermilion `--hayat` (also serial numbers and "son gün" stamps via
  `--accent-2`), banknote violet `--marka`, ochre `--amber` for stale-data notes,
  night-blue black `--text`.
- **Guilloche:** `src/lib/guilloche.js` generates bands and rosettes deterministically
  from the campaign id (same id → same pattern every build). Rendered by
  `components/Guilloche.jsx`, colored with `currentColor` = the category ink.
- **Serial numbers:** `serialOf(id)` — a 7-digit digest shown as "No 0482137" in
  vermilion mono. It is an identity hash, never presented as an official number.

## Type

- Display: **Big Shoulders Display** 800/900, self-hosted (`public/fonts`, OFL),
  uppercase for section titles and the masthead; used for reward numerals.
- Body/UI: Inter (Google Fonts). Card titles (h3/h4) use the body face for legibility.
- Mono: JetBrains Mono only for data — serials, dates, status lines.

## Components

- **Masthead:** uppercase title over a 2px ink rule; stage = `GrandTicket` (top ₺
  reward from `overviewFacts.topReward`, double security frame, rosette, bands) +
  `NewestList` ("Yeni çıkanlar", started campaigns by start date, source links);
  `FactStrip` = one printed row of counts, no boxes.
- **Campaign ticket:** guilloche band on top, insurer + tags, rubber-stamp status when
  ending soon (rotated, double border), reward in display face, title, summary, form-like
  meta (small-caps field names), thin ink duration line, perforated stub (dashed rule +
  side notches) with serial, host and source link.
- **Grid:** 8 columns ≥1024px (`lib/bento.js`): spotlight 4, normal 2 (4 per row),
  wide 4; no empty cells.
- **Toolbar:** paper strip with a 2px ink bottom rule; category tabs read as ticket stubs
  (dashed separators; active = reverse print in the category ink).
- **Header:** rosette mark, uppercase wordmark, "CANLI" as a rubber stamp, section nav.

## Rules

- Corners are cut paper: radius 2–4px. No pills.
- Depth = sheet on a desk: soft offset shadows (`--shadow-1/2`); hover lifts a ticket 2px.
- No `@keyframes`, no decorative motion (enforced by tests). Transitions only on
  hover/focus; reduced motion disables them.
- No eyebrow labels above headings.
- Text on paper must hold WCAG AA; verify with the e2e axe gate.
