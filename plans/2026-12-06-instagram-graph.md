# Instagram Graph API (Business Discovery) — pure client module

Goal: a small, pure, testable module that builds Business Discovery requests and maps the
response to the canonical post shape that `scripts/social-merge.mjs` already consumes.
Docs (verified 2026-12-06): `GET https://graph.facebook.com/{version}/{ig-user-id}?fields=business_discovery.username({username}){followers_count,media_count,media.limit(N){...}}&access_token=...`
Media fields: id, caption, media_type (IMAGE | VIDEO | CAROUSEL_ALBUM), media_url, permalink, timestamp, like_count (omitted when hidden), comments_count.

## Files to touch
- NEW `scripts/instagram-graph.mjs`
- NEW `tests/instagram-graph.test.js`

## Steps
1. `export const GRAPH_VERSION = 'v27.0'` and `export const MEDIA_FIELDS = 'id,caption,media_type,media_url,permalink,timestamp,like_count,comments_count'`.
2. `export function discoveryUrl({ igUserId, username, limit = 8, version = GRAPH_VERSION, token })` → string.
   Validate: igUserId must match /^\d+$/, username must match /^[A-Za-z0-9._]{1,30}$/, limit integer 1..50,
   token non-empty string; otherwise throw `Error` with a clear English message (never include the token in the message).
   Build with `URL` + `searchParams.set('fields', ...)` and `searchParams.set('access_token', token)`.
   fields value exactly: `business_discovery.username(<username>){followers_count,media_count,media.limit(<limit>){<MEDIA_FIELDS>}}`.
3. `export function shortcodeFromPermalink(permalink)` → the code from `https://www.instagram.com/p/<code>/` or `/reel/<code>/`, else null.
4. `export function graphMediaToPost(m)` → `{ shortcode, permalink, caption, mediaUrl, thumbnailUrl, timestamp, type, isVideo, likeCount, commentCount }`:
   caption `m.caption ?? ''`; mediaUrl and thumbnailUrl both `m.media_url ?? null`; timestamp = ISO string of `m.timestamp`
   (Graph returns e.g. "2026-12-01T10:00:00+0000"; normalise with `new Date(...)`, null if invalid);
   type: CAROUSEL_ALBUM → 'carousel', VIDEO → 'video', else 'image'; isVideo = media_type === 'VIDEO';
   likeCount/commentCount numbers or null. Pure, no mutation.
5. `export function discoveryToProfile(json, limit = 8)` → `{ followers, isVerified: null, posts }` from
   `json.business_discovery` (followers_count number or null; posts = media.data mapped with graphMediaToPost, sliced to limit).
   If `json.error` exists throw `Error(\`Graph API error \${code}: \${message}\`)` (code/message from json.error). If business_discovery missing, throw.
6. `export function isRateLimitError(err)` → true when message contains 'Graph API error 4:' or 'Graph API error 17:' or 'Graph API error 32:' or 'Graph API error 613:'.
7. Tests (Vitest, AAA): URL shape (decode fields param and compare exactly), validation throws for bad id/username/limit/missing token and the message never contains the token;
   shortcode for /p/ and /reel/ and junk; media mapping for all three media types, hidden like_count → null, bad timestamp → null;
   discoveryToProfile happy path + error object + missing business_discovery; isRateLimitError true/false cases.

## Acceptance
- [codex] `npx vitest run tests/instagram-graph.test.js` passes
- [codex] `npx eslint scripts/instagram-graph.mjs tests/instagram-graph.test.js` clean

## Out of scope
fetch-social.mjs integration, network calls, .env, any other file.
