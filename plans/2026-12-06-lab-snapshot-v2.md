# Lab snapshot v2 — richer fields

Goal: extend `scripts/lab-snapshot.mjs` so the lab can show richer detail cards.

## Files to touch
- `scripts/lab-snapshot.mjs`
- `tests/lab-snapshot.test.js`

## Steps
1. Each campaign object additionally carries `summary`, `action`, `product`, `title`
   (copied as-is from the payload record; `null` when missing).
2. `buildLabSnapshot(payload, insurers, today, logoSlugs, companyStats = [])` gains an optional
   5th argument `companyStats` (array from `src/data/official.generated.json` `.companyStats`).
   The returned object gains `insurers`: an array, one entry per distinct campaign `slug` present in
   the output, `{ slug, insurer, short, participants, voluntaryFund, contracts }`, where the three
   numbers come from the matching `companyStats` entry (`null` when there is no match).
   Sort `insurers` by `participants` desc, nulls last. Do not mutate inputs.
3. The script entry point reads `src/data/official.generated.json` (`companyStats`; treat a missing
   or invalid field as `[]`) and passes it in. Output file and log line stay the same.
4. Tests: new fields copied (and null when absent); `insurers` built, matched, nulls when unmatched,
   sorted; still no input mutation. Keep the existing tests passing.

## Acceptance
- [codex] `npx vitest run tests/lab-snapshot.test.js` passes
- [codex] `npx eslint scripts/lab-snapshot.mjs tests/lab-snapshot.test.js` clean
- [claude] `npm run lab:data` writes lab/data.json with `insurers`

## Out of scope
lab/ UI files, src/, dependencies.
codex: gpt-6.2-sol/medium, ~4 min, pass
