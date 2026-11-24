import { describe, it, expect, vi, beforeAll } from 'vitest'

// Ağ/LLM YOK: .env'deki gerçek anahtar yüklense bile LLM kapatılır.
vi.mock('../scripts/core.mjs', async (orig) => ({ ...(await orig()), sleep: () => Promise.resolve() }))

let postProcess, isPublishable, markEnrichSkipped, buildPayload, writeRunFiles, main
beforeAll(async () => {
  const llm = await import('../scripts/llm.mjs')
  llm.disableLLM()
  global.fetch = vi.fn(() => {
    throw new Error('ağ çağrısı yapılmamalı')
  })
  ;({ postProcess, isPublishable, markEnrichSkipped, buildPayload, writeRunFiles, main } = await import(
    '../scripts/fetch-campaigns.mjs'
  ))
})

const rec = (over = {}) => ({
  id: 'x-bes-kampanyasi',
  insurer: 'Test Emeklilik',
  insurerSlug: 'x',
  category: 'bes',
  title: 'BES Kampanyası',
  sourceUrl: 'https://x.com/a',
  sourceName: 'x.com',
  reward: '₺1.000 ek katkı',
  ...over,
})

// Bağımsız karşılaştırıcı (üretim byStableKey'inden ayrı yazıldı): insurerSlug, id.
const stableCmp = (a, b) =>
  a.insurerSlug !== b.insurerSlug ? (a.insurerSlug < b.insurerSlug ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0

describe('postProcess — boru hattı uçtan uca (saf kısım)', () => {
  const today = '2026-11-11'
  const collected = [
    rec({ title: 'DijiBES Bonus Kampanyası', sourceUrl: 'https://x.com/1', endDate: '2026-12-31' }),
    rec({ title: 'DijiBES Bonus Kampanyası Koşulları', sourceUrl: 'https://x.com/1.pdf', summary: 'koşullar' }),
    rec({ title: '1 Ay Bizden', sourceUrl: 'https://x.com/2', endDate: '2026-12-31' }),
    rec({ title: '3 Ay Bizden', sourceUrl: 'https://x.com/3', endDate: '2026-12-31' }),
    rec({ title: 'Biten BES', sourceUrl: 'https://x.com/4', endDate: '2026-07-31' }),
    rec({ title: 'Kasko İndirimi', sourceUrl: 'https://x.com/5', reward: 'kasko indirimi' }),
    rec({ insurerSlug: 'a-sirket', title: 'Alfa BES', sourceUrl: 'https://a.com/1', endDate: '2026-12-31' }),
  ].map((c) => ({ ...c, id: `${c.insurerSlug}-${c.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` }))

  it('belge kopyalarını birleştirir, süresi dolanı ayırır, hayat-dışını eler', async () => {
    const { final, expiredNow } = await postProcess(collected, null, today)
    const titles = final.map((c) => c.title)
    expect(titles).toContain('1 Ay Bizden')
    expect(titles).toContain('3 Ay Bizden') // sayı ayrımı: birleşmedi
    expect(titles.filter((t) => t.startsWith('DijiBES'))).toHaveLength(1)
    expect(final.find((c) => c.title.startsWith('DijiBES')).summary).toBe('koşullar')
    expect(titles).not.toContain('Kasko İndirimi') // hayat-dışı elendi
    expect(expiredNow.map((c) => c.title)).toEqual(['Biten BES'])
    expect(new Set(final.map((c) => c.id)).size).toBe(final.length)
  })

  it('çıktı (insurerSlug, id) sırasındadır ve girdi sırasından BAĞIMSIZDIR', async () => {
    const fwd = await postProcess(collected, null, today)
    const rev = await postProcess([...collected].reverse(), null, today)
    expect(fwd.final.map((c) => c.id)).toEqual([...fwd.final].sort(stableCmp).map((c) => c.id))
    expect(fwd.final[0].insurerSlug).toBe('a-sirket') // girdide sonda olan öne geçti
    expect(rev.final).toEqual(fwd.final)
  })

  it('önceki yayından taşıma: başarısız zenginleştirmede dünkü bitiş tarihi kalır', async () => {
    const prev = { campaigns: [rec({ title: 'Taşınan', endDate: '2026-12-31' })] }
    const { final } = await postProcess(
      [rec({ title: 'Taşınan', reward: undefined, __enrichFailed: true })],
      prev,
      today,
    )
    expect(final[0].endDate).toBe('2026-12-31')
    expect(final[0].reward).toBe('₺1.000 ek katkı')
  })
})

describe('postProcess — aylık baskılar (#1, #6)', () => {
  const today = '2026-08-03'
  const g = (over) => rec({ insurerSlug: 'garanti-emeklilik', ...over })
  const july = g({
    id: 'g-jul', title: 'DijiBES Bonus Kampanyası (Temmuz 2026)', sourceUrl: 'https://g.com/temmuz.pdf',
    startDate: '2026-07-01', endDate: '2026-07-31', reward: '₺1.000 bonus + ek ₺500 (uzun ödül metni)',
  })
  const august = g({
    id: 'g-aug', title: 'DijiBES Bonus Kampanyası (Ağustos 2026)', sourceUrl: 'https://g.com/agustos.pdf',
    startDate: '2026-08-01', endDate: '2026-08-31', reward: '₺750 bonus', metric: '₺750',
  })

  it('iki baskı aynı koşudaysa canlı Ağustos kalır (kendi ödülüyle), Temmuz arşive gider', async () => {
    const { final, expiredNow } = await postProcess([july, august], null, today)
    expect(final.map((c) => c.id)).toEqual(['g-aug'])
    expect(final[0].reward).toBe('₺750 bonus')
    expect(expiredNow.map((c) => c.id)).toEqual(['g-jul'])
  })

  it('zenginleştirmesi düşen yeni baskıya önceki (bitmiş) baskının tarihi/ödülü taşınmaz', async () => {
    const failedAug = { ...august, startDate: undefined, endDate: undefined, reward: undefined, metric: undefined, summary: 'og özeti', __enrichFailed: true }
    const { final, expiredNow } = await postProcess([failedAug], { campaigns: [july] }, today)
    expect(expiredNow).toEqual([])
    expect(final.map((c) => c.id)).toEqual(['g-aug'])
    expect(final[0].reward).toBeUndefined()
  })
})

describe('--no-enrich (fetch:campaigns:fast) yayınlayabilir (#38/#69)', () => {
  const today = '2026-11-11'
  it('atlanan kayıtlar önceki yayından doldurulur; karşılığı olmayan yeni kayıt yayınlanmaz', async () => {
    const prev = { campaigns: [rec({ title: 'Bilinen', endDate: '2026-12-31', name: 'Bilinen BES' })] }
    const listOnly = [
      { id: 'x-bilinen', insurer: 'Test Emeklilik', insurerSlug: 'x', category: 'bes', title: 'Bilinen', sourceUrl: 'https://x.com/a', sourceName: 'x.com' },
      { id: 'x-yeni', insurer: 'Test Emeklilik', insurerSlug: 'x', category: 'bes', title: 'Yepyeni BES', sourceUrl: 'https://x.com/n', sourceName: 'x.com' },
    ]
    const { final } = await postProcess(markEnrichSkipped(listOnly), prev, today)
    expect(final.map((c) => c.title)).toEqual(['Bilinen'])
    expect(final[0]).toMatchObject({ reward: '₺1.000 ek katkı', endDate: '2026-12-31', name: 'Bilinen BES' })
  })
  it('markEnrichSkipped girdiyi değiştirmez', () => {
    const src = [{ id: 'a' }]
    const out = markEnrichSkipped(src)
    expect(out[0].__enrichSkipped).toBe(true)
    expect(src[0].__enrichSkipped).toBeUndefined()
  })
})

describe('buildPayload / writeRunFiles (#40, #43)', () => {
  it('bekleyen arşiv payload’a yazılır; iç işaretler çıktıya sızmaz', () => {
    const today = '2026-11-11'
    const vanished = rec({ title: 'Son Gün', endDate: today, sourceUrl: 'https://x.com/s' })
    const live = [rec({ title: 'Canlı', endDate: '2026-12-31', __enrichSkipped: true })]
    const payload = buildPayload({
      stamped: live, expiredNow: [], prev: { campaigns: [vanished, ...live] }, today, overview: null, overviewFacts: null,
    })
    expect(payload.pendingArchive.map((c) => c.title)).toEqual(['Son Gün'])
    expect(payload.archived).toEqual([])
    expect(payload.campaigns[0].__enrichSkipped).toBeUndefined()
  })
  it('ÖNCE firstSeen kaydı, SONRA payload yazılır (ikinci yazım düşerse kayıt önde kalır)', async () => {
    const calls = []
    const write = async (path, data, opts) => calls.push([path, data, opts])
    await writeRunFiles({ payload: { p: 1 }, registry: { r: 1 } }, { write, out: 'OUT', firstSeenPath: 'FS' })
    expect(calls.map((c) => c[0])).toEqual(['FS', 'OUT'])
    expect(calls[0][2]).toEqual({ indent: 1 })
  })
})

describe('isPublishable', () => {
  it('fayda bilgisi olmayan ya da http(s) olmayan kayıt yayınlanmaz', () => {
    expect(isPublishable(rec())).toBe(true)
    expect(isPublishable(rec({ reward: undefined }))).toBe(false)
    expect(isPublishable(rec({ sourceUrl: 'javascript:alert(1)' }))).toBe(false)
    expect(isPublishable(rec({ category: 'diger' }))).toBe(false)
  })
})

// ---- 2. tur (inceleme bulguları) --------------------------------------------

describe('postProcess — zengin başlangıç-tarihli sayfa + bitişli PDF (inceleme #1 A, regresyon)', () => {
  const g = (over) => rec({ insurerSlug: 'garanti-emeklilik', category: 'hayat', ...over })
  const page = g({
    id: 'g-p', title: 'Prim İadeli Hayat Bonus Kampanyası', sourceUrl: 'https://g.com/p', startDate: '2026-06-01',
    reward: 'İlk prim ₺2.500 hediye, ikinci yıl ek ₺1.000 bonus, üçüncü yıl çekiliş hakkı (uzun ödül metni)',
    summary: 's', metric: '₺2.500', product: 'Prim İadeli Hayat', action: 'a', name: 'n',
  })
  const pdf = g({
    id: 'g-k', title: 'Prim İadeli Hayat Bonus Kampanyası Koşulları', sourceUrl: 'https://g.com/k.pdf',
    startDate: '2026-06-02', endDate: '2026-09-30', reward: '₺2.500',
  })
  it('bitişten önce canlı ve PDF’in bitişini taşır (HEAD çıktısı)', async () => {
    const { final } = await postProcess([page, pdf], null, '2026-09-15')
    expect(final).toHaveLength(1)
    expect(final[0]).toMatchObject({ title: page.title, endDate: '2026-09-30', reward: page.reward })
  })
  it('bitişten sonra yayından çıkar ve arşive gider (sonsuza dek "Güncel" kalmaz)', async () => {
    const { final, expiredNow } = await postProcess([page, pdf], null, '2026-10-15')
    expect(final).toEqual([])
    expect(expiredNow.map((c) => c.endDate)).toEqual(['2026-09-30'])
  })
})

describe('postProcess — Temmuz koşulları Ağustos kartına karışmaz (inceleme #1 B)', () => {
  const g = (over) => rec({ insurerSlug: 'garanti-emeklilik', ...over })
  const july = g({ id: 'g-jul', title: 'DijiBES Bonus (Temmuz 2026)', sourceUrl: 'https://g.com/t', startDate: '2026-07-01', endDate: '2026-07-31', reward: 'temmuz ödülü' })
  const august = g({ id: 'g-aug', title: 'DijiBES Bonus (Ağustos 2026)', sourceUrl: 'https://g.com/a', startDate: '2026-08-01', endDate: '2026-08-31', reward: '₺750 bonus', metric: '₺750' })
  const terms = g({
    id: 'g-k', title: 'DijiBES Bonus Koşulları', sourceUrl: 'https://g.com/k', startDate: '2026-07-01',
    reward: 'temmuz koşul ödülü '.repeat(10), summary: 'Temmuz koşulları', metric: '₺1.000',
  })
  it('canlı Ağustos kendi ödül/metrik/bitişiyle kalır', async () => {
    const { final } = await postProcess([july, august, terms], null, '2026-08-03')
    expect(final.map((c) => [c.title, c.reward, c.metric, c.endDate])).toEqual([
      [august.title, '₺750 bonus', '₺750', '2026-08-31'],
    ])
  })
})

describe('--no-enrich kategori taşıması (inceleme #7)', () => {
  it('başlık-düzeyi "bes" yerine önceki yayının detay kategorisi (hayat) yazılır', async () => {
    const prev = {
      campaigns: [
        rec({ id: 'x-ag', title: 'Arkadaşını Getir', category: 'hayat', product: 'Akıllı Hayat', reward: '₺500 hediye', endDate: '2026-12-31', sourceUrl: 'https://x.com/ag' }),
      ],
    }
    const listOnly = [{ id: 'x-ag', insurer: 'Test Emeklilik', insurerSlug: 'x', category: 'bes', title: 'Arkadaşını Getir', sourceUrl: 'https://x.com/ag', sourceName: 'x.com' }]
    const { final } = await postProcess(markEnrichSkipped(listOnly), prev, '2026-11-11')
    expect(final.map((c) => [c.category, c.product])).toEqual([['hayat', 'Akıllı Hayat']])
  })
})

describe('main() — bozuk önceki yayın tarama/yazımdan ÖNCE durdurur (#35, inceleme #10)', () => {
  const run = async (body) => {
    const { mkdtemp, writeFile, rm } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const dir = await mkdtemp(join(tmpdir(), 'main-abort-'))
    const scan = vi.fn(async () => ({ collected: [], sourceStats: [], enrichFailures: [], scanned: 0 }))
    const write = vi.fn(async () => {})
    try {
      const out = join(dir, 'campaigns.generated.json')
      await writeFile(out, body, 'utf8')
      const result = await main({ out, firstSeenPath: join(dir, 'first-seen.json'), scan, write }).then(
        () => null,
        (err) => err,
      )
      return { result, scan, write }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  it('merge-conflict işaretli dosya: fırlatır, tarama ve yazım HİÇ çağrılmaz', async () => {
    const { result, scan, write } = await run('<<<<<<< HEAD\n{"campaigns":[]}\n=======\n')
    expect(result?.message).toMatch(/bozuk JSON/)
    expect(scan).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
  })
  it('yayın biçiminde olmayan dosya (pendingArchive liste değil) da aynı şekilde durdurur', async () => {
    const { result, scan, write } = await run('{"campaigns":[],"pendingArchive":{}}')
    expect(result?.message).toMatch(/geçersiz biçimde/)
    expect(scan).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
  })
})

describe('postProcess — yeni baskı eski tarihli belgeye gömülmez (kontrol S4)', () => {
  it('tarihsiz "(Ağustos 2026)" sayfası canlı kalır; Temmuz belgesi arşive gider', async () => {
    const g = { insurer: 'Garanti BBVA Emeklilik', insurerSlug: 'garanti-emeklilik', category: 'bes', sourceName: 'garantibbvaemeklilik.com.tr' }
    const jul = { ...g, id: 'g-jul', title: 'DijiBES Bonus Kampanyası Koşulları', sourceUrl: 'https://g.com/kosul.pdf', startDate: '2026-07-01', endDate: '2026-07-31', reward: 'İlk katkıya ₺1.000 bonus' }
    const aug = { ...g, id: 'g-aug', title: 'DijiBES Bonus Kampanyası (Ağustos 2026)', sourceUrl: 'https://g.com/agustos', reward: 'Ağustos: ilk katkıya ₺750 bonus', summary: 'Ağustos baskısı' }
    const { final, expiredNow } = await postProcess([jul, aug], null, '2026-08-10')
    expect(final.map((c) => c.reward)).toEqual(['Ağustos: ilk katkıya ₺750 bonus'])
    expect(expiredNow.map((c) => c.reward)).toEqual(['İlk katkıya ₺1.000 bonus'])
  })
})
