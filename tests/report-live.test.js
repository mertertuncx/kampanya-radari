import { describe, it, expect } from 'vitest'
import { reportCampaignModel, reportStalenessNote } from '../src/components/report/report-live.js'
import { freshnessOf } from '../src/lib/live-model.js'

// Sekme 31 Ara 2026 23:50'de (TR) açıldı, rapor 01 Oca 2027 00:10'da (TR) basıldı.
const MOUNT = new Date('2026-12-31T20:50:00Z')
const PRINT = new Date('2026-12-31T21:10:00Z')

const camp = (over) => ({
  insurer: 'AgeSA',
  insurerSlug: 'agesa',
  category: 'bes',
  title: 'Kampanya',
  sourceUrl: 'https://example.com/k',
  sourceName: 'example.com',
  ...over,
})

const endsToday = camp({ id: 'a', endDate: '2026-12-31', insurer: 'Allianz', insurerSlug: 'allianz' })
const endsMidJan = camp({ id: 'b', endDate: '2027-01-15' })
const startsNewYear = camp({ id: 'c', startDate: '2027-01-01', endDate: '2027-02-01' })
// App'in mount anında süzdüğü canlı küme (hepsi o an canlı).
const mountLive = [endsToday, endsMidJan, startsNewYear]

describe('reportCampaignModel — rapor modeli BASKI anına göre kurulur', () => {
  it('drops a campaign that ended before the print-time TR day even if the caller passed a mount-time live set', () => {
    const m = reportCampaignModel({ campaigns: mountLive, generatedAt: null, overview: null }, PRINT)
    expect(m.live.map((c) => c.id)).toEqual(['b', 'c'])
    expect(m.endingSoon.map((c) => c.id)).not.toContain('a')
  })

  it('counts a campaign as active once its start day arrives at print time', () => {
    const atMount = reportCampaignModel({ campaigns: mountLive, generatedAt: null, overview: null }, MOUNT)
    const atPrint = reportCampaignModel({ campaigns: mountLive, generatedAt: null, overview: null }, PRINT)
    expect(atMount.upcoming.map((c) => c.id)).toEqual(['c'])
    expect(atPrint.upcoming).toHaveLength(0)
    expect(atPrint.active.map((c) => c.id)).toEqual(['b', 'c'])
  })

  it('recomputes facts (companies, top insurer) from the print-time live set', () => {
    const m = reportCampaignModel({ campaigns: mountLive, generatedAt: null, overview: null }, PRINT)
    expect(m.facts.companies).toBe(1)
    expect(m.facts.topInsurer.insurer).toBe('AgeSA')
  })

  it('hides the AI overview when the data turns stale between mount and print', () => {
    // Eşik AI_OVERVIEW_MAX_AGE_DAYS = 7: mount anında 7 gün (gösterilir),
    // baskı anında 8 gün (gizlenir).
    const generatedAt = '2026-12-24T22:00:00Z'
    const fresh = reportCampaignModel(
      { campaigns: mountLive, generatedAt, overview: 'Özet' },
      new Date('2026-12-31T23:00:00Z'),
    )
    const stale = reportCampaignModel(
      { campaigns: mountLive, generatedAt, overview: 'Özet' },
      new Date('2027-01-02T00:00:00Z'),
    )
    expect(fresh.overview).toBe('Özet')
    expect(stale.overview).toBeNull()
  })

  it('exposes the print-time freshness so the report can word its staleness note', () => {
    const m = reportCampaignModel(
      { campaigns: mountLive, generatedAt: '2026-07-07T05:37:18Z', overview: null },
      new Date('2026-11-11T09:00:00Z'),
    )
    expect(m.freshness.isStale).toBe(true)
    expect(m.freshness.canShowAiOverview).toBe(false)
  })

  it('does not mutate the campaigns it is given', () => {
    const input = [...mountLive]
    const snap = JSON.stringify(input)
    reportCampaignModel({ campaigns: input, generatedAt: null, overview: null }, PRINT)
    expect(JSON.stringify(input)).toBe(snap)
    expect(input).toHaveLength(3)
  })
})

describe('reportStalenessNote — PDF tazelik notu ekrandaki iddiayla tutarlı', () => {
  const SCAN = '2026-07-07T05:37:18Z'
  const note = (now, hadOverview = true) =>
    reportStalenessNote({ generatedAt: SCAN, freshness: freshnessOf(SCAN, new Date(now)), hadOverview })

  it('says campaign terms are as of the scan date and counts drop expired ones (stale data)', () => {
    const text = note('2026-11-11T09:00:00Z')
    expect(text).toMatch(/Kampanya koşulları .* son taramadaki \(07 Tem 2026\) haliyle/)
    expect(text).toMatch(/süresi rapor tarihi itibarıyla dolanlar çıkarılarak hesaplandı/)
    expect(text).toMatch(/taramadan sonra başlayan kampanyalar bu veride yok/)
    // Eski yanıltıcı iddia: "sayılar rapor tarihine göre yeniden hesaplandı" (her şey güncelmiş gibi)
    expect(text).not.toMatch(/rapor tarihine göre yeniden hesaplandı/)
  })

  it('mentions the dropped AI overview only when the payload had one and it is too old to show', () => {
    expect(note('2026-11-11T09:00:00Z')).toMatch(/^Yapay zekâ özeti 07 Tem 2026 tarihli/)
    expect(note('2026-11-11T09:00:00Z', false)).not.toMatch(/Yapay zekâ/)
    // 4 gün: bayat ama AI paragrafı hâlâ gösterilir → AI cümlesi yok, koşul notu var
    const midAge = note('2026-07-11T09:00:00Z')
    expect(midAge).not.toMatch(/Yapay zekâ/)
    expect(midAge).toMatch(/son taramadaki \(07 Tem 2026\)/)
  })

  it('is null for fresh data or unknown scan date (sample data)', () => {
    expect(note('2026-07-08T09:00:00Z')).toBeNull()
    expect(
      reportStalenessNote({ generatedAt: null, freshness: { isStale: true }, hadOverview: true }),
    ).toBeNull()
  })
})