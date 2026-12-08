import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sleep } from '../scripts/core.mjs'
import { fetchHtml, isTransient, withRetry } from '../scripts/net.mjs'

vi.mock('../scripts/core.mjs', () => ({ sleep: vi.fn().mockResolvedValue(undefined) }))

const URL = 'https://example.com/'

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fetchHtml retries', () => {
  it('recovers from two 503 responses', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response('ok'))
    vi.stubGlobal('fetch', fetch)

    await expect(fetchHtml(URL)).resolves.toBe('ok')
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(sleep.mock.calls).toEqual([[1500], [3000]])
  })

  it('fails immediately on a 404', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
    vi.stubGlobal('fetch', fetch)

    await expect(fetchHtml(URL)).rejects.toMatchObject({ message: 'HTTP 404', status: 404 })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('retries a fetchWithin timeout', async () => {
    const fetch = vi.fn()
      .mockImplementationOnce((_url, { signal }) => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }))
      .mockResolvedValueOnce(new Response('ok'))
    vi.stubGlobal('fetch', fetch)

    await expect(fetchHtml(URL, undefined, { timeoutMs: 10 })).resolves.toBe('ok')
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(1500)
  })

  it('uses Retry-After seconds on a 429, capped at 10 seconds', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '7' } }))
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '20' } }))
      .mockResolvedValueOnce(new Response('ok'))
    vi.stubGlobal('fetch', fetch)

    await expect(fetchHtml(URL)).resolves.toBe('ok')
    expect(sleep.mock.calls).toEqual([[7000], [10_000]])
  })
})

it('withRetry rethrows the last error after exhausting attempts', async () => {
  const first = Object.assign(new Error('HTTP 503'), { status: 503 })
  const last = Object.assign(new Error('HTTP 502'), { status: 502 })
  const fn = vi.fn().mockRejectedValueOnce(first).mockRejectedValueOnce(last)
  const sleepFn = vi.fn().mockResolvedValue(undefined)

  await expect(withRetry(fn, { attempts: 2, baseMs: 20_000, label: 'test', sleepFn })).rejects.toBe(last)
  expect(fn.mock.calls).toEqual([[0], [1]])
  expect(sleepFn.mock.calls).toEqual([[10_000]])
  expect(console.warn).toHaveBeenCalledWith('  ↻ test: HTTP 503 — 2. deneme')
})

describe('isTransient', () => {
  it.each([408, 425, 429, 500, 502, 503, 504])('retries HTTP %i', (status) => {
    expect(isTransient({ status })).toBe(true)
  })

  it.each(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT'])(
    'retries %s on the error or its cause',
    (code) => {
      expect(isTransient({ code })).toBe(true)
      expect(isTransient({ code: 'OTHER', cause: { code } })).toBe(true)
    },
  )

  it.each([
    ['fetchWithin timeout', { code: 'ETIMEOUT' }, true],
    ['fetch TypeError', new TypeError('fetch failed'), true],
    ['HTTP 403', { status: 403 }, false],
    ['HTTP 404', { status: 404 }, false],
    ['HTTP 501', { status: 501 }, false],
    ['size cap', new Error('yanıt boyut sınırı aşıldı'), false],
    ['parse error', new SyntaxError('invalid JSON'), false],
    ['another TypeError', new TypeError('invalid URL'), false],
    ['plain fetch error', new Error('fetch failed'), false],
    ['missing error', null, false],
  ])('classifies %s', (_label, error, expected) => {
    expect(isTransient(error)).toBe(expected)
  })
})
