import { describe, expect, it } from 'vitest'
import { staleSources, updateSourceHealth } from '../scripts/source-health.mjs'

const firstAt = '2026-12-07T08:00:00.000Z'
const nextAt = '2026-12-08T08:00:00.000Z'
const lastAt = '2026-12-09T08:00:00.000Z'

const stat = (overrides = {}) => ({
  insurer: 'AgeSA ← Akbank',
  url: 'https://example.com/campaigns',
  listOk: true,
  candidates: 5,
  kept: 2,
  ...overrides,
})

const failure = (overrides = {}) => stat({ error: 'parse error', candidates: 0, kept: 0, ...overrides })
const label = stat().insurer

describe('updateSourceHealth', () => {
  it('records a first run from null', () => {
    expect(updateSourceHealth(null, [stat()], firstAt)).toEqual({
      updatedAt: firstAt,
      sources: {
        [label]: {
          url: stat().url,
          lastRunAt: firstAt,
          lastOkAt: firstAt,
          consecutiveFailures: 0,
          lastError: null,
          lastCandidates: 5,
          lastKept: 2,
        },
      },
    })
  })

  it('increments successive failures and preserves the last success', () => {
    const first = updateSourceHealth(null, [stat()], firstAt)
    const second = updateSourceHealth(first, [failure()], nextAt)
    const third = updateSourceHealth(second, [failure({ listOk: false, error: 'HTTP 403' })], lastAt)

    expect(second.sources[label]).toMatchObject({ consecutiveFailures: 1, lastError: 'parse error' })
    expect(third.sources[label]).toMatchObject({
      lastRunAt: lastAt,
      lastOkAt: firstAt,
      consecutiveFailures: 2,
      lastError: 'HTTP 403',
      lastCandidates: 0,
      lastKept: 0,
    })
  })

  it('records null for the last success when the source has never passed', () => {
    const ledger = updateSourceHealth(null, [stat({ listOk: false })], firstAt)
    expect(ledger.sources[label]).toMatchObject({ lastOkAt: null, consecutiveFailures: 1, lastError: null })
  })

  it('resets the failure streak on success, even with no campaigns', () => {
    const first = updateSourceHealth(null, [failure()], firstAt)
    const second = updateSourceHealth(first, [stat({ candidates: 0, kept: 0 })], nextAt)
    expect(second.sources[label]).toMatchObject({ lastOkAt: nextAt, consecutiveFailures: 0, lastError: null })
  })

  it('keeps entries missing from the run and leaves frozen inputs untouched', () => {
    const other = stat({ insurer: 'Other insurer' })
    const first = updateSourceHealth(null, [stat(), other], firstAt)
    Object.values(first.sources).forEach(Object.freeze)
    Object.freeze(first.sources)
    Object.freeze(first)
    const stats = Object.freeze([Object.freeze(failure())])

    const result = updateSourceHealth(first, stats, nextAt)

    expect(result.sources).not.toBe(first.sources)
    expect(result.sources[other.insurer]).toBe(first.sources[other.insurer])
    expect(result.sources[label]).not.toBe(first.sources[label])
    expect(first.sources[label].consecutiveFailures).toBe(0)
  })

  it.each([
    undefined,
    { sources: [] },
    { updatedAt: firstAt, sources: { broken: { consecutiveFailures: '1' } } },
  ])('starts empty when prior data is invalid or missing (%j)', (previous) => {
    expect(updateSourceHealth(previous, [failure()], firstAt))
      .toEqual(updateSourceHealth(null, [failure()], firstAt))
  })
})

it('staleSources includes the threshold and sorts longest failure streaks first', () => {
  const withSuccess = failure({ insurer: 'With prior success' })
  const neverSucceeded = failure({ insurer: 'Never succeeded', listOk: false, error: 'HTTP 503' })
  let ledger = updateSourceHealth(null, [stat({ insurer: withSuccess.insurer }), neverSucceeded], firstAt)
  for (const updatedAt of [nextAt, lastAt]) {
    ledger = updateSourceHealth(ledger, [withSuccess, neverSucceeded], updatedAt)
  }
  ledger = updateSourceHealth(
    ledger, [withSuccess, neverSucceeded, failure({ insurer: 'New failure' })], '2026-12-10T08:00:00.000Z',
  )

  expect(staleSources(ledger)).toEqual([
    { name: 'Never succeeded', consecutiveFailures: 4, lastOkAt: null, lastError: 'HTTP 503' },
    { name: 'With prior success', consecutiveFailures: 3, lastOkAt: firstAt, lastError: 'parse error' },
  ])
  expect(staleSources(ledger, 4).map(({ name }) => name)).toEqual(['Never succeeded'])
})
