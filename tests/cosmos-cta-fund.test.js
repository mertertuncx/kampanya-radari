import { describe, it, expect } from 'vitest'
import { ctaTapAction, discHiddenBy } from '../src/components/cosmos/cosmos-interaction.js'
import {
  buildCosmosModel,
  hubFundStat,
  officialSizeMetric,
  officialSizesFrom,
} from '../src/components/cosmos/cosmos-model.js'
import { hubTipHTML, fundParts } from '../src/components/cosmos/cosmos-tooltip.js'
import { mergeCompanyRows } from '../src/lib/official.js'
import { companyStats } from '../src/data/official.js'
import { fundsByInsurer } from '../src/data/funds.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'

const hub = (slug) => ({ kind: 'hub', ref: { h: { slug, name: slug } } })
const sat = (slug) => ({ kind: 'sat', sat: { slug, insurer: slug, name: 'K' } })

describe('ctaTapAction — a tap on the card CTA band', () => {
  it('switches the card when another insurer’s planet is under the band (no wrong-insurer filter)', () => {
    expect(ctaTapAction(hub('garanti-emeklilik'), hub('hdi-fibaemeklilik'))).toBe('switch')
  })

  it('switches for another insurer’s satellite too', () => {
    expect(ctaTapAction(sat('agesa'), hub('qnb-sigorta'))).toBe('switch')
  })

  it('selects when nothing is under the band', () => {
    expect(ctaTapAction(null, hub('hdi-fibaemeklilik'))).toBe('select')
  })

  it('selects when the node under the band belongs to the open card’s insurer', () => {
    expect(ctaTapAction(sat('turkiye-hayat'), hub('turkiye-hayat'))).toBe('select')
    expect(ctaTapAction(hub('turkiye-hayat'), sat('turkiye-hayat'))).toBe('select')
  })

  it('selects when the opaque band hides the other planet completely (the tap targets the CTA text)', () => {
    expect(ctaTapAction(hub('hdi-fibaemeklilik'), hub('turkiye-hayat'), true)).toBe('select')
  })
})

describe('discHiddenBy — is a planet disc entirely under the opaque CTA band?', () => {
  const band = { left: 9, right: 311, top: 301, bottom: 345 }
  it('true for a small planet wholly inside the band (HDI under the Türkiye Hayat card at 320px)', () => {
    expect(discHiddenBy(band, { x: 156, y: 329, r: 11 })).toBe(true)
    expect(discHiddenBy(band, { x: 156, y: 340, r: 11 })).toBe(false) // pokes 6px below the band
  })
  it('false when any part of the disc is visible outside the band (Garanti at 412px)', () => {
    expect(discHiddenBy({ left: 47, right: 365, top: 389, bottom: 433 }, { x: 123, y: 373, r: 44 })).toBe(false)
  })
})

describe('officialSizesFrom / hubFundStat — EGM voluntary fund is the "Fon büyüklüğü" basis', () => {
  const stats = [
    { slug: 'a', participants: 100, voluntaryFund: 300 },
    { slug: 'b', participants: 50, voluntaryFund: 100 },
  ]
  const tefas = { a: { fundSize: 900 }, b: { fundSize: 50 }, c: { fundSize: 70 } }
  const sizes = officialSizesFrom(stats, tefas)

  it('labels EGM data as EGM with the same sector share the Resmî Veri section computes', () => {
    expect(hubFundStat('a', sizes)).toEqual({ source: 'egm', value: 300, share: 75 })
  })

  it('falls back to the TEFAS total only under its own TEFAS label', () => {
    expect(hubFundStat('c', sizes)).toEqual({ source: 'tefas', value: 70, share: null })
  })

  it('returns null when neither source knows the company', () => {
    expect(hubFundStat('qnb-sigorta', sizes)).toBeNull()
  })

  it('sizes planets on EGM (participants + voluntary fund), never on the TEFAS total', () => {
    const metric = officialSizeMetric([{ count: 1 }], sizes)
    // b: 0.5·(50/100) + 0.5·(100/300) — TEFAS 50 vs 900 would give a much smaller value
    expect(metric('b', 1)).toBeCloseTo(0.5 * 0.5 + 0.5 * (100 / 300))
    // c has TEFAS only → no EGM size (smallest planet), not sized by TEFAS
    expect(metric('c', 1)).toBe(0)
  })

  it('uses the campaign count only when there is no EGM data at all', () => {
    const empty = officialSizesFrom([], tefas)
    const metric = officialSizeMetric([{ count: 4 }, { count: 2 }], empty)
    expect(metric('a', 2)).toBe(0.5)
  })
})

describe('buildCosmosModel — hub fund numbers match the Resmî Veri section (real data)', () => {
  const rows = mergeCompanyRows(companyStats, fundsByInsurer, TRACKED_INSURERS, null)
  const egm = rows.find((r) => r.slug === 'turkiye-hayat' && Number.isFinite(r.voluntaryFund))
  const campaigns = [
    {
      id: 't',
      insurer: 'Türkiye Hayat ve Emeklilik',
      insurerSlug: 'turkiye-hayat',
      category: 'bes',
      title: 'T',
      sourceUrl: 'https://example.com',
    },
  ]

  it.runIf(Boolean(egm))('shows the EGM voluntary BES fund + share, not the TEFAS sum', () => {
    const [h] = buildCosmosModel(campaigns, new Date('2026-11-11T12:00:00Z')).hubs
    expect(h.fundStat.source).toBe('egm')
    expect(h.fundStat.value).toBe(egm.voluntaryFund)
    expect(h.fundStat.share).toBeCloseTo(egm.voluntaryShare)
    const tefas = fundsByInsurer['turkiye-hayat']?.fundSize
    if (typeof tefas === 'number') expect(h.fundStat.value).not.toBe(tefas)
  })
})

describe('hubTipHTML — fund stat label follows its source', () => {
  const base = { name: 'X', short: 'X', accent: '#c5a9ff', count: 1, totalPosts: 0, series: null, themeDist: [] }

  it('EGM → "Fon büyüklüğü" with one-decimal value and sector share', () => {
    const html = hubTipHTML({ ...base, fundStat: { source: 'egm', value: 392341964142, share: 19.94 } })
    expect(html).toContain('Fon büyüklüğü')
    expect(html).toContain('392,3 <em>milyar ₺</em>')
    expect(html).toContain('%19,9 sektör payı')
    expect(html).not.toContain('TEFAS')
  })

  it('TEFAS → "TEFAS fon toplamı", never the EGM label', () => {
    const html = hubTipHTML({ ...base, fundStat: { source: 'tefas', value: 525960296226, share: null } })
    expect(html).toContain('TEFAS fon toplamı')
    expect(html).not.toContain('Fon büyüklüğü')
  })

  it('no data → no fund stat', () => {
    expect(hubTipHTML({ ...base, fundStat: null })).not.toContain('cosmos__tip-stat')
  })
})

describe('fundParts — same precision as the Resmî Veri compact TL', () => {
  it('formats billions with one decimal ("392,3 milyar ₺" ↔ "₺392,3 Mr")', () => {
    expect(fundParts(392341964142)).toEqual({ value: '392,3', unit: 'milyar ₺' })
    expect(fundParts(31430851768)).toEqual({ value: '31,4', unit: 'milyar ₺' })
  })

  it('keeps sub-billion values in millions', () => {
    expect(fundParts(536805972)).toEqual({ value: '536,8', unit: 'milyon ₺' })
  })
})
