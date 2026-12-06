import { describe, expect, it } from 'vitest'
import { buildLabSnapshot } from '../scripts/lab-snapshot.mjs'

const today = '2026-12-06'
const generatedAt = '2026-12-06T00:00:00Z'

describe('buildLabSnapshot', () => {
  it('drops expired campaigns and keeps campaigns ending today or without an end date', () => {
    const payload = {
      generatedAt,
      campaigns: [
        { id: 'expired', endDate: '2026-12-05' },
        { id: 'ends-today', endDate: today },
        { id: 'open-ended' },
      ],
    }

    const snapshot = buildLabSnapshot(payload, [], today, new Set())

    expect(snapshot.generatedAt).toBe(generatedAt)
    expect(snapshot.count).toBe(2)
    expect(snapshot.campaigns.map(({ id }) => id)).toEqual(['ends-today', 'open-ended'])
  })

  it('parses TL rewards and uses null for rewards without a monetary amount', () => {
    const payload = {
      generatedAt,
      campaigns: [{ reward: '2.500 TL hediye' }, { reward: '10.000 mil' }],
    }

    const snapshot = buildLabSnapshot(payload, [], today, new Set())

    expect(snapshot.campaigns.map(({ amount }) => amount)).toEqual([2500, null])
  })

  it('includes existing logos and returns null when a slug has no logo', () => {
    const payload = {
      generatedAt,
      campaigns: [
        { insurerSlug: 'known', insurer: 'Known Insurer', name: 'Campaign name' },
        { insurerSlug: 'unknown', insurer: 'Unknown Insurer', title: 'Campaign title' },
      ],
    }
    const insurers = [{ slug: 'known', short: 'Known' }]

    const snapshot = buildLabSnapshot(payload, insurers, today, new Set(['known']))

    expect(snapshot.campaigns).toMatchObject([
      { slug: 'known', short: 'Known', name: 'Campaign name', logo: '/logos/known.png' },
      { slug: 'unknown', short: 'Unknown Insurer', name: 'Campaign title', logo: null },
    ])
  })

  it('sorts by descending start date with missing dates last', () => {
    const payload = {
      generatedAt,
      campaigns: [
        { id: 'undated' },
        { id: 'older', startDate: '2026-11-10' },
        { id: 'newer', startDate: '2026-12-02' },
      ],
    }

    const snapshot = buildLabSnapshot(payload, [], today, new Set())

    expect(snapshot.campaigns.map(({ id }) => id)).toEqual(['newer', 'older', 'undated'])
  })

  it('leaves all inputs unchanged', () => {
    const payload = {
      generatedAt,
      campaigns: [
        { id: 'older', startDate: '2026-11-01', insurerSlug: 'known' },
        { id: 'newer', startDate: '2026-12-01', insurerSlug: 'known' },
      ],
    }
    const insurers = [{ slug: 'known', short: 'Known' }]
    const logoSlugs = new Set(['known'])
    const originalPayload = structuredClone(payload)
    const originalInsurers = structuredClone(insurers)
    const originalLogoSlugs = new Set(logoSlugs)

    buildLabSnapshot(payload, insurers, today, logoSlugs)

    expect(payload).toEqual(originalPayload)
    expect(insurers).toEqual(originalInsurers)
    expect(logoSlugs).toEqual(originalLogoSlugs)
  })
})
