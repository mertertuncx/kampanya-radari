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

  it('copies campaign details as provided and uses null for missing fields', () => {
    const details = { summary: ' Campaign summary ', action: '', product: 'BES', title: 'Original title' }
    const payload = { generatedAt, campaigns: [{ ...details, name: 'Display name' }, {}] }

    const snapshot = buildLabSnapshot(payload, [], today, new Set())

    expect(snapshot.campaigns).toMatchObject([
      { ...details, name: 'Display name' },
      { summary: null, action: null, product: null, title: null },
    ])
  })

  it('lists distinct live insurers with matching stats in descending participant order', () => {
    const payload = {
      generatedAt,
      campaigns: [
        { insurerSlug: 'unmatched', insurer: 'Unmatched Insurer' },
        { insurerSlug: 'small', insurer: 'Small Insurer' },
        { insurerSlug: 'large', insurer: 'Large Insurer' },
        { insurerSlug: 'large', insurer: 'Large Insurer' },
        { insurerSlug: 'expired', insurer: 'Expired Insurer', endDate: '2026-12-05' },
      ],
    }
    const insurers = [{ slug: 'large', short: 'Large' }]
    const companyStats = [
      { slug: 'small', participants: 0, voluntaryFund: 0, contracts: 0 },
      { slug: 'large', participants: 200, voluntaryFund: 300.5, contracts: 400 },
      { slug: 'expired', participants: 500, voluntaryFund: 600, contracts: 700 },
    ]

    const snapshot = buildLabSnapshot(payload, insurers, today, new Set(), companyStats)

    expect(snapshot.insurers).toEqual([
      { slug: 'large', insurer: 'Large Insurer', short: 'Large', participants: 200, voluntaryFund: 300.5, contracts: 400 },
      { slug: 'small', insurer: 'Small Insurer', short: 'Small Insurer', participants: 0, voluntaryFund: 0, contracts: 0 },
      { slug: 'unmatched', insurer: 'Unmatched Insurer', short: 'Unmatched Insurer', participants: null, voluntaryFund: null, contracts: null },
    ])
  })

  it('uses null insurer stats when called without company stats', () => {
    const payload = { generatedAt, campaigns: [{ insurerSlug: 'known', insurer: 'Known Insurer' }] }

    const snapshot = buildLabSnapshot(payload, [], today, new Set())

    expect(snapshot.insurers).toEqual([
      { slug: 'known', insurer: 'Known Insurer', short: 'Known Insurer', participants: null, voluntaryFund: null, contracts: null },
    ])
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
    const companyStats = [{ slug: 'known', participants: 100, voluntaryFund: 200, contracts: 300 }]
    const originalPayload = structuredClone(payload)
    const originalInsurers = structuredClone(insurers)
    const originalLogoSlugs = new Set(logoSlugs)
    const originalCompanyStats = structuredClone(companyStats)

    buildLabSnapshot(payload, insurers, today, logoSlugs, companyStats)

    expect(payload).toEqual(originalPayload)
    expect(insurers).toEqual(originalInsurers)
    expect(logoSlugs).toEqual(originalLogoSlugs)
    expect(companyStats).toEqual(originalCompanyStats)
  })
})
