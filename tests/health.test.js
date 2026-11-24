import { describe, it, expect } from 'vitest'
import {
  evaluateHealthGate,
  liveCountOf,
  payloadIsEnriched,
  unregisteredSlugs,
  enrichmentFillRate,
  enrichmentWarnings,
} from '../scripts/health.mjs'

// Ortak taban: sağlıklı bir koşu (hiçbir kapı tetiklenmez)
const healthy = {
  publishableCount: 20,
  scanned: 22,
  totalSources: 22,
  llmOn: true,
  prevEnriched: true,
  allowDowngrade: false,
}

describe('payloadIsEnriched — AI zenginleştirme tespiti', () => {
  it('overview paragrafı varsa zengindir', () => {
    expect(payloadIsEnriched({ overview: 'Bu hafta 20 kampanya...', campaigns: [] })).toBe(true)
  })

  it('kampanyaların çoğu AI alanı (name/reward/action) taşıyorsa zengindir', () => {
    const campaigns = [
      { title: 'x', name: 'BES Hoş Geldin', reward: '₺500' },
      { title: 'y', reward: '₺1.000 hediye' },
      { title: 'z' }, // ham
    ]
    expect(payloadIsEnriched({ overview: null, campaigns })).toBe(true)
  })

  it('yalnız ham başlıklar (AI alanı yok) → zengin DEĞİL', () => {
    const campaigns = [{ title: 'x' }, { title: 'y' }, { title: 'z' }]
    expect(payloadIsEnriched({ overview: null, campaigns })).toBe(false)
  })

  it('tek tük elle alanlı sezgisel çıktı yarıyı geçmezse zengin DEĞİL', () => {
    const campaigns = [{ title: 'x', reward: '₺5' }, { title: 'y' }, { title: 'z' }, { title: 'w' }]
    expect(payloadIsEnriched({ overview: null, campaigns })).toBe(false)
  })

  it('null / boş / kampanyasız payload → zengin DEĞİL', () => {
    expect(payloadIsEnriched(null)).toBe(false)
    expect(payloadIsEnriched({})).toBe(false)
    expect(payloadIsEnriched({ overview: null, campaigns: [] })).toBe(false)
  })
})

describe('evaluateHealthGate — şüpheli koşu koruması', () => {
  it('sağlıklı koşu geçer', () => {
    expect(evaluateHealthGate(healthy)).toEqual({ block: false, reason: null })
  })

  it('0 yayınlanabilir kampanya → bloklanır', () => {
    const r = evaluateHealthGate({ ...healthy, publishableCount: 0 })
    expect(r.block).toBe(true)
    expect(r.reason).toMatch(/yayınlanabilir kampanya 0/)
  })

  it('kaynakların < %60 taranabildi → bloklanır', () => {
    // 22 kaynak, eşik = ceil(22*0.6) = 14; 13 tarandı → blok
    const r = evaluateHealthGate({ ...healthy, scanned: 13 })
    expect(r.block).toBe(true)
    expect(r.reason).toMatch(/13\/22/)
  })

  it('eşiğin tam üstü tarama geçer', () => {
    // 14 tarandı = eşik → geçer
    expect(evaluateHealthGate({ ...healthy, scanned: 14 }).block).toBe(false)
  })
})

describe('evaluateHealthGate — sayı düşüşü koruması', () => {
  it('hâlâ geçerli kayıtların yarısından fazlası kaybolursa bloklanır', () => {
    const r = evaluateHealthGate({ ...healthy, publishableCount: 2, prevLiveCount: 20 })
    expect(r.block).toBe(true)
    expect(r.reason).toMatch(/20 → 2/)
  })
  it('eşikte (yarısı) geçer; --allow-drop kaçış kapısı', () => {
    expect(evaluateHealthGate({ ...healthy, publishableCount: 10, prevLiveCount: 20 }).block).toBe(
      false,
    )
    expect(
      evaluateHealthGate({ ...healthy, publishableCount: 2, prevLiveCount: 20, allowDrop: true })
        .block,
    ).toBe(false)
  })
  it('liveCountOf: süresi dolmuşları taban saymaz', () => {
    const prev = {
      campaigns: [{ endDate: '2026-07-31' }, { endDate: '2026-12-31' }, {}],
    }
    expect(liveCountOf(prev, '2026-11-11')).toBe(2)
    expect(liveCountOf(null, '2026-11-11')).toBe(0)
  })
})

describe('evaluateHealthGate — nitelik düşüşü koruması (P0-3)', () => {
  it('LLM kapalı + önceki veri AI-zengin → bloklanır (veri kaybını önle)', () => {
    const r = evaluateHealthGate({ ...healthy, llmOn: false, prevEnriched: true })
    expect(r.block).toBe(true)
    expect(r.reason).toMatch(/--allow-downgrade/)
  })

  it('--allow-downgrade ile bilinçli düşüşe izin verilir', () => {
    const r = evaluateHealthGate({
      ...healthy,
      llmOn: false,
      prevEnriched: true,
      allowDowngrade: true,
    })
    expect(r.block).toBe(false)
  })

  it('LLM kapalı ama önceki veri de zengin DEĞİLse (ilk kurulum) → geçer', () => {
    const r = evaluateHealthGate({ ...healthy, llmOn: false, prevEnriched: false })
    expect(r.block).toBe(false)
  })

  it('LLM açıksa düşüş kapısı hiç devreye girmez', () => {
    expect(evaluateHealthGate({ ...healthy, llmOn: true, prevEnriched: true }).block).toBe(false)
  })

  it('şüpheli-koşu kapısı, düşüş kapısından önce gelir (0 kampanya önceliklidir)', () => {
    const r = evaluateHealthGate({
      ...healthy,
      publishableCount: 0,
      llmOn: false,
      prevEnriched: true,
    })
    expect(r.reason).toMatch(/yayınlanabilir kampanya 0/)
  })
})

describe('unregisteredSlugs — TRACKED_INSURERS sözleşmesi', () => {
  const registry = ['agesa', 'allianz', 'turkiye-hayat']

  it('hepsi kayıtlıysa boş döner', () => {
    const camps = [{ insurerSlug: 'agesa' }, { insurerSlug: 'allianz' }]
    expect(unregisteredSlugs(camps, registry)).toEqual([])
  })

  it('yetim slug\'ı yakalar ve tekilleştirir', () => {
    const camps = [
      { insurerSlug: 'agesa' },
      { insurerSlug: 'bilinmeyen-firma' },
      { insurerSlug: 'bilinmeyen-firma' },
    ]
    expect(unregisteredSlugs(camps, registry)).toEqual(['bilinmeyen-firma'])
  })

  it('slug\'ı olmayan / boş kayıtları yok sayar', () => {
    const camps = [{ insurerSlug: '' }, { title: 'slug yok' }, null]
    expect(unregisteredSlugs(camps, registry)).toEqual([])
  })
})

describe('kısmi çürüme — AI alan doluluğu', () => {
  const full = [
    { name: 'A', reward: '₺1' },
    { name: 'B', reward: '₺2' },
  ]
  const empty = [{ title: 'A' }, { title: 'B' }]

  it('enrichmentFillRate: dolu → 1, boş → 0, boş liste → 1', () => {
    expect(enrichmentFillRate(full)).toBe(1)
    expect(enrichmentFillRate(empty)).toBe(0)
    expect(enrichmentFillRate([])).toBe(1)
  })

  it('düşük doluluk → uyarı', () => {
    const w = enrichmentWarnings(empty, null)
    expect(w.length).toBeGreaterThan(0)
    expect(w[0]).toMatch(/doluluğu düşük/)
  })

  it('tam doluluk + prev yok → uyarı yok', () => {
    expect(enrichmentWarnings(full, null)).toEqual([])
  })

  it('önceki yayına göre belirgin düşüş → ayrı uyarı', () => {
    const w = enrichmentWarnings(empty, { campaigns: full })
    // hem "düşük" hem "düştü" tetiklenir
    expect(w.some((m) => /düştü/.test(m))).toBe(true)
  })

  it('doluluk korunuyorsa (ikisi de tam) → uyarı yok', () => {
    expect(enrichmentWarnings(full, { campaigns: full })).toEqual([])
  })
})
