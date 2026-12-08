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

### T5 — polish, type scale, review, docs
- Owner's reel (Kopp, "unslop in 10 steps"), as a quoted source rather than a rule. Applied where it fits this tool:
  - "3–4 font sizes": the page rendered 16 distinct sizes (10–54.5 px). It now has 5 working sizes
    (13 · 15 · 17 · 20–24 · 28–40) plus the gate number. Body went from 14 to 15 px.
  - `tests/type-scale.test.js` forbids raw rem/px/clamp font sizes in screen CSS.
  - The intrinsic-size estimates for the deferred Resmî body were recalibrated for the new scale.
  - Skipped on purpose: the preloader and full-screen media. This is an operate surface, and a
    preloader would delay the information. Already met: no eyebrow on the h2, a simple header, and a text reveal (the split-flap).
- Code review (code-reviewer agent): no CRITICAL or HIGH findings. Fixed:
  - dead Guilloche code, its test and the Big Shoulders fonts were removed
  - the SplitFlap doc is corrected and the gate is keyed by amount
  - the Pictogram lookup uses `Object.hasOwn`
  - the board no longer repeats a campaign that is already on final call
  - named stagger constants
  - empty lists are not rendered
  - board blocks are not landmarks
  - the readout drops "0 yeni"
  - the InsurerBadge chips use tokens
  - the theme-color comment
  - Left as is: axe runs under reduced motion only (the opacity-fade false-fail lesson).
- `DESIGN.md` was rewritten for Terminal, and the CLAUDE.md orientation now points to it.
- Final: unit 1233/1233, e2e 108 passed / 22 skipped, lint clean.
- Slop audit: all 29 PASS or N/A.
  - 27 (looks like a template?): no. The page reads as an airport concourse, not a SaaS dashboard.
  - 28 (could it belong to any product?): no. Wayfinding colour jobs, pictograms and the departures board are specific to "routing you to a campaign".
  - 29 (signature moment): the gate sign with the split-flap ₺ amount.

### T5b: owner's second reel ("19 principles of UX & animation", bendoescareer), recorded as a quoted source
- Frequency of use + timing (< 300 ms): the result count flips on every filter change, so it now has a quick
  220 ms variant (`.flap--quick`, step 24 ms). The long settle stays only on the once-per-visit arrival (gate, board).
  `--dur` changed from 320 to 280 ms. All of this is test-enforced in `minimal-motion.test.js`.
- Fitts's law: the Resmî segment toggles and row-name buttons are at least 40 px tall on coarse pointers.
- Already met: staggering (board rows), slow-in/slow-out with overshoot (flap follow-through),
  Von Restorff (one yellow gate, red final call), Doherty (filters apply synchronously),
  interruptible (CSS transitions), secondary action (exit arrow lean), Hick (4 category routes).
- Not applicable: squash/stretch, rubber banding, arcs, origin-aware popovers. There is no drag or
  pop-over surface on this page.

### T5c: owner's third reel ("22 backgrounds to make designs less flat", Charles Liu), recorded as a quoted source
- One texture was chosen because it belongs to this world: **terrazzo / speckled stone**, the floor of an airport hall.
  It is a seeded static SVG tile (`src/assets/terrazzo.svg`, about 2 kB gzipped) on the existing fixed floor layer. Only the
  concrete ground shows it; signs and panels stay opaque.
- It is not the body's background image, so axe still measures text contrast. e2e: 108 passed.
- The other 21 were rejected as off-world for a wayfinding system or as known slop: fluted glass, thermal/grainy/iridescent
  gradients, blurred photos, paintings, ASCII. Blueprint grid and contour lines would add a second metaphor.
