# Design — "Terminal" (airport wayfinding)

Adopted 2026-12-09. It replaces "Değerli kâğıt" (security print, 2026-11-29) and the
2026-11-25 dark/neon minimal look. The owner rejected both as AI slop, so treat them
as anti-references. The cycle-by-cycle log and slop audits are in
`plans/2026-12-09-design-terminal.md`. The checklist is
`docs/design/ai-slop-checklist.md` (29 items).

## Thesis

The page is an airport concourse, and the visitor is a passenger. It routes them to the
best BES or hayat campaign the way signage routes a passenger to a gate. Each signage
convention carries a real piece of meaning, so nothing on the page is decoration.

## Colour: one job each

| Token | Job | Where |
|---|---|---|
| `--concrete*` | the building | page ground, quiet surfaces |
| `--panel` | lit info panel | campaign rows, overview, tables |
| `--sign` (yellow) + `--sign-ink` | direction you can follow | gate sign, filter sign, insurer "go" buttons, brand tile |
| `--board` (black) + `--board-ink/dim/sign` | where you are | header, departures board, section title signs, table head, footer |
| `--exit` (green) | leaving the site | every source link ("Kaynağı gör", "Kampanya sayfası") |
| `--call` (red) | final call | campaigns ending within `ENDING_SOON_DAYS` (14) |

Rules:
- Yellow never fills a background just to look nice. The legacy `--glass*` and `*-wash`
  tokens now resolve to panel or concrete.
- Categories and campaign types are told apart by pictogram (`Pictogram.jsx`), not hue.
  The category colour tokens exist only for data graphics.
- There are no gradients, glow, frosted glass or coloured left-border stripes.

## Type

- **Signika** 400/600/700, self-hosted (`public/fonts`, OFL). It is a humanist
  wayfinding sans, used for everything, sentence case. CSS `text-transform: uppercase`
  is not used anywhere.
- **JetBrains Mono** appears only on departures-board times. `.mono` gives tabular
  figures, not a monospace costume.
- Scale contrast does the hierarchy: the gate's ₺ amount is the single monumental
  number on the page.

## Composition

1. **Header:** a black location sign, with the RadarMark on a yellow tile and a status readout.
2. **Masthead:** the gate sign (yellow, largest ₺ reward, exit link pinned at the bottom)
   next to the departures board ("Son çağrı" in red time tiles, then "Yeni/Son başlayanlar").
   When nothing is ending, the board says so in an honest empty line. There is no stat-tile row.
3. **Toolbar:** a yellow overhead sign with category chips and pictograms. The active chip
   is black with yellow text.
4. **Campaigns:** a single-column directory of sign rows. Each row has these grid areas:
   picto, head, status, title, reward, summary, meta, progress and foot.
5. **Lower sections:** each title is a black location sign. The insurer table is the
   entrance board, and the footer is the last black sign.

Depth means "hanging". The gate, board and chrome cast `--shadow-2`. Rows and panels
are flat with `--radius-sm`.

## Motion

There is exactly one authored motion, the split-flap (`SplitFlap.jsx` + `src/styles/motion.css`).
It runs on the gate amount, on the board rows (staggered) and on the toolbar result count.
- It exists only inside `@media (prefers-reduced-motion: no-preference)`, as the last
  block of `motion.css`. The cells are `aria-hidden`, and a visually hidden span holds the full value.
- Hover and focus use CSS transitions only: rows light to `--panel-hi`, and the
  exit-sign arrow leans toward the way out.
- These rules are enforced by `tests/minimal-motion.test.js` (unit) and by the
  `hareket:` checks in `tests/e2e/app.spec.js`: the flap is the only animation, it is
  finite, it never runs on a campaign row, and none runs under reduced motion.

## Accessibility

- The focus ring is `--focus-ring` (ink). On black surfaces it switches to sign yellow.
- `--text-faint` and `--board-dim` are both at least 4.5:1 on their grounds. The axe gate
  (critical and serious) runs in `npm run test:e2e` on desktop and Pixel 7.
- Header fit: the header stays on one line (< 64 px) at every width from 353 to 1280 px,
  checked by `header-fit.spec.js`. `--header-h` is 62 px.

## Out of scope

The print report (`print-report.css`) is a separate white document and keeps its
own styling. The social section was restyled only so it stays consistent with the rest of the page.
