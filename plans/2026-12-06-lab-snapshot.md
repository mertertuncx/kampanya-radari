# Lab data snapshot script

Goal: a small Node script that writes a compact JSON snapshot of live campaigns for the
design-direction lab page (lab/), so the lab never imports the app's data modules.

## Files to touch
- NEW `scripts/lab-snapshot.mjs`
- NEW `tests/lab-snapshot.test.js`
- `package.json`: add script `"lab:data": "node scripts/lab-snapshot.mjs"`

## Steps
1. In `scripts/lab-snapshot.mjs`, export a pure function `buildLabSnapshot(payload, insurers, today)`:
   - `payload` = parsed `src/data/campaigns.generated.json`; `insurers` = `TRACKED_INSURERS`
     from `src/data/insurers.js`; `today` = 'YYYY-MM-DD'.
   - Keep only campaigns with no `endDate` or `endDate >= today`.
   - Map each to `{ id, insurer, slug: insurerSlug, short, category, type, name: name || title,
     reward, amount, startDate, endDate, sourceUrl, sourceName, logo }` where
     `amount` = `rewardAmountFromText(reward)` from `src/lib/reward-core.js` (null when not a number),
     `short` = the matching insurer's `short` (fallback `insurer`),
     `logo` = `/logos/<slug>.png` only if `public/logos/<slug>.png` exists, else null
     (pass the set of existing logo slugs in as a 4th argument `logoSlugs` to keep the function pure).
   - Return `{ generatedAt: payload.generatedAt, count, campaigns }` sorted by `startDate` desc
     (missing startDate last). Do not mutate inputs.
2. When run as a script: read the files, list `public/logos/*.png`, compute `today` as the Turkey
   calendar day (use `toTrDate(new Date())` from `src/lib/tr-date.js`), write `lab/data.json`
   (pretty, 2 spaces; create `lab/` if missing), print one line `lab/data.json: N campaigns`.
3. Tests in `tests/lab-snapshot.test.js` (Vitest, Arrange-Act-Assert): expired dropped; amount
   parsed or null; logo null when slug absent; sort order; input not mutated.

## Acceptance
- [codex] `npx vitest run tests/lab-snapshot.test.js` passes
- [codex] `npx eslint scripts/lab-snapshot.mjs tests/lab-snapshot.test.js` clean
- [claude] `npm run lab:data` writes lab/data.json with ~35 campaigns

## Out of scope
Anything under src/, the lab page itself, dependencies.
codex: gpt-6.2-sol/medium, ~3 min, pass
