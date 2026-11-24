import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// AĞ YOK: detay sayfası net.mjs'ten sahte döner; LLM fetch'i stub'lanır; beklemeler anında.
vi.mock('../scripts/core.mjs', async (orig) => ({ ...(await orig()), sleep: () => Promise.resolve() }))
vi.mock('../scripts/net.mjs', () => ({
  fetchHtml: vi.fn(),
  renderHtml: vi.fn(),
  pdfText: vi.fn(),
}))

import { fetchHtml } from '../scripts/net.mjs'
import { enrichAll, enforceReferralNexus } from '../scripts/enrich.mjs'
import { carryForward } from '../scripts/registry.mjs'
import { disableCache, disableLLM, resetLlmState } from '../scripts/llm.mjs'

const okRes = (obj) => ({ ok: true, status: 200, json: async () => obj })
const errRes = (status) => ({ ok: false, status, json: async () => ({}) })
const llmReply = (obj) => okRes({ choices: [{ message: { content: JSON.stringify(obj) } }] })

const SOURCE = { insurer: 'QNB Sağlık Hayat ve Emeklilik', insurerSlug: 'qnb-hayat' }
const page = (description, body) =>
  `<html><head><meta property="og:description" content="${description}"></head>` +
  `<body><main><p>${body}</p></main></body></html>`

// Başlık belirsiz → liste düzeyi (yalnız başlık) sınıflandırma 'marka' demiş.
const candidate = () => ({
  id: 'qnb-hayat-arkadasini-getir',
  insurer: SOURCE.insurer,
  insurerSlug: SOURCE.insurerSlug,
  category: 'marka',
  title: 'Arkadaşını Getir',
  sourceUrl: 'https://www.qnb.com.tr/kampanyalar/arkadasini-getir',
  sourceName: 'qnb.com.tr',
})
const DESC = 'Akıllı Hayat sigortası için arkadaşını getir, ikiniz de kazanın'
const BODY =
  'Akıllı Hayat sigortası yaptıran arkadaşını getiren müşterilerimize 500 TL hediye çeki. ' +
  'Kampanya 1 Haziran 2026 - 30 Haziran 2026 tarihleri arasında geçerlidir.'

const run = async () => {
  const stat = { enrichFailures: 0 }
  const failures = []
  const [record] = await enrichAll([candidate()], SOURCE, stat, failures)
  return { record, stat, failures }
}

beforeEach(() => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  global.fetch = vi.fn()
  fetchHtml.mockResolvedValue(page(DESC, BODY))
  disableCache()
  resetLlmState()
})
afterEach(() => {
  vi.restoreAllMocks()
  delete process.env.OPENROUTER_API_KEY
})

describe('enrichAll — kayıt-düzeyi LLM hatası (bulgu #20/#36)', () => {
  it('analyze çağrısı düşerse kayıt işaretlenir, hata raporlanır, sezgisel kategori çalışır', async () => {
    global.fetch.mockResolvedValue(errRes(503)) // 2× geçici hata → başarısız
    const { record, stat, failures } = await run()
    expect(record.__enrichFailed).toBe(true)
    expect(stat.enrichFailures).toBe(1)
    expect(failures[0].reason).toMatch(/LLM/)
    // Başlık-yalnız 'marka' tahmini detaydaki ürün sinyaliyle düzeltilir (LLM'siz yol gibi).
    expect(record.category).toBe('hayat')
    // Regex bulguları korunur
    expect(record.startDate).toBe('2026-06-01')
    expect(record.endDate).toBe('2026-06-30')
  })

  it('işaretli kayıt carryForward ile dünkü AI alanlarını geri alır', async () => {
    global.fetch.mockResolvedValue(errRes(500))
    const { record } = await run()
    const prev = {
      campaigns: [
        {
          ...candidate(),
          category: 'hayat',
          name: 'Akıllı Hayat Arkadaşını Getir',
          reward: '₺500 hediye çeki',
          action: 'Arkadaşını Akıllı Hayat sigortasına davet et',
          type: 'tavsiye',
        },
      ],
    }
    const { list, carried } = carryForward([record], prev, '2026-06-15')
    expect(carried).toBe(1)
    expect(list[0]).toMatchObject({
      name: 'Akıllı Hayat Arkadaşını Getir',
      reward: '₺500 hediye çeki',
      action: 'Arkadaşını Akıllı Hayat sigortasına davet et',
      type: 'tavsiye',
    })
  })
})

describe('enrichAll — başarılı analiz', () => {
  it('analyzeCampaign alanlarının HEPSİ kayda yazılır (eksik atama alanı sessizce düşürür)', async () => {
    fetchHtml.mockResolvedValue(page(DESC, 'Akıllı Hayat sigortası yaptıran arkadaşını getirene 500 TL hediye çeki.'))
    global.fetch.mockResolvedValueOnce(
      llmReply({
        name: 'Akıllı Hayat Arkadaşını Getir',
        product: 'Akıllı Hayat Sigortası',
        category: 'hayat',
        type: 'tavsiye',
        reward: 'Arkadaşını getirene ₺500 hediye çeki',
        action: 'Arkadaşını Akıllı Hayat sigortasına davet et',
        summary: 'Yeni poliçe yaptıran arkadaş için iki tarafa da fayda',
        metric: '₺500',
        startDate: '2026-06-01',
        endDate: '2026-06-30',
      }),
    )
    const { record, stat } = await run()
    expect(stat.enrichFailures).toBe(0)
    expect(record.__enrichFailed).toBeUndefined()
    expect(record).toMatchObject({
      name: 'Akıllı Hayat Arkadaşını Getir',
      product: 'Akıllı Hayat Sigortası',
      category: 'hayat',
      type: 'tavsiye',
      reward: 'Arkadaşını getirene ₺500 hediye çeki',
      action: 'Arkadaşını Akıllı Hayat sigortasına davet et',
      summary: 'Yeni poliçe yaptıran arkadaş için iki tarafa da fayda',
      metric: '₺500',
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
  })

  it('tavsiye (referral) ASLA "marka" kalmaz: ürün belirsizse RECALL varsayılanı "bes" (bulgu #23)', async () => {
    fetchHtml.mockResolvedValue(page('Arkadaşını getir, ikiniz de kazanın', 'Arkadaşını getir, ikiniz de 500 TL kazanın.'))
    global.fetch.mockResolvedValueOnce(
      llmReply({
        name: 'Arkadaşını Getir', product: null, category: 'marka', type: 'tavsiye',
        reward: 'İki tarafa ₺500 hediye', action: 'Arkadaşını davet et', summary: null,
        metric: '₺500', startDate: null, endDate: null,
      }),
    )
    const { record } = await run()
    expect(record.type).toBe('tavsiye')
    expect(record.category).toBe('bes')
  })

  it('uydurma tutar kart başlığına/özetine sızmaz; sayfa özeti ve regex metrik kalır (bulgu #3)', async () => {
    const desc = 'Akıllı Hayat sigortası yaptıran arkadaşını getirene 500 TL hediye çeki'
    fetchHtml.mockResolvedValue(page(desc, BODY))
    global.fetch.mockResolvedValueOnce(
      llmReply({
        name: '₺5.000 Arkadaşını Getir Hediyesi', product: 'Akıllı Hayat Sigortası', category: 'hayat',
        type: 'tavsiye', reward: 'Arkadaşını getirene ₺5.000', action: 'Arkadaşını davet et',
        summary: 'Her arkadaş için ₺5.000 hediye', metric: '₺5.000', startDate: null, endDate: null,
      }),
    )
    const { record } = await run()
    expect(JSON.stringify(record)).not.toContain('5.000')
    expect(record.name).toBeUndefined() // kart başlığı ham title'a düşer
    expect(record.summary).toBe(desc)
    expect(record.metric).toBe('500 TL') // uydurma '₺5.000' düştü → regex (pickMetric) bulgusu kalır
  })
})

describe('enrichAll — detaydan kategori GELMEZSE sezgisel detay sınıflandırması (2. inceleme #6)', () => {
  it('analiz başarılı ama category null → başlık-yalnız "marka" değil, detay sinyali "hayat"', async () => {
    global.fetch.mockResolvedValueOnce(
      llmReply({
        name: 'Akıllı Hayat Arkadaşını Getir', product: null, category: null, type: 'hediye',
        reward: '₺500 hediye çeki', action: 'Arkadaşını davet et', summary: null,
        metric: '₺500', startDate: null, endDate: null,
      }),
    )
    const { record } = await run()
    expect(record.__enrichFailed).toBeUndefined()
    expect(record.category).toBe('hayat')
  })

  it('metin analiz için çok kısa ({}) → sezgisel detay sınıflandırması yine çalışır', async () => {
    fetchHtml.mockResolvedValue(page(DESC, 'Kısa'))
    const { record } = await run()
    expect(global.fetch).not.toHaveBeenCalled()
    expect(record.category).toBe('hayat')
  })
})

describe('enforceReferralNexus — tavsiye ≠ marka, carryForward SONRASI da (2. inceleme #6)', () => {
  const referral = { title: 'Arkadaşını Getir', summary: 'Arkadaşını getir, ikiniz de kazanın', type: 'tavsiye', category: 'marka' }

  it('LLM düşen referral: sezgisel "marka" + taşınan "tavsiye" → son kural "bes"e çevirir', async () => {
    fetchHtml.mockResolvedValue(page('Arkadaşını getir, ikiniz de kazanın', 'Arkadaşını getir, ikiniz de 500 TL kazanın.'))
    global.fetch.mockResolvedValue(errRes(503))
    const { record } = await run()
    expect(record.category).toBe('marka') // ürün sinyali yok → sezgisel mevcut kategoriyi korur
    const prev = { campaigns: [{ ...candidate(), type: 'tavsiye', reward: '₺500 hediye' }] }
    const { list } = carryForward([record], prev, '2026-06-15')
    expect(list[0]).toMatchObject({ type: 'tavsiye', category: 'marka' }) // kural carryForward'da çalışmaz…
    expect(enforceReferralNexus(list[0]).category).toBe('bes') // …post-process'te çalışır
  })

  it('ön kategori bes/hayat ise o; güçlü hayat sinyali hayat; girdi DEĞİŞMEZ', () => {
    const input = Object.freeze({ ...referral })
    expect(enforceReferralNexus(input, 'hayat').category).toBe('hayat')
    expect(enforceReferralNexus({ ...referral, summary: 'Prim iadeli hayat sigortası için arkadaşını getir' }).category).toBe('hayat')
    expect(input.category).toBe('marka')
  })

  it('kapsam dışı: sadakat-kanalı perk ve tavsiye olmayan marka kaydı aynen döner', () => {
    const perk = { ...referral, __perk: true }
    expect(enforceReferralNexus(perk)).toBe(perk)
    const brand = { ...referral, type: 'hediye' }
    expect(enforceReferralNexus(brand)).toBe(brand)
  })
})

describe('enrichAll — LLM kapalı yol değişmedi', () => {
  it('LLM kapalıyken sezgisel kategori çalışır, kayıt işaretlenmez', async () => {
    disableLLM()
    const { record, stat } = await run()
    expect(global.fetch).not.toHaveBeenCalled()
    expect(record.__enrichFailed).toBeUndefined()
    expect(stat.enrichFailures).toBe(0)
    expect(record.category).toBe('hayat')
  })
})
