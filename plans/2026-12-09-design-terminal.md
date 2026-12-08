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
