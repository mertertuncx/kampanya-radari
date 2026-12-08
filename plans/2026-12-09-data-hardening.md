# Data pipeline hardening — 5 cycles (2026-12-09)

Goal: make `npm run fetch:campaigns:local` (Ollama gemma4:12b) near-flawless: every
published record passes an explicit contract, duplicates via URL noise are caught,
transient network errors are retried, per-source health is tracked across runs, and
text fields are sanitized. Campaign pipeline only.

## Hard boundaries (all cycles)

- OUT OF SCOPE: anything Instagram/social. Do NOT touch `scripts/fetch-social.mjs`,
  `scripts/instagram-graph.mjs`, `scripts/refresh-social.mjs`, `scripts/social-*.mjs`,
  `tests/instagram-graph.test.js`, `tests/social*.test.js`, `docs/instagram-graph-setup.md`,
  `package.json` (those carry uncommitted work from another task; leave them byte-identical).
- Do NOT edit `src/data/*.generated.json`, `src/data/first-seen.json`, `scripts/sources.js`.
- Do NOT run any fetch script (no network). No new dependencies.
- Immutability: helpers return new objects/arrays; never mutate inputs.
- No silent catch: every catch logs (console.warn in scripts is fine) or rethrows.
- Code comments may stay Turkish to match the codebase; identifiers English.
- Each new file ≤ 250 lines; functions < 50 lines.

## Cycle 1 — Payload contract

New `scripts/payload-contract.mjs` (pure, no I/O):

1. `campaignIssues(c)` → `string[]` (empty = valid). Rules:
   - required non-empty strings: `id, insurer, insurerSlug, title, sourceUrl, sourceName`
   - `category` ∈ {bes, hayat, marka}
   - `type`, if present, ∈ `TYPES` from `scripts/llm-validate.mjs`
   - `startDate`, `endDate`, `firstSeen` if present: `YYYY-MM-DD` AND a real calendar
     date (reject 2026-02-30); use a local helper, not `new Date('YYYY-MM-DD')` locale math
   - `startDate <= endDate` when both present
   - `sourceUrl` parses with `new URL()` and protocol is `http:` or `https:`
   - optional text fields (`name, product, reward, action, summary, metric`) if present
     are non-empty strings; `highlights` if present is an array of non-empty strings
   - no string field contains control chars `[\u0000-\u001F\u007F]` or zero-width
     `[​-‍﻿]`
2. `payloadIssues(p)` → `{ fatal: string[], records: { list, id, issues }[] }`:
   - fatal: `campaigns` not an array; `count !== campaigns.length`; `generatedAt` not a
     valid ISO timestamp; duplicate `id` inside `campaigns`; duplicate `id` inside `archived`
   - records: `campaignIssues` for every entry of `campaigns`, `archived`, `pendingArchive`
3. Wire into `scripts/fetch-campaigns.mjs`:
   - in `postProcess`, after the `isPublishable` filter, drop records with
     `campaignIssues(c).length > 0`, logging `⚠ sözleşme ihlali elendi: <id> (<issues joined>)`
   - in `main`, right before `writeRunFiles`: `const { fatal } = payloadIssues(payload)`;
     if `fatal.length`, log each, set `process.exitCode = 1` when STRICT, and return
     WITHOUT writing.
4. New `tests/payload-contract.test.js`: unit tests for every rule (valid + invalid
   case each), plus a contract test that loads the committed
   `src/data/campaigns.generated.json` and asserts `fatal` is empty and
   `records` issues are empty EXCEPT zero-width/control-char issues (cycle 5 cleans
   those on the next refresh; assert that only that issue kind appears).

## Cycle 2 — URL-normalized dedupe key

New `scripts/url-key.mjs`:

1. `sourceUrlKey(url)` → string: lowercase protocol+host, strip leading `www.`, treat
   http and https as equal (key omits protocol), drop default ports, drop query params
   matching `/^(utm_|gclid$|fbclid$|yclid$|mc_|_ga$|igshid$)/i`, sort remaining params,
   strip trailing `/` from pathname (except root), decode percent-encoding of
   unreserved chars only via `decodeURI` guarded by try/catch that falls back to the raw
   path and logs nothing (return raw is the documented fallback — add a comment), KEEP the
   hash fragment. Invalid URL → return the trimmed input string.
2. `scripts/fetch-campaigns.mjs` `toFullRecords`: the `seenUrls` set stores and checks
   `sourceUrlKey(item.sourceUrl)` instead of the raw URL. The stored `sourceUrl` itself
   is NOT changed (ids hash it; changing it would churn ids).
3. In `scripts/dedupe.mjs`, if any comparison uses raw `sourceUrl` equality to decide
   "same campaign", switch it to `sourceUrlKey`. If none exists, change nothing there and
   say so in the report.
4. Tests `tests/url-key.test.js`: utm/gclid stripped, param order irrelevant, trailing
   slash, www, http vs https equal, fragment kept, invalid input, Turkish chars in path.

## Cycle 3 — Retry with backoff for transient failures

In `scripts/net.mjs`:

1. `httpError` attaches `status` (number) to the Error it returns.
2. New exported `isTransient(err)`: true for `status` ∈ {408, 425, 429, 500, 502, 503,
   504}; for timeout errors produced by `fetchWithin` (mark them with `err.code =
   'ETIMEOUT'` when creating them); for `err.cause?.code` or `err.code` ∈ {ECONNRESET,
   ECONNREFUSED, ETIMEDOUT, EAI_AGAIN, UND_ERR_SOCKET, UND_ERR_CONNECT_TIMEOUT}; and for
   `TypeError` with message `fetch failed`. False for everything else (403, 404, size
   cap, parse errors).
3. New exported `withRetry(fn, { attempts = 3, baseMs = 1500, label, sleepFn = sleep })`:
   calls `fn(attemptIndex)`; on a transient error waits `baseMs * 2 ** i` (cap 10 s; for
   429 with a numeric `retryAfterMs` on the error, use `min(retryAfterMs, 10000)`) and
   retries; logs `  ↻ <label>: <message> — <n>. deneme` before each retry; rethrows the
   last error. Non-transient errors rethrow immediately. Import `sleep` from `core.mjs`
   (tests mock it).
4. `fetchHtml` wraps its fetch in `withRetry` (attempts 3). For 429 responses read
   `Retry-After` seconds into `err.retryAfterMs` in `httpError`. `renderHtml` wraps the
   page work in `withRetry` with `attempts: 2` (each attempt opens and closes its own
   page). `pdfText` is unchanged.
5. Tests in a new `tests/net-retry.test.js` (do not rewrite `tests/net.test.js`; if an
   existing net test now fails because of retries, adjust that single assertion
   minimally and say so): 503→503→200 succeeds after 3 calls; 404 fails after 1 call;
   timeout then success; 429 honours Retry-After (assert sleepFn arg); attempts
   exhausted rethrows last error; `isTransient` table test.

## Cycle 4 — Source health ledger

New `scripts/source-health.mjs` (pure except the documented writer):

1. `scrapeSource` in `fetch-campaigns.mjs`: `fail(msg)` also sets `stat.error = msg`
   (keep existing console output). Add `stat.url = source.url`.
2. `updateSourceHealth(prevLedger, sourceStats, nowIso)` → new ledger
   `{ updatedAt, sources: { [insurerLabel]: { url, lastRunAt, lastOkAt|null,
   consecutiveFailures, lastError|null, lastCandidates, lastKept } } }`.
   A stat counts as OK when `listOk && !error`. OK resets `consecutiveFailures` to 0 and
   sets `lastOkAt = nowIso`, `lastError = null`; failure increments and keeps the old
   `lastOkAt`. Sources missing from this run keep their previous entry untouched.
   Invalid/missing `prevLedger` → start empty.
3. `staleSources(ledger, threshold = 3)` → array of `{ name, consecutiveFailures,
   lastOkAt, lastError }` sorted by failures desc.
4. Wire into `main` in `fetch-campaigns.mjs`: new injectable option
   `healthPath = resolve(ROOT, 'src/data/source-health.json')`. Right after
   `scanSources(...)` (before the health gate, so it is written even when the gate
   blocks), read the previous ledger with `readJsonOr(healthPath, null)`, update it, and
   write it with the injected `write` (`{ indent: 2 }`). Write failure → `console.warn`
   with the error message, run continues. Then print
   `  ⚠ <name>: <n> koşudur başarısız (son başarı: <date|hiç>) — <lastError>` for each
   stale source.
   Existing tests inject `write`; make sure they still pass (the injected write is called
   once more — update only assertions that count write calls, and say which).
5. Tests `tests/source-health.test.js`: first run from null, success resets, failure
   increments and keeps lastOkAt, untouched missing sources, stale threshold/sorting,
   no input mutation (freeze inputs).

## Cycle 5 — Text sanitization + offline end-to-end run

New `scripts/sanitize.mjs`:

1. `sanitizeText(s)`: `String.normalize('NFC')`, decode residual HTML entities
   (`&amp; &lt; &gt; &quot; &#39; &apos; &nbsp;` and numeric `&#NNN;`/`&#xHH;`),
   replace NBSP with space, remove zero-width chars and control chars, collapse runs of
   whitespace to one space, trim. Non-string → returned unchanged.
2. `sanitizeRecord(c)`: returns a new record with `sanitizeText` applied to every string
   field and to each `highlights` item (drop empty items); a text field that becomes
   empty is removed from the record. Never changes `sourceUrl` beyond trim. If
   `startDate > endDate`, drop `startDate` (the safe direction; endDate drives expiry)
   and log `  ⚠ ters tarih aralığı: <id|title> — startDate düşürüldü`.
3. In `postProcess`, apply `sanitizeRecord` to `collected` FIRST (before
   `keepAfterEnrich`).
4. Tests `tests/sanitize.test.js` for each transformation and no-mutation.
5. Offline end-to-end test `tests/pipeline-e2e-offline.test.js` (follow the mocking
   style of `tests/pipeline-postprocess.test.js`: LLM disabled, `global.fetch` throws,
   `core.mjs` sleep mocked): call `main({ out, firstSeenPath, healthPath, scan, write })`
   with temp paths (use `os.tmpdir()` + a unique folder, cleaned in `afterAll`) — NOTE
   `main` reads `prev` from `out`, so seed `out` with a minimal valid previous payload or
   point it at a non-existent file if `loadPrevPayload` tolerates that (check it). The
   injected `scan` returns ≥ 4 messy records: two with the same URL differing only by
   `utm_source` and trailing slash (must collapse to one — note seenUrls dedupe happens
   in `toFullRecords`, which a stub scan bypasses; so assert dedupe via `dedupeCampaigns`
   title-key merge instead, and keep a separate unit assertion for `sourceUrlKey`), one
   with `&amp;` + zero-width in the title, one with inverted dates, one with a
   `javascript:` URL. Assert: the written payload passes `payloadIssues` with no fatal
   and no record issues, the javascript record is absent, text is clean, the ledger file
   was written. Because `FORCE` is read from argv at import time, set
   `process.env.FETCH_FORCE = '1'` before importing the module.

## Acceptance (every cycle)

- [codex] `npx vitest run` — all green (baseline 1108 tests, 62 files)
- [codex] `npx eslint .` — 0 problems
- [claude] `npx vite build --outDir node_modules/.cache/review-dist --emptyOutDir`
- [claude] `git diff --stat` touches only files named in the cycle

## Log

- 2026-12-09 baseline: 1108 tests green; lint had 28 errors, all in build output
  `dist-lab/` → added to eslint ignores (Claude, pre-cycle).
- Committed data audit: 0 fatal; 1 zero-width char in an HDI title (cycle 5 target).
- codex D1+D2: gpt-6.2-sol/xhigh, ~10 min, pass (1179 tests, lint 0). dedupe.mjs untouched (URL compare only a sort tiebreak).
- codex D3+D4+D5: gpt-6.2-sol/xhigh, ~25 min, pass (1235 tests, lint 0 after Claude removed a non-plan export warning in Pictogram.jsx). Review: retry only on transient status/codes, 429 honours Retry-After capped 10s; health ledger written before the gate; sanitize runs first in postProcess.
