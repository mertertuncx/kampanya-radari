import { describe, expect, test } from 'vitest'
import { buildInsurerRows } from '../src/lib/insurer-summary.js'

const tracked = [
  { slug: 'a', name: 'Alfa Hayat' },
  { slug: 'b', name: 'Beta Emeklilik' },
  { slug: 'c', name: 'Cem Sigorta', campaignPage: false },
]

describe('buildInsurerRows', () => {
  test('counts live campaigns per tracked insurer and puts active ones first', () => {
    const rows = buildInsurerRows({
      campaigns: [{ insurerSlug: 'b' }, { insurerSlug: 'b' }, { insurerSlug: 'a' }],
      tracked,
    })
    expect(rows.map((r) => [r.slug, r.count])).toEqual([
      ['b', 2],
      ['a', 1],
      ['c', 0],
    ])
  })

  test('joins official fund size and social posts, null when missing', () => {
    const rows = buildInsurerRows({
      campaigns: [],
      tracked,
      companyRows: [{ slug: 'c', voluntaryFund: 5e9, voluntaryShare: 2.5, participants: 1000 }],
      postsBySlug: new Map([['a', 4]]),
    })
    expect(rows[0]).toMatchObject({ slug: 'c', voluntaryFund: 5e9, voluntaryShare: 2.5, hasPage: false })
    const alfa = rows.find((r) => r.slug === 'a')
    expect(alfa).toMatchObject({ posts: 4, voluntaryFund: null, participants: null })
  })

  test('ignores campaigns without slug and does not mutate input', () => {
    const campaigns = Object.freeze([Object.freeze({ insurerSlug: undefined })])
    const frozenTracked = Object.freeze([...tracked])
    const rows = buildInsurerRows({ campaigns, tracked: frozenTracked })
    expect(rows.every((r) => r.count === 0)).toBe(true)
    expect(rows.map((r) => r.slug)).toEqual(['a', 'b', 'c'])
  })
})
