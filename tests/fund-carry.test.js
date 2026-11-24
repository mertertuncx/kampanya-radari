import { describe, it, expect } from 'vitest'
import {
  carriedSummary,
  isCarried,
  isCompanyBestCarried,
} from '../src/components/report/fund-carry.js'

const fund = (over) => ({ code: 'X', slug: 'agesa', r1y: 10, fundSize: 1, ...over })
const carried = (over) =>
  fund({
    carried: ['investors', 'returns'],
    carriedFrom: { investors: '2026-07-06', returns: '2026-07-06' },
    carriedAsOf: '2026-07-06',
    ...over,
  })

describe('fund-carry — önceki günden taşınan TEFAS alanları', () => {
  it('flags a fund whose returns were carried from a previous day', () => {
    expect(isCarried(carried(), 'returns')).toBe(true)
    expect(isCarried(fund(), 'returns')).toBe(false)
    expect(isCarried(fund({ carried: ['investors'] }), 'returns')).toBe(false)
  })

  it('summarises how many funds carry returns and the oldest source day', () => {
    const funds = [
      fund({ code: 'A' }),
      carried({ code: 'B' }),
      carried({ code: 'C', carriedFrom: { returns: '2026-07-03' }, carriedAsOf: '2026-07-03' }),
    ]
    expect(carriedSummary(funds, 'returns')).toEqual({ count: 2, asOf: '2026-07-03' })
  })

  it('returns null when nothing was carried', () => {
    expect(carriedSummary([fund(), fund({ code: 'B' })], 'returns')).toBeNull()
    expect(carriedSummary([], 'returns')).toBeNull()
  })

  it('falls back to carriedAsOf for legacy rows without per-group days', () => {
    const legacy = fund({ carried: ['returns'], carriedAsOf: '2026-07-01' })
    expect(carriedSummary([legacy], 'returns')).toEqual({ count: 1, asOf: '2026-07-01' })
  })

  it("marks a company's best 1Y return only when that exact best fund was carried", () => {
    const funds = [
      fund({ code: 'A', slug: 'agesa', r1y: 50 }),
      carried({ code: 'B', slug: 'agesa', r1y: 82.14 }),
      carried({ code: 'C', slug: 'allianz', r1y: 20 }),
      fund({ code: 'D', slug: 'allianz', r1y: 60 }),
    ]
    expect(isCompanyBestCarried(funds, 'agesa', 82.14)).toBe(true)
    expect(isCompanyBestCarried(funds, 'allianz', 60)).toBe(false)
    expect(isCompanyBestCarried(funds, 'agesa', null)).toBe(false)
  })
})
