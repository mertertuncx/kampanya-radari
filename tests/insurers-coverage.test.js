import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { sources } from '../scripts/sources.js'
import { INSURER_FAMILY } from '../scripts/dedupe.mjs'
import {
  TRACKED_INSURERS,
  isLifePension,
  hasCampaignPage,
} from '../src/data/insurers.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const official = JSON.parse(
  readFileSync(resolve(__dirname, '../src/data/official.generated.json'), 'utf8'),
)

// Kapsam ağı metni kayıt defterinden türetilir ("N hayat & emeklilik şirketi",
// "kampanya sayfası yok"). Bu bayraklar elle tutulur → resmî listeyle ve gerçek
// kaynak yapılandırmasıyla kilitlenir; biri değişince ön yüz yalan söylemesin.
describe('insurers.js bayrakları — resmî liste ve kaynaklarla tutarlı', () => {
  it('hayat & emeklilik alt kümesi = resmî (SEDDK) listedeki TEKİL şirketler', () => {
    const officialSlugs = new Set(official.licensedCompanies.map((c) => c.slug).filter(Boolean))
    const lifePension = new Set(TRACKED_INSURERS.filter(isLifePension).map((i) => i.slug))
    expect([...lifePension].sort()).toEqual([...officialSlugs].sort())
  })

  it('kampanya sayfası olan HER firmanın en az bir taranan kaynağı var; olmayanın yok', () => {
    const family = (slug) => INSURER_FAMILY[slug] ?? slug
    const scanned = new Set(sources.map((s) => family(s.insurerSlug)))
    for (const insurer of TRACKED_INSURERS) {
      expect(scanned.has(insurer.slug), insurer.slug).toBe(hasCampaignPage(insurer))
    }
  })

  it('hayat dışı izlenen firma (QNB Sigorta) hayat & emeklilik sayılmaz', () => {
    const qnb = TRACKED_INSURERS.find((i) => i.slug === 'qnb-sigorta')
    expect(isLifePension(qnb)).toBe(false)
  })
})
