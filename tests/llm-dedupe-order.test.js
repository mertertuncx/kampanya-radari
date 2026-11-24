import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../scripts/core.mjs', async (orig) => ({ ...(await orig()), sleep: () => Promise.resolve() }))

import { sameCampaignBatch, disableCache, resetLlmState } from '../scripts/llm.mjs'

const rec = (title) => ({
  insurerSlug: 'x',
  category: 'bes',
  title,
  sourceUrl: `https://e.com/${title}`,
  startDate: '2026-06-01',
  endDate: '2026-06-30',
})

describe('sameCampaignBatch — küme sırası önbellek yanıtını bozmaz', () => {
  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = 'k'
    disableCache()
    resetLlmState()
    global.fetch = vi.fn()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env.OPENROUTER_API_KEY
  })

  it('yeniden sıralanmış aynı küme önbellekten AYNI kayıtları birleştirir', async () => {
    const [a, b, c] = [rec('Alfa'), rec('Beta'), rec('Gama')]
    // LLM, dedupeKey sırasındaki (alfa, beta, gama) 0 ve 1'i aynı sayar
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"groups":[[0,1],[2]]}' } }] }),
    })
    const first = await sameCampaignBatch([[a, b, c]])
    const second = await sameCampaignBatch([[c, a, b]])
    expect(global.fetch).toHaveBeenCalledTimes(1) // ikinci çağrı önbellekten
    const titles = (groups) => groups.map((g) => g.map((r) => r.title).sort())
    expect(titles(first)).toEqual([['Alfa', 'Beta']])
    expect(titles(second)).toEqual([['Alfa', 'Beta']])
  })
})

describe('sameCampaignBatch — önbellek anahtarı yargılanan İÇERİĞE bağlı (bulgu #21)', () => {
  const reply = (groups) => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: JSON.stringify({ groups }) } }] }),
  })
  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = 'k'
    disableCache()
    resetLlmState()
    global.fetch = vi.fn()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env.OPENROUTER_API_KEY
  })

  it('aynı başlık anahtarları + DEĞİŞMİŞ içerik → eski "aynı" kararı kullanılmaz, yeniden sorulur', async () => {
    // Ay adı normalizeTitleKey'de atıldığından Haziran/Temmuz başlıkları AYNI anahtara düşer.
    const june = [
      { ...rec('Haziran BES Kampanyası'), insurerSlug: 'turkiye-hayat', reward: 'Bir ay prim bizden' },
      { ...rec('Haziran BES Kampanyası'), sourceUrl: 'https://vakifbank.com.tr/a', sourceName: 'vakifbank.com.tr', reward: 'Bir taksit bizden' },
    ]
    global.fetch.mockResolvedValueOnce(reply([[0, 1]])).mockResolvedValueOnce(reply([[0], [1]]))
    const first = await sameCampaignBatch([june])
    expect(first).toHaveLength(1)
    const july = [
      { ...june[0], title: 'Temmuz BES Kampanyası', reward: 'Bir ay prim bizden', startDate: '2026-07-01', endDate: '2026-07-31' },
      { ...june[1], title: 'Temmuz BES Kampanyası', reward: '%20 prim indirimi + ₺1.000 hediye', startDate: '2026-06-20', endDate: '2026-09-30' },
    ]
    const second = await sameCampaignBatch([july])
    expect(global.fetch).toHaveBeenCalledTimes(2) // önbellek isabeti DEĞİL
    expect(second).toEqual([]) // yeni karar: ayrı → birleştirme yok
  })

  it('içerik birebir aynıysa önbellek kararı yeniden kullanılır (deterministik)', async () => {
    const pair = [{ ...rec('Delta'), reward: '₺500 hediye' }, { ...rec('Epsilon'), reward: '₺500 hediye' }]
    global.fetch.mockResolvedValueOnce(reply([[0, 1]]))
    await sameCampaignBatch([pair])
    const again = await sameCampaignBatch([[{ ...pair[1] }, { ...pair[0] }]])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(again).toHaveLength(1)
  })
})

describe('sameCampaignBatch — önbellek anahtarı AI serbest metnine bağlı DEĞİL (2. inceleme #5)', () => {
  const reply = (groups) => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: JSON.stringify({ groups }) } }] }),
  })
  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = 'k'
    disableCache()
    resetLlmState()
    global.fetch = vi.fn()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env.OPENROUTER_API_KEY
  })
  const day1 = [
    { ...rec('Zeta'), type: 'hediye', name: 'Zeta BES Hediyesi', reward: 'İlk katkıya ₺1.000 hediye', summary: 'Yeni BES açana' },
    { ...rec('Eta'), type: 'hediye', name: 'Eta Kampanyası', reward: '₺1.000 hediye', summary: 'Dijital kanallarda geçerli' },
  ]

  it('yalnız AI ifadesi değişirse (başlık/URL/tarih/tür/tutar aynı) karar önbellekten gelir', async () => {
    global.fetch.mockResolvedValueOnce(reply([[0, 1]]))
    await sameCampaignBatch([day1])
    const day2 = [
      { ...day1[0], name: 'Zeta Hoş Geldin Hediyesi', reward: 'Yeni BES’e ₺1.000 hediye', summary: 'Yeni sözleşmelerde' },
      { ...day1[1], name: 'Eta BES Hediyesi', reward: 'İlk prime ₺1.000 hediye', summary: undefined },
    ]
    const again = await sameCampaignBatch([day2])
    expect(global.fetch).toHaveBeenCalledTimes(1) // isabet: yeniden yargılanmadı
    expect(again.map((g) => g.map((r) => r.title).sort())).toEqual([['Eta', 'Zeta']])
  })

  it('ödüldeki TUTAR değişirse yeniden sorulur (içerik değişti)', async () => {
    global.fetch.mockResolvedValueOnce(reply([[0, 1]])).mockResolvedValueOnce(reply([[0], [1]]))
    await sameCampaignBatch([day1])
    const changed = [day1[0], { ...day1[1], reward: '₺2.000 hediye' }]
    expect(await sameCampaignBatch([changed])).toEqual([])
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })
})
