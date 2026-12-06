# Unit tests for lab/shared.js pure helpers

Goal: lock the behaviour of the lab's pure helpers with Vitest tests. Tests only; do not change lab/ code.

## Files to touch
- NEW `tests/lab-shared.test.js`

## Steps
1. Import from `../lab/shared.js`: `headlineFigure`, `importance`, `isFresh`, `daysLeft`, `fmtTRY`, `countsByCat`, `topByAmount`, `insurerRanking`, `escapeHtml`, `safeHref`.
   NOTE: `lab/shared.js` imports `gsap` and `gsap/Flip` at module load; in the node test env mock them:
   `vi.mock('gsap', () => ({ gsap: { registerPlugin: () => {}, to: () => {}, fromTo: () => {}, set: () => {} } }))` and
   `vi.mock('gsap/Flip', () => ({ Flip: {} }))`. `reduceMotion` uses `window.matchMedia`; do not call it.
2. Cases (Arrange-Act-Assert, Turkish or English test names):
   - headlineFigure: numeric `amount` → `{kind:'tl', text:'₺100.000'}`; reward "Bambu Çiçek’te %15 indirim" → `%15`;
     reward "Aylık ₺2.500+ katkı paylı BES'e 5.000 Mil veya 250.000 TL+ birikime 50.000'e varan Mil" (amount null) → kind 'mil',
     text '50.000 mile varan'; reward "5.000 mil hediye" → '5.000 mil'; reward "faizsiz 3 taksit" → '3 taksit'; plain text → null.
   - isFresh with explicit `today` '2026-12-06': start '2026-11-30' true, '2026-11-01' false, future '2026-12-10' false, missing false.
   - daysLeft('2026-12-31','2026-12-06') === 25; null endDate → null.
   - importance: a fresh + urgent + ₺100.000 campaign scores higher than an old dateless text-only one.
   - countsByCat, topByAmount (ignores null amounts), insurerRanking (count desc, then short name tr-locale asc).
   - escapeHtml escapes & < > " '; safeHref accepts https, rejects javascript: and garbage.
3. No changes outside the new test file.

## Acceptance
- [codex] `npx vitest run tests/lab-shared.test.js` passes
- [codex] `npx eslint tests/lab-shared.test.js` clean

## Out of scope
Any file under lab/, src/, scripts/.
codex: gpt-6.2-sol/medium, ~4 min, pass
