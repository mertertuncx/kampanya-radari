import { describe, expect, it, vi } from 'vitest'
import {
  headlineFigure,
  importance,
  isFresh,
  daysLeft,
  fmtTRY,
  countsByCat,
  topByAmount,
  insurerRanking,
  escapeHtml,
  safeHref,
} from '../lab/shared.js'

vi.mock('gsap', () => ({
  gsap: { registerPlugin: () => {}, to: () => {}, fromTo: () => {}, set: () => {} },
}))
vi.mock('gsap/Flip', () => ({ Flip: {} }))

const today = '2026-12-06'

describe('headlineFigure', () => {
  it.each([
    ['a numeric amount', { amount: 100_000 }, { kind: 'tl', text: '₺100.000' }],
    ['a percentage', { reward: 'Bambu Çiçek’te %15 indirim' }, { kind: 'pct', text: '%15' }],
    [
      'the highest mileage tier',
      { amount: null, reward: "Aylık ₺2.500+ katkı paylı BES'e 5.000 Mil veya 250.000 TL+ birikime 50.000'e varan Mil" },
      { kind: 'mil', text: '50.000 mile varan' },
    ],
    ['a single mileage reward', { reward: '5.000 mil hediye' }, { kind: 'mil', text: '5.000 mil' }],
    ['an installment count', { reward: 'faizsiz 3 taksit' }, { kind: 'taksit', text: '3 taksit' }],
    ['plain text', { reward: 'Özel hediye' }, null],
  ])('handles %s', (_label, campaign, expected) => {
    const figure = headlineFigure(campaign)

    expect(figure).toEqual(expected)
  })
})

it('formats a numeric amount in Turkish lira', () => {
  const amount = 100_000

  const formatted = fmtTRY(amount)

  expect(formatted).toBe('₺100.000')
})

describe('isFresh', () => {
  it.each([
    ['a recent start', { startDate: '2026-11-30' }, true],
    ['an old start', { startDate: '2026-11-01' }, false],
    ['a future start', { startDate: '2026-12-10' }, false],
    ['a missing start', {}, false],
  ])('handles %s', (_label, campaign, expected) => {
    const fresh = isFresh(campaign, today)

    expect(fresh).toBe(expected)
  })
})

describe('daysLeft', () => {
  it.each([
    ['an end date', '2026-12-31', 25],
    ['a missing end date', null, null],
  ])('handles %s', (_label, endDate, expected) => {
    const remaining = daysLeft(endDate, today)

    expect(remaining).toBe(expected)
  })
})

it('scores a fresh, urgent cash reward above a dateless text-only campaign', () => {
  const freshCampaign = { amount: 100_000, startDate: '2026-11-30', endDate: '2026-12-10' }
  const datelessCampaign = { reward: 'Özel hediye' }

  const freshScore = importance(freshCampaign, today)
  const datelessScore = importance(datelessCampaign, today)

  expect(freshScore).toBeGreaterThan(datelessScore)
})

it('counts campaigns by category and in total', () => {
  const campaigns = [{ category: 'bes' }, { category: 'hayat' }, { category: 'bes' }, { category: 'marka' }]

  const counts = countsByCat(campaigns)

  expect(counts).toEqual({ all: 4, bes: 2, hayat: 1, marka: 1 })
})

it('selects the highest numeric amount and ignores null amounts', () => {
  const withoutAmount = { amount: null }
  const highest = { amount: 100_000 }
  const campaigns = [withoutAmount, { amount: 500 }, highest]

  const topCampaign = topByAmount(campaigns)
  const topWithoutAmounts = topByAmount([withoutAmount])

  expect(topCampaign).toBe(highest)
  expect(topWithoutAmounts).toBeNull()
})

it('ranks insurers by descending count and breaks ties by Turkish short-name order', () => {
  const inci = { slug: 'inci', short: 'İnci', insurer: 'İnci Emeklilik', logo: 'inci.svg' }
  const isik = { slug: 'isik', short: 'Işık', insurer: 'Işık Emeklilik', logo: 'isik.svg' }
  const zirve = { slug: 'zirve', short: 'Zirve', insurer: 'Zirve Emeklilik', logo: 'zirve.svg' }
  const campaigns = [inci, zirve, isik, { ...zirve }]

  const ranking = insurerRanking(campaigns)

  expect(ranking).toEqual([{ ...zirve, n: 2 }, { ...isik, n: 1 }, { ...inci, n: 1 }])
})

it('escapes ampersands, angle brackets, and both kinds of quotes', () => {
  const input = `&<>"'`

  const escaped = escapeHtml(input)

  expect(escaped).toBe('&amp;&lt;&gt;&quot;&#39;')
})

describe('safeHref', () => {
  it.each([
    ['an HTTPS URL', 'https://example.com/campaign', 'https://example.com/campaign'],
    ['a JavaScript URL', 'javascript:void(0)', null],
    ['garbage', 'not a URL', null],
  ])('handles %s', (_label, input, expected) => {
    const href = safeHref(input)

    expect(href).toBe(expected)
  })
})
