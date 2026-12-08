# Design track — "Terminal" (airport wayfinding), 5 cycles

Owner rejected both earlier looks (2026-12-09) and asked for a from-scratch design that is
never AI slop, with every cycle audited against real slop examples.
Checklist: `docs/design/ai-slop-checklist.md` (29 items). Direction contract: `index.html`.

World: warm concrete ground; black location signs (information), yellow direction signs
(routes/filters), green exit signs (every outbound source link), red final call (ending
within 14 days). One typeface (Signika); JetBrains Mono only for board times. Categories
by hand-cut pictogram (`src/components/Pictogram.jsx`), not by hue.

Each cycle: critique → change → desktop 1440 + mobile 390 screenshots → slop audit → artifact preview.

## Log

### T1 — world, first viewport, directory rows
- Tokens/base/Signika; header = black location sign; gate sign (largest ₺ reward) + departures
  board ("Son çağrı" with an honest empty line, "Yeni/Son başlayanlar"); toolbar = yellow
  overhead sign with category pictograms; campaigns = single-column sign rows with green exit.
- New `finalCallCampaigns` (tested). Stat strip removed: category counts already live on the
  filter sign, so the strip was the hero-metric template (item 15) — now one readout sentence.
- Slop audit: FAIL→fixed 15 (stat row). Open for T2: 16 (rows still uniform-height panels,
  meta block repeats type/date), 20 (radius/shadow uniform across gate/board/rows), lower
  sections still on old styles (OverviewSummary, InsurerTable, Archive, Resmî, Footer).
  PASS: 1–11, 13, 14, 17–19, 21–24. 25–29 judged at T3/T5.
- Preview: https://claude.ai/artifact/7osuXb1ygVpYEZZtohLcXq

### T2 — lower sections, sign discipline everywhere
- Root cause of stray yellow: legacy `--glass*`/`*-wash` tokens pointed at sign yellow → now
  lit panel / neutral tints; yellow appears only on direction surfaces (gate, filter sign,
  insurer "go to campaigns" buttons, brand tile).
- Page-wide sweep: mono costume removed (`.mono` = tabular figures only; mono survives only
  in board times), all CSS uppercase removed, all decorative backdrop blur removed, all
  coloured border-left accents removed (overview stripe, pulse-card stripe, callouts).
- Section titles share one treatment: black location sign (Şirketler, partners, resmî, nabız).
- Insurer table = entrance board (black header row, yellow count buttons). Footer = last
  black sign. Overview = lit info panel; "bu hafta bitiyor" count in call red.
- Rows: campaign type moved into the tag line with its own pictogram; meta keeps date,
  product, action only (item 16 duplication gone). Resmî title sentence case (e2e updated).
- Slop audit: fixed 5, 7, 10, 11, 13, 18 in lower sections. Open: 20 (gate/board/rows/panels
  still share one radius + shadow family — T3 adds rhythm), 25–26 (motion, states → T3),
  27–29 judged at T5. Print report deliberately untouched (separate document).
- Preview v2: https://claude.ai/artifact/7osuXb1ygVpYEZZtohLcXq

### T3 — the one authored motion, depth rhythm
- Motion contract changed on purpose (owner asked for rich, smooth motion on 2026-12-06): exactly ONE
  authored motion — the departures-board split-flap (`SplitFlap.jsx` + `styles/motion.css`).
  It runs on the gate ₺ amount, the board rows (staggered) and the toolbar result count.
  `tests/minimal-motion.test.js` now allows keyframes only in motion.css, and only inside a final
  `@media (prefers-reduced-motion: no-preference)` block. Verified: animation `flap-drop` runs under
  no-preference and is `none` under reduce; the screen reader gets the full value once (cells are aria-hidden).
- Rhythm: hanging signs (gate, board, toolbar) keep shadow-2; directory rows and the overview panel are
  flat with radius-sm. Depth now means "hanging sign" instead of being a default.
- Slop audit: fixed 20 (uniform radius/shadow) and 25 (motion now has one job, mechanical, in-world).
  Open: 26 (states, T4 with a11y), 27–29 at T5.
- Preview v3: https://claude.ai/artifact/7osuXb1ygVpYEZZtohLcXq

### T4 — mobile + accessibility
- `npm run test:e2e` (desktop + Pixel 7, axe critical/serious gate): first run had 7 failures, now 108 pass / 22 skipped.
  - Header was 65 px (64 px sign + an invisible black-on-black 1 px border), which broke the "one line" fit check
    (< 64). Border removed, `--header-h` 62 px.
  - The e2e motion check that expected no animations was replaced by two checks. (1) With no reduced-motion
    preference, the only CSS animation is `flap-drop`: it is finite, never on a campaign row, and every animation
    has stopped after load. (2) With reduce, there are zero animations.
- States (slop item 26): the yellow focus ring on black surfaces (header, board) was already in place; the gate uses an ink ring;
  rows light up on hover and focus-within; the exit-sign arrow leans toward the way out on hover and focus (a transition, not
  a keyframe). A stale Turkish "ultramarine on paper" focus comment was rewritten for this world.
- axe passes on both projects. Reduced motion verified with a probe (`animationName: none`, the screen reader still gets the full ₺ value).
