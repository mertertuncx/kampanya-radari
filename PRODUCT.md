# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary (confirmed 2026-11-29): the owner's portfolio audience — prospective
employers, recruiters and LinkedIn visitors evaluating Mert as a growth/CRM
analyst who builds data products. They arrive cold from a link, skim on desktop or
phone, and judge in seconds whether this is a serious, real, working product.

Secondary (inferred from the content, not ranked by the owner): people comparing
BES / life-insurance campaigns, and insurance/bank marketers watching competitors.

## Product Purpose

Kampanya Radarı aggregates live Turkish BES (private pension), life-insurance and
insurer brand/loyalty campaigns from insurers' and partner banks' own pages, and
puts them next to official sector data (EGM, SEDDK, TEFAS) and the insurers'
Instagram pulse. Success (owner's words): a visitor sees **the newest and the best
campaigns at a glance, in a wide view**.

## Positioning

The only place that shows every Turkish life/pension insurer's live campaigns in one
view, refreshed by a build-time scraping + AI-enrichment pipeline (22 sources incl.
12 bank channels), with every number grounded in a linked source page and set
against official EGM/TEFAS figures.

## Operating Context

Static SPA on Cloudflare Pages (kampanya.mertertunc.com). Data is baked in at build
time and can be days or months old; the UI recomputes expiry, "new" and counts at
render time in the Turkey calendar day. Visitors filter by category
(BES / Hayat / Marka & Ayrıcalık), insurer, type and free text; state lives in the
URL. A printable PDF report exists.

## Capabilities and Constraints

- Keep every current section (owner: nothing may be cut): campaigns with filters,
  AI overview + exact facts, insurer table, Sosyal Nabız (Instagram), partners,
  archive of expired campaigns, official data (EGM sector, company stats, TEFAS
  funds table), RSS, PDF report, footer disclaimer.
- Every campaign shows its source link; no fabricated campaign terms; sample data
  must stay labelled.
- Static, no backend, strict CSP (script-src 'self'; no third-party scripts; fonts
  from Google Fonts only). No Instagram images published.
- Motion: no decorative motion was the 2026-11-25 owner rule; the 2026-11-29 ask
  ("design is old, unusable, AI-slop; expect strong improvements") reopens the
  visual world but not a return to 3D/aurora effects (undecided beyond that).
- Turkish copy; React 19 + Vite 8; Vitest + Playwright/axe suites must stay green.

## Brand Commitments

Name "Kampanya Radarı". Insurer logos in `public/logos/`. No other binding visual
commitments; the 2026-11-25 dark/neon minimal look is explicitly rejected by the
owner (2026-11-29) and is anti-reference.

## Evidence on Hand

Real data only: `src/data/*.generated.json` (35 live campaigns on 2026-11-29,
archive, EGM/TEFAS figures, Instagram posts from 2026-06-28). No testimonials,
usage numbers or press exist — do not invent them.

## Product Principles

1. Newest and best first: what changed and what is most valuable must be visible
   without scrolling.
2. Breadth at a glance: a wide view of many campaigns beats one-at-a-time reading.
3. Every claim traceable to its source page or official dataset.
4. It must read as a real, maintained product, never a template demo.

## Accessibility & Inclusion

WCAG AA contrast, keyboard and focus support, `prefers-reduced-motion` respected
(axe gate in e2e).
