import { describe, it, expect } from 'vitest'
import { writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  assignIds,
  stampFirstSeen,
  buildArchive,
  uniqueArchiveIds,
  carryForward,
  loadPrevPayload,
  dropRepeatedSummaries,
  toPublic,
} from '../scripts/registry.mjs'
import { dedupeKey } from '../scripts/dedupe.mjs'
import { readCapped } from '../scripts/net.mjs'

const camp = (over = {}) => ({
  id: 'x-kampanya',
  insurer: 'Test',
  insurerSlug: 'x',
  category: 'bes',
  title: 'Kampanya',
  sourceUrl: 'https://example.com/a',
  sourceName: 'example.com',
  ...over,
})

describe('assignIds — sıra-bağımsız kararlı id', () => {
  const a = camp({ id: 'x-bes', title: 'BES', sourceUrl: 'https://e.com/1' })
  const b = camp({ id: 'x-bes', title: 'BES', sourceUrl: 'https://e.com/2' })
  const c = camp({ id: 'x-hayat', title: 'Hayat', sourceUrl: 'https://e.com/3' })

  it('çakışan tabanın TÜM üyeleri hash eki alır; tekil taban düz kalır', () => {
    const out = assignIds([a, b, c])
    expect(out[2].id).toBe('x-hayat')
    expect(out[0].id).toMatch(/^x-bes-[0-9a-f]{6}$/)
    expect(out[1].id).toMatch(/^x-bes-[0-9a-f]{6}$/)
    expect(out[0].id).not.toBe(out[1].id)
  })
  it('girdi sırası değişince her kaydın id’si AYNI kalır', () => {
    const fwd = assignIds([a, b, c])
    const rev = assignIds([c, b, a])
    const idByUrl = (list) => Object.fromEntries(list.map((x) => [x.sourceUrl, x.id]))
    expect(idByUrl(rev)).toEqual(idByUrl(fwd))
  })
  it('girdiyi değiştirmez', () => {
    assignIds([a, b])
    expect(a.id).toBe('x-bes')
  })
})

describe('stampFirstSeen — saf kayıt güncellemesi', () => {
  const today = '2026-11-11'
  it('soğuk başlangıç: tarihli startDate ile, tarihsiz null', () => {
    const { registry, list } = stampFirstSeen(
      {},
      [camp({ title: 'A', startDate: '2026-10-01' }), camp({ title: 'B' })],
      today,
      { isCold: true },
    )
    expect(list[0].firstSeen).toBe('2026-10-01')
    expect(list[1].firstSeen).toBeUndefined()
    expect(Object.values(registry).map((e) => e.first)).toEqual(['2026-10-01', null])
  })
  it('sıcak kayıtta first=null kalmış girdi bugünle doldurulur', () => {
    const c = camp({ title: 'B' })
    const { registry, list } = stampFirstSeen(
      { [dedupeKey(c)]: { first: null, seen: '2026-11-01' } },
      [c],
      today,
    )
    expect(list[0].firstSeen).toBe(today)
    expect(registry[dedupeKey(c)]).toEqual({ first: today, seen: today })
  })
  it('mevcut first korunur; eski girdi budanır; girdi kayıt değişmez', () => {
    const c = camp({ title: 'A' })
    const reg = {
      [dedupeKey(c)]: { first: '2026-01-01', seen: '2026-10-01' },
      'x|eski': { first: '2025-01-01', seen: '2026-01-01' },
    }
    const { registry } = stampFirstSeen(reg, [c], today, { pruneDays: 90 })
    expect(registry[dedupeKey(c)].first).toBe('2026-01-01')
    expect(registry['x|eski']).toBeUndefined()
    expect(reg['x|eski']).toBeDefined()
  })
})

describe('buildArchive', () => {
  const today = '2026-11-11'
  const archiveOf = (args) => buildArchive({ expiredNow: [], live: [], today, ...args })
  it('önceki yayında olup KAYBOLAN süresi dolmuş kampanya arşive girer', () => {
    const gone = camp({ title: 'Biten', endDate: '2026-10-31' })
    const { archived } = archiveOf({ prev: { campaigns: [gone] } })
    expect(archived.map((c) => c.title)).toEqual(['Biten'])
  })
  it('yeniden canlı yayına dönen (uzatılan) kampanya arşivden çıkar', () => {
    const old = camp({ title: 'Uzatılan', endDate: '2026-10-31' })
    const live = [camp({ title: 'Uzatılan', endDate: '2026-12-31' })]
    expect(archiveOf({ prev: { archived: [old] }, live }).archived).toEqual([])
  })
  it('pencere dışı eski bitişler budanır; iç alanlar ayıklanır', () => {
    const veryOld = camp({ title: 'Çok eski', endDate: '2025-01-01' })
    const fresh = camp({ title: 'Yeni biten', endDate: '2026-11-01', detailText: 'x', __perk: true })
    const { archived } = archiveOf({ prev: { archived: [veryOld] }, expiredNow: [fresh] })
    expect(archived).toHaveLength(1)
    expect(archived[0].detailText).toBeUndefined()
    expect(archived[0].__perk).toBeUndefined()
  })
})

describe('buildArchive — son gününde / erken kaybolan kampanya (#40)', () => {
  const lastDay = camp({ title: 'Son Gün', endDate: '2026-11-11', sourceUrl: 'https://e.com/son' })
  it('bitişi BUGÜN olan kaybolan kayıt bekleyene alınır, ertesi koşuda arşive girer', () => {
    const day1 = buildArchive({ prev: { campaigns: [lastDay] }, expiredNow: [], live: [], today: '2026-11-11' })
    expect(day1.archived).toEqual([])
    expect(day1.pending.map((c) => c.title)).toEqual(['Son Gün'])
    // Ertesi koşu: prev.campaigns'te artık YOK — yalnız bekleyen listesinden gelir.
    const prev2 = { campaigns: [], archived: day1.archived, pendingArchive: day1.pending }
    const day2 = buildArchive({ prev: prev2, expiredNow: [], live: [], today: '2026-11-12' })
    expect(day2.archived.map((c) => c.title)).toEqual(['Son Gün'])
    expect(day2.pending).toEqual([])
  })
  it('erken kaldırılan (bitişi gelecekte) kayıt bitişine dek bekler, sonra arşivlenir', () => {
    const early = camp({ title: 'Erken', endDate: '2026-11-14', sourceUrl: 'https://e.com/erken' })
    const d1 = buildArchive({ prev: { campaigns: [early] }, expiredNow: [], live: [], today: '2026-11-11' })
    const d2 = buildArchive({ prev: { campaigns: [], pendingArchive: d1.pending }, expiredNow: [], live: [], today: '2026-11-13' })
    expect(d2.pending.map((c) => c.title)).toEqual(['Erken'])
    const d3 = buildArchive({ prev: { campaigns: [], pendingArchive: d2.pending }, expiredNow: [], live: [], today: '2026-11-15' })
    expect(d3.archived.map((c) => c.title)).toEqual(['Erken'])
  })
  it('bekleyen kayıt yeniden canlıya dönerse bekleyenden çıkar (kaynak bir koşu düştü)', () => {
    const back = camp({ title: 'Son Gün', endDate: '2026-11-30', sourceUrl: 'https://e.com/son' })
    const r = buildArchive({ prev: { campaigns: [], pendingArchive: [lastDay] }, expiredNow: [], live: [back], today: '2026-11-11' })
    expect(r.pending).toEqual([])
    expect(r.archived).toEqual([])
  })
})

describe('buildArchive — baskı kimliği (#41) ve tekil id (#42)', () => {
  const today = '2026-07-01'
  const ocak = camp({
    id: 'x-karne-hediyesi', title: 'Karne Hediyesi', sourceUrl: 'https://e.com/karne',
    startDate: '2026-01-10', endDate: '2026-02-15',
  })
  const haziran = camp({
    id: 'x-karne-hediyesi', title: 'Karne Hediyesi', sourceUrl: 'https://e.com/karne',
    startDate: '2026-06-01', endDate: '2026-07-15',
  })
  it('aynı adlı YENİ baskı canlıyken önceki baskı arşivde KALIR', () => {
    const { archived } = buildArchive({ prev: { archived: [ocak] }, expiredNow: [], live: [haziran], today })
    expect(archived.map((c) => c.endDate)).toEqual(['2026-02-15'])
  })
  it('iki baskı da bitince ikisi de arşivde; id’ler canlı+arşiv genelinde tekil', () => {
    const later = '2026-08-01'
    const { archived } = buildArchive({ prev: { archived: [ocak] }, expiredNow: [haziran], live: [], today: later })
    expect(archived.map((c) => c.endDate).sort()).toEqual(['2026-02-15', '2026-07-15'])
    expect(new Set(archived.map((c) => c.id)).size).toBe(2)
    // En eski bitiş düz id'yi korur (koşudan koşuya kararlı).
    expect(archived.find((c) => c.endDate === '2026-02-15').id).toBe('x-karne-hediyesi')
  })
  it('canlı kayıtla id çakışan arşiv kaydı ek alır; canlı id değişmez', () => {
    const { archived } = buildArchive({ prev: { archived: [ocak] }, expiredNow: [], live: [haziran], today })
    expect(archived[0].id).not.toBe(haziran.id)
    expect(archived[0].id).toMatch(/^x-karne-hediyesi-[0-9a-f]{6}$/)
  })
  it('60 karakterde kesilen ortak id’li iki farklı arşiv kaydı tekilleşir, sonuç kararlıdır', () => {
    const long = 'KATKIBIZDEN koduyla Yapı Kredi Mobil müşterisi olup BES hesabı açanlara'
    const a = camp({ id: 'allianz-katkibizden', title: `${long} 12.000 TL`, sourceUrl: 'https://e.com/1', endDate: '2026-05-31' })
    const b = camp({ id: 'allianz-katkibizden', title: `${long} 6.000 TL`, sourceUrl: 'https://e.com/2', endDate: '2026-06-30' })
    const r1 = uniqueArchiveIds([a, b], [])
    const r2 = uniqueArchiveIds([b, a], [])
    expect(new Set(r1.map((c) => c.id)).size).toBe(2)
    expect(Object.fromEntries(r1.map((c) => [c.sourceUrl, c.id]))).toEqual(
      Object.fromEntries(r2.map((c) => [c.sourceUrl, c.id])),
    )
    // Zaten tekil ek almış kayıt sonraki koşuda yine aynı id ile kalır.
    expect(uniqueArchiveIds(r1, []).map((c) => c.id)).toEqual(r1.map((c) => c.id))
  })
})

describe('carryForward — başarısız zenginleştirmede dünkü alanlar', () => {
  const today = '2026-11-11'
  it('yalnız __enrichFailed kayıtların BOŞ alanları doldurulur, kategori korunur', () => {
    const prev = {
      campaigns: [camp({ title: 'A', endDate: '2026-12-31', reward: '₺1.000', category: 'hayat' })],
    }
    const failed = camp({ title: 'A', __enrichFailed: true, reward: 'yeni ödül' })
    const ok = camp({ title: 'B' })
    const { list, carried } = carryForward([failed, ok], prev, today)
    expect(carried).toBe(1)
    expect(list[0].endDate).toBe('2026-12-31')
    expect(list[0].reward).toBe('yeni ödül')
    expect(list[0].category).toBe('bes')
    expect(list[1]).toBe(ok)
  })
  it('today verilmezse fırlatır (sessizce süresi dolmuş kaynak kullanılmaz)', () => {
    expect(() => carryForward([], null)).toThrow(TypeError)
  })
  it('--no-enrich ile atlanan (__enrichSkipped) kayıt da önceki yayından doldurulur', () => {
    const prev = { campaigns: [camp({ title: 'A', reward: '₺1.000', endDate: '2026-12-31' })] }
    const { list, carried } = carryForward([camp({ title: 'A', __enrichSkipped: true })], prev, today)
    expect(carried).toBe(1)
    expect(list[0].reward).toBe('₺1.000')
  })
})

describe('carryForward — baskı-kör eşleşme yok (#6)', () => {
  const today = '2026-08-03'
  const july = camp({
    title: 'DijiBES Bonus Kampanyası (Temmuz 2026)', sourceUrl: 'https://g.com/temmuz.pdf',
    startDate: '2026-07-01', endDate: '2026-07-31', reward: '₺1.000 bonus',
  })
  const failedAug = camp({
    title: 'DijiBES Bonus Kampanyası (Ağustos 2026)', sourceUrl: 'https://g.com/agustos.pdf',
    __enrichFailed: true,
  })
  it('süresi dolmuş önceki baskının tarihi/ödülü yeni baskıya TAŞINMAZ (campaigns ya da archived)', () => {
    for (const prev of [{ campaigns: [july] }, { campaigns: [], archived: [july] }]) {
      const { list, carried } = carryForward([failedAug], prev, today)
      expect(carried).toBe(0)
      expect(list[0].endDate).toBeUndefined()
      expect(list[0].reward).toBeUndefined()
    }
  })
  it('hâlâ geçerli ama ay etiketi ayrışan baskıdan da taşınmaz', () => {
    const liveJuly = { ...july, endDate: '2026-08-31' }
    expect(carryForward([failedAug], { campaigns: [liveJuly] }, today).carried).toBe(0)
  })
  it('aynı kaynak URL önceliklidir; anahtar eşleşmesi belirsizse (≥2 aday) taşıma yok', () => {
    const a = camp({ title: 'Karne Hediyesi', sourceUrl: 'https://e.com/a', reward: 'A ödülü' })
    const b = camp({ title: 'Karne Hediyesi Kampanyası', sourceUrl: 'https://e.com/b', reward: 'B ödülü' })
    const byUrl = carryForward([camp({ title: 'Karne Hediyesi', sourceUrl: 'https://e.com/b', __enrichFailed: true })], { campaigns: [a, b] }, today)
    expect(byUrl.list[0].reward).toBe('B ödülü')
    const ambiguous = carryForward([camp({ title: 'Karne Hediyesi', sourceUrl: 'https://e.com/c', __enrichFailed: true })], { campaigns: [a, b] }, today)
    expect(ambiguous.carried).toBe(0)
  })
})

describe('loadPrevPayload — bozuk önceki yayın sessizce "yok" sayılmaz (#7/#35)', () => {
  const withFile = async (content, fn) => {
    const dir = await mkdtemp(join(tmpdir(), 'prev-payload-'))
    try {
      const p = join(dir, 'campaigns.generated.json')
      if (content !== null) await writeFile(p, content, 'utf8')
      return await fn(p)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  it('dosya yoksa null (soğuk başlangıç)', async () => {
    await withFile(null, async (p) => expect(await loadPrevPayload(p)).toBeNull())
  })
  it('merge-conflict işaretli dosya fırlatır', async () => {
    const conflicted = '<<<<<<< HEAD\n{"campaigns":[]}\n=======\n{"campaigns":[1]}\n>>>>>>> x\n'
    await withFile(conflicted, (p) => expect(loadPrevPayload(p)).rejects.toThrow(/bozuk JSON/))
  })
  it('yayın biçiminde olmayan JSON (null, dizi, campaigns yok) fırlatır', async () => {
    for (const body of ['null', '[]', '{"archived":[]}', '{"campaigns":[],"archived":{}}']) {
      await withFile(body, (p) => expect(loadPrevPayload(p)).rejects.toThrow(/geçersiz biçimde/))
    }
  })
  it('geçerli yayın olduğu gibi döner', async () => {
    await withFile('{"campaigns":[],"archived":[]}', async (p) =>
      expect(await loadPrevPayload(p)).toEqual({ campaigns: [], archived: [] }),
    )
  })
})

describe('dropRepeatedSummaries', () => {
  it('aynı kaynağın ≥3 kaydında birebir aynı özet (site-geneli og) kaldırılır', () => {
    const s = 'Kurumsal site açıklaması'
    const list = [1, 2, 3].map((i) => camp({ title: `K${i}`, summary: s }))
    const out = dropRepeatedSummaries([...list, camp({ title: 'K4', summary: 'özgün' })])
    expect(out.slice(0, 3).every((c) => c.summary === undefined)).toBe(true)
    expect(out[3].summary).toBe('özgün')
  })
})

describe('toPublic', () => {
  it('iç alanları ayıklar', () => {
    const [c] = toPublic([camp({ detailText: 'x', __perk: true, __enrichFailed: true })])
    expect(Object.keys(c)).not.toContain('detailText')
    expect(Object.keys(c)).not.toContain('__enrichFailed')
  })
})

describe('readCapped — akış boyut tavanı', () => {
  const resOf = (chunks, headers = {}) => new Response(new Blob(chunks), { headers })
  it('tavan altında tüm gövdeyi döndürür', async () => {
    const buf = await readCapped(resOf(['abc', 'def']), 10)
    expect(buf.toString()).toBe('abcdef')
  })
  it('content-length yokken de tavanı aşınca null', async () => {
    expect(await readCapped(resOf(['x'.repeat(20)]), 10)).toBeNull()
  })
  it('beyan edilen content-length tavanı aşarsa okumadan null', async () => {
    expect(await readCapped(resOf(['x'], { 'content-length': '999' }), 10)).toBeNull()
  })
})

describe('carryForward — taze değer ezilmez', () => {
  it('dünkü UZUN ödül bugünkü kısa taze ödülü ezmez', () => {
    const prev = { campaigns: [camp({ title: 'A', reward: 'çok daha uzun dünkü ödül açıklaması' })] }
    const { list } = carryForward(
      [camp({ title: 'A', reward: '₺500', __enrichFailed: true })],
      prev,
      '2026-11-11',
    )
    expect(list[0].reward).toBe('₺500')
  })
})

describe('toPublic — --no-enrich işareti çıktıya sızmaz', () => {
  it('__enrichSkipped ayıklanır', () => {
    const [c] = toPublic([camp({ __enrichSkipped: true })])
    expect(Object.keys(c)).not.toContain('__enrichSkipped')
  })
})

// ---- 2. tur (inceleme bulguları) --------------------------------------------

describe('buildArchive — tarihsiz canlı kayıt arşivi SİLMEZ, bekleyeni arşivletmez (inceleme #5)', () => {
  const ocak = camp({
    id: 'x-karne', title: 'Çocuklara Karne Hediyesi', sourceUrl: 'https://e.com/karne',
    startDate: '2026-01-10', endDate: '2026-02-15',
  })
  it('aynı URL’li ama tarihsiz Haziran baskısı canlıyken Ocak arşivde KALIR', () => {
    const haziranTarihsiz = camp({ id: 'x-karne', title: 'Çocuklara Karne Hediyesi', sourceUrl: 'https://e.com/karne', summary: 's' })
    const { archived } = buildArchive({ prev: { archived: [ocak] }, expiredNow: [], live: [haziranTarihsiz], today: '2026-06-20' })
    expect(archived.map((c) => c.endDate)).toEqual(['2026-02-15'])
  })
  it('kesişen dönemli canlı kayıt (uzatma) hâlâ arşivden çıkarır (eski doğru çıktı)', () => {
    const uzatilan = { ...ocak, endDate: '2026-07-31' }
    const { archived } = buildArchive({ prev: { archived: [ocak] }, expiredNow: [], live: [uzatilan], today: '2026-06-20' })
    expect(archived).toEqual([])
  })
  const son = camp({ id: 'x-son', title: 'Son Gün BES', sourceUrl: 'https://e.com/x', endDate: '2026-11-10' })
  const tarihsizCanli = camp({ id: 'x-son', title: 'Son Gün BES', sourceUrl: 'https://e.com/x2', summary: 's' })
  it('bitişi geçmiş bekleyen, aynı anahtarlı tarihsiz canlı kayıt varken arşivlenmez, BEKLER', () => {
    const r = buildArchive({ prev: { campaigns: [], pendingArchive: [son] }, expiredNow: [], live: [tarihsizCanli], today: '2026-11-11' })
    expect(r.archived).toEqual([])
    expect(r.pending.map((c) => c.id)).toEqual(['x-son'])
  })
  it('canlı karşılık kaybolunca bekleyen arşive girer; pencere dışı bekleyen budanır', () => {
    const r = buildArchive({ prev: { campaigns: [], pendingArchive: [son] }, expiredNow: [], live: [], today: '2026-11-12' })
    expect(r.archived.map((c) => c.id)).toEqual(['x-son'])
    const old = buildArchive({ prev: { campaigns: [], pendingArchive: [son] }, expiredNow: [], live: [tarihsizCanli], today: '2027-06-01' })
    expect(old.pending).toEqual([])
  })
  it('etiketi ayrışan (yeni baskı) canlı kayıt bekleyeni tutmaz → bitince arşivlenir', () => {
    const temmuz = camp({ id: 'x-t', title: 'Bonus (Temmuz 2026)', sourceUrl: 'https://e.com/t', endDate: '2026-07-31' })
    const agustos = camp({ id: 'x-a', title: 'Bonus (Ağustos 2026)', sourceUrl: 'https://e.com/a', summary: 's' })
    const r = buildArchive({ prev: { campaigns: [temmuz] }, expiredNow: [], live: [agustos], today: '2026-08-03' })
    expect(r.archived.map((c) => c.id)).toEqual(['x-t'])
  })
})

describe('arşiv id’leri koşudan koşuya yapışkan (inceleme #8)', () => {
  const ocak = camp({ id: 'x-karne', title: 'Karne Hediyesi', sourceUrl: 'https://e.com/karne', startDate: '2026-01-10', endDate: '2026-02-15' })
  const haziran = camp({ id: 'x-karne', title: 'Karne Hediyesi', sourceUrl: 'https://e.com/karne', startDate: '2026-06-01', endDate: '2026-07-15' })
  it('Ocak id’si bir kez değişir, sonra sabit; Haziran canlı id’sini arşive taşır', () => {
    // 1. koşu: Haziran canlı → Ocak (arşiv) canlı id'yle çakışır, ek alır.
    const r1 = buildArchive({ prev: { archived: [ocak] }, expiredNow: [], live: [haziran], today: '2026-06-20' })
    const ocakId = r1.archived[0].id
    expect(ocakId).toMatch(/^x-karne-[0-9a-f]{6}$/)
    // 2. koşu: Haziran bitti (yeni gelen) — Ocak eki KORUNUR, Haziran düz id'yi alır.
    const r2 = buildArchive({ prev: { campaigns: [haziran], archived: r1.archived }, expiredNow: [], live: [], today: '2026-07-20' })
    const idOf = (l, end) => l.find((c) => c.endDate === end).id
    expect([idOf(r2.archived, '2026-02-15'), idOf(r2.archived, '2026-07-15')]).toEqual([ocakId, 'x-karne'])
    // 3. koşu: değişiklik yok; Ocak budanınca da Haziran id'si sabit.
    const r3 = buildArchive({ prev: { campaigns: [], archived: r2.archived }, expiredNow: [], live: [], today: '2026-07-21' })
    expect(r3.archived.map((c) => c.id)).toEqual(r2.archived.map((c) => c.id))
    const r4 = buildArchive({ prev: { campaigns: [], archived: r3.archived }, expiredNow: [], live: [], today: '2026-08-20' })
    expect(r4.archived.map((c) => c.id)).toEqual(['x-karne'])
  })
  it('aynı baskının tazelenen kaydı eski arşiv id’sini korur', () => {
    const arsiv = { ...ocak, id: 'x-karne-eski' }
    const taze = { ...ocak, reward: '₺500' }
    const { archived } = buildArchive({ prev: { archived: [arsiv] }, expiredNow: [taze], live: [], today: '2026-03-01' })
    expect(archived).toHaveLength(1)
    expect(archived[0]).toMatchObject({ id: 'x-karne-eski', reward: '₺500' })
  })
})

describe('carryForward — URL tek başına kaynak değildir; atlanan kayıt kategoriyi alır (inceleme #6, #7)', () => {
  const today = '2026-11-11'
  it('yeniden kullanılan URL’deki FARKLI kampanya eski ödül/bitişi almaz (HEAD çıktısı)', () => {
    const eski = camp({ title: 'Eski BES Kampanyası', sourceUrl: 'https://e.com/kampanya', endDate: '2026-12-31', reward: 'eski ödül ₺5.000' })
    const yeni = camp({ title: 'Yeni Hayat Kampanyası', sourceUrl: 'https://e.com/kampanya', __enrichFailed: true })
    const { list, carried } = carryForward([yeni], { campaigns: [eski] }, today)
    expect(carried).toBe(0)
    expect(list[0].reward).toBeUndefined()
    expect(list[0].endDate).toBeUndefined()
  })
  it('--no-enrich: önceki yayının detay-otoriter kategorisi taşınır', () => {
    const prev = { campaigns: [camp({ title: 'Arkadaşını Getir', category: 'hayat', product: 'Akıllı Hayat', reward: '₺500 hediye', endDate: '2026-12-31' })] }
    const { list } = carryForward([camp({ title: 'Arkadaşını Getir', category: 'bes', __enrichSkipped: true })], prev, today)
    expect(list[0]).toMatchObject({ category: 'hayat', product: 'Akıllı Hayat' })
  })
})

describe('loadPrevPayload — pendingArchive biçimi', () => {
  it('liste olmayan pendingArchive fırlatır; liste olan kabul edilir', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'prev-pending-'))
    try {
      const p = join(dir, 'campaigns.generated.json')
      await writeFile(p, '{"campaigns":[],"pendingArchive":{}}', 'utf8')
      await expect(loadPrevPayload(p)).rejects.toThrow(/geçersiz biçimde/)
      await writeFile(p, '{"campaigns":[],"pendingArchive":[]}', 'utf8')
      expect(await loadPrevPayload(p)).toEqual({ campaigns: [], pendingArchive: [] })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
