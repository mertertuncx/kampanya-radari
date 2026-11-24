import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Yeniden-deneme beklemeleri anında — testler gerçek 700-1500ms uyumaz.
vi.mock('../scripts/core.mjs', async (orig) => ({ ...(await orig()), sleep: () => Promise.resolve() }))

import {
  analyzeCampaign,
  summarizeOverview,
  analyzeSocialPost,
  disableLLM,
  disableCache,
  resetLlmState,
  ungroundedCount,
} from '../scripts/llm.mjs'

// AĞ YOK: fetch her testte stub'lanır; anahtar sahte (repo .env'i okunmaz).
const okRes = (obj) => ({ ok: true, status: 200, json: async () => obj })
const errRes = (status) => ({ ok: false, status, json: async () => ({}) })
const llmReply = (obj) => okRes({ choices: [{ message: { content: JSON.stringify(obj) } }] })

const DETAIL =
  'Yeni bireysel emeklilik sözleşmesi açan müşterilerimize ilk katkı payı ödemesinde 2.500,00 TL hediye. ' +
  'Kampanya 1 Haziran 2026 - 30 Haziran 2026 tarihleri arasında geçerlidir.'
const INPUT = { insurer: 'Örnek Emeklilik', title: 'Hoş Geldin Hediyesi', category: 'bes', text: DETAIL }

beforeEach(() => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  global.fetch = vi.fn()
  disableCache()
  resetLlmState()
})
afterEach(() => {
  vi.restoreAllMocks()
  delete process.env.OPENROUTER_API_KEY
})

describe('analyzeCampaign — kod-düzeyi "uydurma yok" (bulgu #3/#34)', () => {
  it('uydurma tutar HİÇBİR metin alanında yayınlanmaz (name/summary/reward/metric/product)', async () => {
    global.fetch.mockResolvedValueOnce(
      llmReply({
        name: '₺5.000 Hoş Geldin Hediyesi',
        product: 'Bireysel Emeklilik (BES)',
        category: 'bes',
        type: 'hosgeldin',
        reward: 'Yeni BES’e ₺5.000 hediye',
        action: 'Yeni BES sözleşmesi aç',
        summary: 'Yeni BES açanlara ₺5.000 hediye verilir',
        metric: '₺5.000',
        startDate: '2026-06-01',
        endDate: '2026-06-30',
      }),
    )
    const before = ungroundedCount()
    const ai = await analyzeCampaign(INPUT)
    expect(ai.name).toBeUndefined()
    expect(ai.reward).toBeUndefined()
    expect(ai.summary).toBeUndefined()
    expect(ai.metric).toBeUndefined()
    expect(JSON.stringify(ai)).not.toContain('5.000')
    // sayı taşımayan alanlar korunur
    expect(ai.product).toBe('Bireysel Emeklilik (BES)')
    expect(ai.action).toBe('Yeni BES sözleşmesi aç')
    expect(ai.category).toBe('bes')
    expect(ai.type).toBe('hosgeldin')
    expect(ungroundedCount() - before).toBe(4)
  })

  it('kaynakta geçen (kuruşlu yazılmış) tutar korunur', async () => {
    global.fetch.mockResolvedValueOnce(
      llmReply({
        name: 'İlk Katkıya ₺2.500 Hediye',
        product: null,
        category: 'bes',
        type: 'hosgeldin',
        reward: 'İlk katkı payına ₺2.500 hediye',
        action: null,
        summary: 'Haziran 2026 boyunca yeni sözleşme açanlara geçerli',
        metric: '₺2.500',
        startDate: '2026-06-01',
        endDate: '2026-06-30',
      }),
    )
    const ai = await analyzeCampaign(INPUT)
    expect(ai.name).toBe('İlk Katkıya ₺2.500 Hediye')
    expect(ai.reward).toBe('İlk katkı payına ₺2.500 hediye')
    expect(ai.metric).toBe('₺2.500')
    expect(ai.summary).toBe('Haziran 2026 boyunca yeni sözleşme açanlara geçerli')
  })
})

describe('analyzeCampaign — başarısızlık "veri yok"tan ayırt edilir (bulgu #20/#36)', () => {
  it('LLM çağrısı başarısızsa (2× 500) null döner', async () => {
    global.fetch.mockResolvedValue(errRes(500))
    expect(await analyzeCampaign(INPUT)).toBeNull()
  })
  it('kesik/ayrıştırılamayan yanıt (2×) null döner', async () => {
    global.fetch.mockResolvedValue(okRes({ choices: [{ message: { content: '{"name":"Hoş' } }] }))
    expect(await analyzeCampaign(INPUT)).toBeNull()
  })
  it('anahtar bu çağrıda ölürse (402) null döner', async () => {
    global.fetch.mockResolvedValue(errRes(402))
    expect(await analyzeCampaign(INPUT)).toBeNull()
  })
  it('analiz edilecek bir şey yoksa / LLM kapalıysa {} (başarısızlık DEĞİL)', async () => {
    expect(await analyzeCampaign({ ...INPUT, text: 'kısa' })).toEqual({})
    disableLLM()
    expect(await analyzeCampaign(INPUT)).toEqual({})
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

describe('summarizeOverview — sayılar Verilere/kampanya satırlarına dayanmalı (bulgu #51/#34)', () => {
  const campaigns = [
    { insurer: 'AgeSA', category: 'bes', type: 'hediye', name: 'İlk Prim Hediyesi', reward: 'İlk prim ₺2.500 hediye', endDate: '2026-06-30' },
    { insurer: 'Allianz', category: 'hayat', type: 'cekilis', name: 'Tatil Çekilişi', reward: '₺100.000 tatil çeki çekilişi' },
  ]
  const facts = {
    companies: 2,
    topInsurer: { insurer: 'AgeSA', count: 1, tiedWith: ['Allianz'] },
    topReward: { insurer: 'AgeSA', amount: 2500, name: 'İlk Prim Hediyesi', type: 'hediye' },
    startedThisMonth: 1,
    endingThisWeek: 0,
    typeCounts: { hediye: 1, cekilis: 1 },
  }
  it('Verilerde olmayan sayı içeren paragraf yayınlanmaz → null', async () => {
    global.fetch.mockResolvedValueOnce(
      llmReply({ overview: "Bu hafta 12 firma 40 kampanya sunuyor; en cömert ödül AgeSA'nın ₺250.000 nakit hediyesi." }),
    )
    expect(await summarizeOverview(campaigns, facts)).toBeNull()
  })
  it('tüm sayıları dayanaklı paragraf olduğu gibi döner', async () => {
    const text =
      "2 firmanın kampanyası arasında en yüksek değerli ödül AgeSA'nın ₺2.500 ilk prim hediyesi; " +
      "Allianz ₺100.000 tatil çeki çekilişi düzenliyor ve AgeSA kampanyası 30 Haziran'da bitiyor."
    global.fetch.mockResolvedValueOnce(llmReply({ overview: text }))
    expect(await summarizeOverview(campaigns, facts)).toBe(text)
  })
})

describe('analyzeSocialPost — başarısızlık null, boş gönderi {} (bulgu #24)', () => {
  const post = { insurer: 'AgeSA', caption: 'Yeni BES açana ₺1.000 hediye!', imageUrl: 'https://example.com/p.jpg' }
  it('LLM çağrısı başarısızsa null (önceki analiz korunabilsin)', async () => {
    global.fetch.mockResolvedValue(errRes(503))
    expect(await analyzeSocialPost(post)).toBeNull()
  })
  it('anahtar koşu ortasında ölünce kalan gönderiler ağa çıkmadan null döner', async () => {
    global.fetch.mockResolvedValue(errRes(402))
    expect(await analyzeSocialPost(post)).toBeNull()
    expect(await analyzeSocialPost(post)).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
  it('caption da görsel de yoksa {} (analiz edilecek bir şey yok)', async () => {
    expect(await analyzeSocialPost({ insurer: 'AgeSA', caption: '', imageUrl: '' })).toEqual({})
    expect(global.fetch).not.toHaveBeenCalled()
  })
  it('başarılı yanıt normalize edilir', async () => {
    global.fetch.mockResolvedValueOnce(
      llmReply({
        topic: 'Yeni BES hediyesi', isCampaign: true, campaignSummary: 'Yeni BES açana hediye',
        tone: 'satış/kampanya', themes: ['emeklilik'], hasOffer: true, offerDetail: '1.000 TL hediye', cta: null,
      }),
    )
    const out = await analyzeSocialPost(post)
    expect(out.isCampaign).toBe(true)
    expect(out.offerDetail).toBe('₺1.000 hediye')
  })
})

// — 2. inceleme (grup C) bulguları —

import { isGrounded } from '../scripts/llm-validate.mjs'

describe('analyzeCampaign — product/action da kaynağa karşı denetlenir (2. inceleme #8)', () => {
  it('uydurma sayı taşıyan product ve action düşer (diğer alanlar korunur)', async () => {
    global.fetch.mockResolvedValueOnce(
      llmReply({
        name: 'İlk Katkıya ₺2.500 Hediye',
        product: 'BES 25 Plus Planı', // kaynakta 25 yok
        category: 'bes',
        type: 'hosgeldin',
        reward: 'İlk katkı payına ₺2.500 hediye',
        action: '12 ay boyunca düzenli katkı öde', // kaynakta 12 yok
        summary: null,
        metric: '₺2.500',
        startDate: null,
        endDate: null,
      }),
    )
    const before = ungroundedCount()
    const ai = await analyzeCampaign(INPUT)
    expect(ai.product).toBeUndefined()
    expect(ai.action).toBeUndefined()
    expect(ai.name).toBe('İlk Katkıya ₺2.500 Hediye')
    expect(ai.reward).toBe('İlk katkı payına ₺2.500 hediye')
    expect(ungroundedCount() - before).toBe(2)
  })

  it('uzun eylemde tutar ÖNCE ayıklanır, sonra kısaltılır (yarım "minimum…" artığı yok)', async () => {
    global.fetch.mockResolvedValueOnce(
      llmReply({
        name: null, product: null, category: 'bes', type: 'hosgeldin', reward: null,
        action:
          "Pazarama Sigorta aracılığıyla yeni bireysel emeklilik hesabı açmak, aylık katkı payını minimum 3.000 TL belirlemek ve Pazarama'da minimum 2.000 TL harcama yapmak",
        summary: null, metric: null, startDate: null, endDate: null,
      }),
    )
    const ai = await analyzeCampaign(INPUT)
    expect(ai.action).toBe(
      "Pazarama Sigorta aracılığıyla yeni bireysel emeklilik hesabı açmak, aylık katkı payını belirlemek ve Pazarama'da harcama yapmak",
    )
  })
})

describe('summarizeOverview — sayımlar yalnız KESİN sayımlara dayanır (2. inceleme #2)', () => {
  // Gerçekçi istem: yayındaki payload'un olguları (8 firma, 28 kampanya, Garanti 6) +
  // ayın birçok gününe yayılmış ISO bitiş tarihleri ve rakamlı ödüller.
  const INSURERS = [
    'AgeSA Hayat ve Emeklilik', 'Allianz Türkiye', 'Anadolu Hayat Emeklilik', 'BNP Paribas Cardif Emeklilik',
    'HDI Fibaemeklilik', 'QNB Sigorta', 'Türkiye Hayat ve Emeklilik',
  ]
  const REWARDS = [
    'İlk prim ₺2.500 hediye', '₺100.000 değerinde Pazarama tatil çeki çekilişi', '%1 ek katkı, en çok ₺2.500',
    '12 taksit imkânı', '5000 BolPuan hoş geldin hediyesi', 'Kasko sigortasında %25 indirim', '₺1.500 ParafPara',
  ]
  const DAYS = ['12', '15', '18', '20', '25', '30', '31', '05', '09']
  const TYPES = ['ek-katki', 'hediye', 'cekilis', 'indirim']
  const campaigns = Array.from({ length: 28 }, (_, i) => ({
    insurer: i < 6 ? 'Garanti BBVA Emeklilik' : INSURERS[i % INSURERS.length],
    category: i % 3 ? 'bes' : 'hayat',
    type: TYPES[i % TYPES.length],
    name: `Kampanya ${String.fromCharCode(65 + i)}`,
    reward: REWARDS[i % REWARDS.length],
    endDate: `2026-${i % 2 ? '07' : '12'}-${DAYS[i % DAYS.length]}`,
  }))
  const facts = {
    companies: 8,
    topInsurer: { insurer: 'Garanti BBVA Emeklilik', count: 6 },
    topReward: { insurer: 'Anadolu Hayat Emeklilik', amount: 100000, name: 'Anında BES ile Anında Tatil Şansı', type: 'cekilis' },
    startedThisMonth: 10,
    endingThisWeek: 0,
    typeCounts: { 'ek-katki': 7, hediye: 6, cekilis: 3, taksit: 1, diger: 4, tavsiye: 1, indirim: 6 },
  }
  const PUBLISHED =
    'BES ve hayat sigortası sektöründe 8 firma aktif kampanya sunarken, Garanti BBVA Emeklilik 6 kampanya ile öne çıkıyor. ' +
    "En yüksek değerli ödül, Anadolu Hayat Emeklilik'in \"Anında BES ile Anında Tatil Şansı\" kampanyasındaki ₺100.000 değerindeki Pazarama tatil çeki çekilişi olarak dikkat çekiyor. " +
    'Kampanyaların tür dağılımına bakıldığında ek katkı ve hediye kampanyaları baskınken, indirim ve çekilişler de önemli yer tutuyor. ' +
    'Bu ay 10 yeni kampanya başlarken, önümüzdeki 1 hafta içinde sona erecek kampanya bulunmuyor.'
  const promptOf = (call) => JSON.parse(call[1].body).messages[1].content

  it.each([
    'Bu hafta 12 firma 30 kampanya sunuyor; en çok kampanya Garanti BBVA Emeklilik (15).',
    'Sektörde 20 firma aktif; 25 kampanyanın 18 tanesi ek katkı.',
    'Önümüzdeki 1 haftada 2 kampanya sona eriyor; 8 firma aktif.',
  ])('uydurma sayım → null: %s', async (text) => {
    global.fetch.mockResolvedValueOnce(llmReply({ overview: text }))
    const before = ungroundedCount()
    expect(await summarizeOverview(campaigns, facts)).toBeNull()
    expect(ungroundedCount() - before).toBe(1)
    // İstem gerçekçi: ESKİ (yalnız istem-geneli) denetim bu paragrafı GEÇİRİRDİ.
    expect(isGrounded(text, promptOf(global.fetch.mock.calls[0]))).toBe(true)
  })

  it('yayındaki (doğru) paragraf olduğu gibi kalır', async () => {
    global.fetch.mockResolvedValueOnce(llmReply({ overview: PUBLISHED }))
    expect(await summarizeOverview(campaigns, facts)).toBe(PUBLISHED)
  })

  it('kampanya adedi ve tür sayımları da kesin sayımdır', async () => {
    const text = '28 kampanyanın 7 tanesi ek katkı, 6 tanesi hediye; Garanti BBVA Emeklilik (6) öne çıkıyor.'
    global.fetch.mockResolvedValueOnce(llmReply({ overview: text }))
    expect(await summarizeOverview(campaigns, facts)).toBe(text)
  })
})
