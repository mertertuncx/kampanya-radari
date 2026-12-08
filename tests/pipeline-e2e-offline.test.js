import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { writeJsonAtomic } from '../scripts/core.mjs'
import { payloadIssues } from '../scripts/payload-contract.mjs'
import { sourceUrlKey } from '../scripts/url-key.mjs'
import { shiftTrDate, trDateString } from '../src/lib/tr-date.js'

vi.mock('../scripts/core.mjs', async (orig) => ({ ...(await orig()), sleep: () => Promise.resolve() }))

let dir, main
beforeAll(async () => {
  vi.stubEnv('FETCH_FORCE', '1')
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Network calls are disabled') }))
  const llm = await import('../scripts/llm.mjs')
  llm.disableLLM()
  ;({ main } = await import('../scripts/fetch-campaigns.mjs'))
  dir = await mkdtemp(join(tmpdir(), 'kampanya-pipeline-offline-'))
})

afterAll(async () => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  if (dir) await rm(dir, { recursive: true, force: true })
})

const firstUrl = 'https://example.com/bonus'
const duplicateUrl = 'https://example.com/bonus/?utm_source=newsletter'

function messyRecords(endDate) {
  const record = {
    insurer: 'AgeSA Hayat ve Emeklilik',
    insurerSlug: 'agesa',
    sourceName: 'example.com',
    category: 'bes',
    reward: '₺1.000 ek katkı',
  }
  return [
    { ...record, id: 'bonus-a', title: 'DijiBES Bonus Kampanyası', sourceUrl: firstUrl },
    { ...record, id: 'bonus-b', title: 'DijiBES Bonus Kampanyası', sourceUrl: duplicateUrl },
    { ...record, id: 'dirty', title: '  B\u200bES &amp;   Hediye  ', sourceUrl: 'https://example.com/gift' },
    {
      ...record,
      id: 'inverted',
      title: 'BES Çekiliş Kampanyası',
      sourceUrl: 'https://example.com/draw',
      startDate: shiftTrDate(endDate, 1),
      endDate,
    },
    { ...record, id: 'invalid', title: 'BES Geçersiz Kaynak', sourceUrl: 'javascript:alert(1)' },
  ]
}

it('normalizes tracking and slash variants to the same URL key', () => {
  expect(sourceUrlKey(duplicateUrl)).toBe(sourceUrlKey(firstUrl))
})

it('writes a contract-valid payload and source health ledger offline', async () => {
  const out = join(dir, 'campaigns.generated.json')
  const firstSeenPath = join(dir, 'first-seen.json')
  const healthPath = join(dir, 'source-health.json')
  const endDate = shiftTrDate(trDateString(), 30)
  const collected = messyRecords(endDate)
  const scan = vi.fn(async (sources) => ({
    collected,
    sourceStats: sources.map((source, index) => ({
      insurer: source.label ?? source.insurer,
      url: source.url,
      listOk: true,
      candidates: index === 0 ? collected.length : 0,
      kept: index === 0 ? collected.length : 0,
      enrichFailures: 0,
    })),
    enrichFailures: [],
    scanned: sources.length,
  }))
  const write = vi.fn(writeJsonAtomic)

  await main({ out, firstSeenPath, healthPath, scan, write })

  const payload = JSON.parse(await readFile(out, 'utf8'))
  expect(payloadIssues(payload)).toEqual({ fatal: [], records: [] })
  expect(payload.count).toBe(3)
  // The injected scan bypasses toFullRecords, so this merge uses the title key.
  expect(payload.campaigns.filter(({ title }) => title === 'DijiBES Bonus Kampanyası')).toHaveLength(1)
  expect(payload.campaigns.find(({ id }) => id === 'dirty')?.title).toBe('BES & Hediye')
  const inverted = payload.campaigns.find(({ id }) => id === 'inverted')
  expect(inverted?.endDate).toBe(endDate)
  expect(inverted).not.toHaveProperty('startDate')
  expect(payload.campaigns.some(({ id }) => id === 'invalid')).toBe(false)
  expect(global.fetch).not.toHaveBeenCalled()
  expect(write.mock.calls.map(([path]) => path)).toEqual([healthPath, firstSeenPath, out])

  const ledger = JSON.parse(await readFile(healthPath, 'utf8'))
  const sources = scan.mock.calls[0][0]
  const first = sources[0]
  expect(ledger.sources[first.label ?? first.insurer]).toMatchObject({
    url: first.url,
    lastOkAt: ledger.updatedAt,
    consecutiveFailures: 0,
    lastCandidates: collected.length,
  })
})
