import { describe, it, expect } from 'vitest'
import { hitKey } from '../src/components/cosmos/cosmos-pick.js'
import { satTipHTML, hubTipHTML, participantsText } from '../src/components/cosmos/cosmos-tooltip.js'
import { buildCosmosModel } from '../src/components/cosmos/cosmos-model.js'
import { socialAccounts, socialGeneratedAt } from '../src/data/social.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import {
  flattenPosts,
  filterByWindow,
  insurerMapFrom,
  socialAnchorMs,
  WINDOW_DAYS,
} from '../src/lib/social.js'

describe('hitKey — stable identity of a hovered cosmos node', () => {
  it('keys hubs by slug and satellites by slug + name', () => {
    expect(hitKey({ kind: 'hub', ref: { h: { slug: 'agesa' } } })).toBe('hagesa')
    expect(hitKey({ kind: 'sat', sat: { slug: 'agesa', name: 'BES’te İade' } })).toBe(
      'sagesa-BES’te İade',
    )
  })

  it('returns null for no hit', () => {
    expect(hitKey(null)).toBeNull()
  })
})

describe('satTipHTML — days-left wording (TR calendar-day diff)', () => {
  const sat = { insurer: 'AgeSA', name: 'X', category: 'bes', color: '#6ce6f3' }

  it('reads "Bugün son gün" on the last day (diff 0)', () => {
    expect(satTipHTML(sat, 0)).toContain('Bugün son gün')
  })

  it('reads "N gün kaldı" for future days', () => {
    expect(satTipHTML(sat, 1)).toContain('1 gün kaldı')
    expect(satTipHTML(sat, 12)).toContain('12 gün kaldı')
  })

  it('omits the days chip for expired or dateless campaigns', () => {
    expect(satTipHTML(sat, -1)).not.toContain('cosmos__tip-days')
    expect(satTipHTML(sat, null)).not.toContain('cosmos__tip-days')
  })
})

describe('buildCosmosModel — social pulse window anchored to the snapshot', () => {
  // Ziyaret anı sosyal görüntüden çok sonra: pencere "şimdi"ye göre kesilseydi boş kalırdı.
  const FAR_FUTURE = new Date('2031-01-01T00:00:00Z')
  const slugs = [...new Set(socialAccounts.map((a) => a.slug))].filter(Boolean)
  const campaigns = slugs.map((slug) => ({
    id: `t-${slug}`,
    insurer: slug,
    insurerSlug: slug,
    category: 'bes',
    title: 'Test',
    sourceUrl: 'https://example.com',
  }))

  it('counts the posts inside the snapshot window, not the visit-time window', () => {
    const model = buildCosmosModel(campaigns, FAR_FUTURE)
    const anchor = socialAnchorMs(socialGeneratedAt, FAR_FUTURE.getTime())
    const inWindow = filterByWindow(
      flattenPosts(socialAccounts, insurerMapFrom(TRACKED_INSURERS)),
      WINDOW_DAYS,
      anchor,
    )
    const totalRecent = model.hubs.reduce((sum, h) => sum + h.recent, 0)
    expect(totalRecent).toBe(inWindow.filter((p) => slugs.includes(p.slug)).length)
  })

  it('keeps satellite activity on the visit clock (isCurrent at now)', () => {
    const expired = { ...campaigns[0], id: 'old', endDate: '2030-12-31' }
    const live = { ...campaigns[0], id: 'live', endDate: '2031-02-01' }
    const model = buildCosmosModel([expired, live], FAR_FUTURE)
    expect(model.sats).toHaveLength(1)
  })
})

describe('participantsText — Turkish number format in the hub tooltip', () => {
  it('uses a decimal comma and the word "milyon" instead of "1.78M"', () => {
    expect(participantsText(1784343)).toBe('1,78 milyon')
  })

  it('switches to "bin" below a million (no misleading "0,13 milyon")', () => {
    expect(participantsText(130400)).toBe('130 bin')
  })

  it('keeps small counts exact', () => {
    expect(participantsText(950)).toBe('950')
  })
})

describe('hubTipHTML — honest dating of the social pulse window', () => {
  const baseHub = {
    name: 'Örnek Hayat',
    short: 'Örnek',
    accent: '#c5a9ff',
    count: 2,
    totalPosts: 3,
    participants: 1784343,
    fund: null,
    series: [0, 1, 0, 2, 0, 0, 1, 0, 0, 0, 0, 3],
    themeDist: [],
  }

  it('labels the sparkline with the snapshot end date when the snapshot is older than today', () => {
    const html = hubTipHTML({ ...baseHub, pulseAsOfMs: Date.parse('2026-06-28T12:00:00Z') })
    expect(html).toContain('28 Haz 2026 itibarıyla')
    expect(html).toContain('1,78 milyon katılımcı')
    expect(html).not.toContain('M katılımcı')
  })

  it('omits the date caption for a same-day snapshot', () => {
    const html = hubTipHTML({ ...baseHub, pulseAsOfMs: null })
    expect(html).not.toContain('itibarıyla')
  })
})

describe('buildCosmosModel — social snapshot freshness flags', () => {
  const slug = socialAccounts.find((a) => a.slug)?.slug
  const campaigns = [
    { id: 't', insurer: slug, insurerSlug: slug, category: 'bes', title: 'T', sourceUrl: 'https://example.com' },
  ]
  const snapshotMs = Date.parse(socialGeneratedAt)

  it('marks the pulse as not live (no ping rings) once the window lies entirely in the past', () => {
    const later = new Date(snapshotMs + (WINDOW_DAYS + 1) * 86400000)
    const [hub] = buildCosmosModel(campaigns, later).hubs
    expect(hub.pulseLive).toBe(false)
    expect(hub.pulseAsOfMs).toBe(snapshotMs)
  })

  it('keeps the pulse live and undated on the snapshot day', () => {
    const [hub] = buildCosmosModel(campaigns, new Date(snapshotMs + 3600000)).hubs
    expect(hub.pulseLive).toBe(true)
    expect(hub.pulseAsOfMs).toBeNull()
  })
})
