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
