import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TYPES } from '../scripts/llm-validate.mjs'
import { campaignIssues, payloadIssues } from '../scripts/payload-contract.mjs'

const campaign = Object.freeze({
  id: 'bes-kampanyasi',
  insurer: 'Test Emeklilik',
  insurerSlug: 'test-emeklilik',
  title: 'BES Kampanyası',
  sourceUrl: 'https://example.com/kampanya',
  sourceName: 'example.com',
  category: 'bes',
})

const payload = (overrides = {}) => ({
  campaigns: [campaign],
  count: 1,
  generatedAt: '2026-12-09T12:00:00.000Z',
  ...overrides,
})

describe('campaignIssues', () => {
  it('accepts the required fields alone and explicit undefined optional fields', () => {
    expect(campaignIssues(campaign)).toEqual([])
    expect(campaignIssues({ ...campaign, type: undefined, reward: undefined, startDate: undefined })).toEqual([])
  })

  it.each(['id', 'insurer', 'insurerSlug', 'title', 'sourceUrl', 'sourceName'])(
    'requires %s to be a non-empty string',
    (field) => {
      for (const value of [undefined, null, 42, '', '   ']) {
        expect(campaignIssues({ ...campaign, [field]: value })).toContain(`${field} must be a non-empty string`)
      }
    },
  )

  it.each(['bes', 'hayat', 'marka'])('accepts the %s category', (category) => {
    expect(campaignIssues({ ...campaign, category })).toEqual([])
  })

  it.each([undefined, null, 'diger'])('rejects the %s category', (category) => {
    expect(campaignIssues({ ...campaign, category })).toEqual(['category must be bes, hayat, or marka'])
  })

  it.each([...TYPES])('accepts the %s type', (type) => {
    expect(campaignIssues({ ...campaign, type })).toEqual([])
  })

  it.each(['bonus', '', null, 42])('rejects the %s type', (type) => {
    expect(campaignIssues({ ...campaign, type })).toEqual(['type must be a supported campaign type'])
  })

  it.each(['startDate', 'endDate', 'firstSeen'])('requires a real YYYY-MM-DD date for %s', (field) => {
    expect(campaignIssues({ ...campaign, [field]: '2024-02-29' })).toEqual([])
    const invalidDates = [
      null, '2026-2-01', '2026-02-30', '2026-02-29', '1900-02-29',
      '2026-04-31', '2026-01-00', '2026-00-01', '2026-13-01',
    ]
    for (const value of invalidDates) {
      expect(campaignIssues({ ...campaign, [field]: value })).toEqual([`${field} must be a valid YYYY-MM-DD date`])
    }
  })

  it('accepts an equal or increasing date range and rejects an inverted range', () => {
    const dated = { ...campaign, startDate: '2026-12-09' }
    expect(campaignIssues({ ...dated, endDate: '2026-12-09' })).toEqual([])
    expect(campaignIssues({ ...dated, endDate: '2026-12-10' })).toEqual([])
    expect(campaignIssues({ ...dated, endDate: '2026-12-08' })).toEqual(['startDate must be on or before endDate'])
  })

  it.each(['http://example.com/', 'https://example.com/'])('accepts sourceUrl %s', (sourceUrl) => {
    expect(campaignIssues({ ...campaign, sourceUrl })).toEqual([])
  })

  it.each(['/relative', 'https://', 'ftp://example.com/', 'javascript:alert(1)'])(
    'rejects sourceUrl %s',
    (sourceUrl) => {
      expect(campaignIssues({ ...campaign, sourceUrl })).toEqual(['sourceUrl must be a valid HTTP or HTTPS URL'])
    },
  )

  it.each(['name', 'product', 'reward', 'action', 'summary', 'metric'])(
    'requires a non-empty string when %s is supplied',
    (field) => {
      expect(campaignIssues({ ...campaign, [field]: 'Kampanya bilgisi' })).toEqual([])
      for (const value of [null, false, [], '', '   ']) {
        expect(campaignIssues({ ...campaign, [field]: value })).toEqual([`${field} must be a non-empty string`])
      }
    },
  )

  it('requires highlights to be an array of non-empty strings when supplied', () => {
    expect(campaignIssues({ ...campaign, highlights: Object.freeze(['Ek katkı']) })).toEqual([])
    expect(campaignIssues({ ...campaign, highlights: [] })).toEqual([])
    for (const highlights of [null, 'Ek katkı', [42], [''], ['   '], Array(1)]) {
      expect(campaignIssues({ ...campaign, highlights })).toEqual(['highlights must be an array of non-empty strings'])
    }
  })

  it('rejects control and zero-width characters in string fields and highlights', () => {
    for (const character of ['\u0000', '\t', '\n', '\u001f', '\u007f', '\u200b', '\u200c', '\u200d', '\ufeff']) {
      expect(campaignIssues({ ...campaign, title: `BES${character} Kampanyası`, extra: `Ek${character} katkı` })).toEqual([
        'title contains control or zero-width characters',
        'extra contains control or zero-width characters',
      ])
      expect(campaignIssues({ ...campaign, highlights: ['Katkı', `Ek${character} katkı`] })).toEqual([
        'highlights[1] contains control or zero-width characters',
      ])
    }
  })

  it('reports a malformed record as an issue', () => {
    expect(campaignIssues(null)).toEqual(['campaign must be an object'])
  })
})

describe('payloadIssues', () => {
  it('accepts valid lists, count, and timestamp, checking duplicates within each list', () => {
    const input = payload({
      campaigns: Object.freeze([campaign]),
      archived: Object.freeze([campaign]),
      pendingArchive: Object.freeze([campaign, campaign]),
      generatedAt: '2026-12-09T15:00:00+03:00',
    })
    expect(payloadIssues(Object.freeze(input))).toEqual({ fatal: [], records: [] })
    expect(payloadIssues(payload())).toEqual({ fatal: [], records: [] })
  })

  it('requires a campaigns array', () => {
    expect(payloadIssues(payload({ campaigns: {} })).fatal).toEqual(['campaigns must be an array'])
  })

  it.each([0, '1', undefined])('rejects a mismatched count of %s', (count) => {
    expect(payloadIssues(payload({ count })).fatal).toEqual(['count must match campaigns.length'])
  })

  it.each([
    undefined, '2026-12-09', 'December 9, 2026', '2026-12-09T12:00:00',
    '2026-02-30T12:00:00Z', '2026-12-09T12:60:00Z', '2026-12-09T12:00:00+25:00',
  ])('rejects the invalid ISO timestamp %s', (generatedAt) => {
    expect(payloadIssues(payload({ generatedAt })).fatal).toEqual(['generatedAt must be a valid ISO timestamp'])
  })

  it('reports duplicate ids in campaigns and archived', () => {
    const duplicates = [campaign, { ...campaign }]
    const input = payload({ campaigns: duplicates, count: 2, archived: duplicates })
    expect(payloadIssues(input).fatal).toEqual([
      `campaigns contains duplicate id: ${campaign.id}`,
      `archived contains duplicate id: ${campaign.id}`,
    ])
  })

  it('reports record issues in campaigns, archived, and pendingArchive', () => {
    const badRecord = { ...campaign, id: 'missing-title', title: '' }
    const input = payload({ campaigns: [badRecord], archived: [badRecord], pendingArchive: [badRecord] })
    expect(payloadIssues(input)).toEqual({
      fatal: [],
      records: ['campaigns', 'archived', 'pendingArchive'].map((list) => ({
        list, id: badRecord.id, issues: ['title must be a non-empty string'],
      })),
    })
  })

  it('accepts the committed payload with only the character issues deferred to cycle 5', () => {
    const file = new URL('../src/data/campaigns.generated.json', import.meta.url)
    const { fatal, records } = payloadIssues(JSON.parse(readFileSync(file, 'utf8')))
    expect(fatal).toEqual([])
    const otherIssues = records.flatMap((record) => record.issues.filter(
      (issue) => !issue.endsWith(' contains control or zero-width characters'),
    ))
    expect(otherIssues).toEqual([])
  })
})
