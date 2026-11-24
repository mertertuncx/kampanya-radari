import { describe, it, expect } from 'vitest'
import {
  slugify,
  normalizeTitleKey,
  familyOf,
  isCanonicalInsurer,
  completenessScore,
  mergeInto,
  dedupeCampaigns,
  dedupeKey,
  datesOverlap,
  blockCandidates,
  applySemanticMerge,
  labelsConflict,
  periodsIntersect,
  sameEdition,
  endsConflict,
  mergeMembers,
} from '../scripts/dedupe.mjs'

const camp = (over = {}) => ({
  id: 'x',
  insurer: 'Türkiye Hayat ve Emeklilik',
  insurerSlug: 'turkiye-hayat',
  category: 'bes',
  title: 'DijiBES Bonus Kampanyası',
  sourceUrl: 'https://example.com/a.pdf',
  ...over,
})

describe('slugify — Türkçe karakterler', () => {
  it('çğıöşü → cgiosu, boşluk → tire', () => {
    expect(slugify('Çocuğa Özel Şans Kampanyası')).toBe('cocuga-ozel-sans-kampanyasi')
  })
})

describe('normalizeTitleKey', () => {
  it('"Koşulları" eki aynı anahtara iner (belge kopyaları birleşir)', () => {
    expect(normalizeTitleKey('DijiBES Bonus Kampanyası Koşulları')).toBe(
      normalizeTitleKey('DijiBES Bonus Kampanyası'),
    )
  })
  it('ay/yıl gürültüsü anahtara girmez', () => {
    expect(normalizeTitleKey('DijiBES Bonus Kampanyası (Haziran 2026)')).toBe(
      normalizeTitleKey('DijiBES Bonus Kampanyası'),
    )
  })
  it('tüm kelimeler stop-list ise tam slug fallback (yanlış birleşme yok)', () => {
    // "3.500 TL Ek Fayda Kampanyası": tl/ek/fayda/kampanyasi/sayılar → hepsi elenir
    const a = normalizeTitleKey('3.500 TL Ek Fayda Kampanyası')
    const b = normalizeTitleKey('25.000 TL Ek Katkı Kampanyası')
    expect(a).not.toBe(b)
  })
})

describe('familyOf / isCanonicalInsurer', () => {
  it('turkiye-sigorta → turkiye-hayat ailesine eşlenir', () => {
    expect(familyOf('turkiye-sigorta')).toBe('turkiye-hayat')
    expect(familyOf('agesa')).toBe('agesa')
  })
  it('kanoniklik: aile eşlemesindekiler kanonik DEĞİL', () => {
    expect(isCanonicalInsurer('turkiye-sigorta')).toBe(false)
    expect(isCanonicalInsurer('turkiye-hayat')).toBe(true)
  })
})

describe('completenessScore', () => {
  it('endDate en ağır sinyaldir (özet + metrik toplamından ağır)', () => {
    expect(completenessScore(camp({ endDate: '2026-06-30' }))).toBeGreaterThan(
      completenessScore(camp({ summary: 'özet', metric: '%25' })),
    )
    expect(completenessScore(camp({ endDate: '2026-06-30' }))).toBeGreaterThan(
      completenessScore(camp()),
    )
  })
  it('birleşmede tarihli belge, tarihsiz özet+metrikli belgeye karşı BAZ olur', () => {
    const dated = camp({ id: 'a', endDate: '2026-06-30' })
    const rich = camp({ id: 'b', title: 'DijiBES Bonus Koşulları', summary: 'özet', metric: '%25' })
    expect(dedupeCampaigns([rich, dated]).list[0].id).toBe('a')
  })
})

describe('mergeInto', () => {
  it('boş alanları doldurur, dolu alanı EZMEZ', () => {
    const keep = camp({ reward: 'kısa ödül' })
    const out = mergeInto(
      keep,
      camp({ reward: 'x', summary: 'yedekten gelen özet', startDate: '2026-06-01' }),
    )
    expect(out.summary).toBe('yedekten gelen özet')
    expect(out.startDate).toBe('2026-06-01')
    expect(out.reward).toBe('kısa ödül')
  })
  it('iki ödül de varsa uzun (zengin) olan kazanır', () => {
    const out = mergeInto(
      camp({ reward: 'kısa' }),
      camp({ reward: 'çok daha uzun ve zengin ödül açıklaması' }),
    )
    expect(out.reward).toBe('çok daha uzun ve zengin ödül açıklaması')
  })
  it('highlights birleşimi tekilleştirilir', () => {
    const out = mergeInto(camp({ highlights: ['a', 'b'] }), camp({ highlights: ['b', 'c'] }))
    expect(out.highlights).toEqual(['a', 'b', 'c'])
  })
  it('girdileri DEĞİŞTİRMEZ (immutable)', () => {
    const keep = camp({ reward: 'kısa', highlights: ['a'] })
    const drop = camp({ summary: 'özet', highlights: ['b'] })
    const out = mergeInto(keep, drop)
    expect(out).not.toBe(keep)
    expect(keep.summary).toBeUndefined()
    expect(keep.highlights).toEqual(['a'])
  })
})

describe('slugify / normalizeTitleKey — Türkçe büyük harf + ayırt edici sayılar', () => {
  it("noktalı İ birleşen nokta üretmez (büyük/küçük harf aynı anahtar)", () => {
    expect(slugify('İndirim Kampanyası')).toBe('indirim-kampanyasi')
    expect(slugify('BİREYSEL EMEKLİLİK')).toBe('bireysel-emeklilik')
    expect(normalizeTitleKey('İNDİRİM KAMPANYASI')).toBe(normalizeTitleKey('indirim kampanyası'))
  })
  it('slugify kesik uçta tire bırakmaz', () => {
    const s = slugify('a'.repeat(59) + ' bcd')
    expect(s.endsWith('-')).toBe(false)
  })
  it('kampanyayı ayırt eden sayılar anahtarda kalır', () => {
    expect(normalizeTitleKey('1 Ay Bizden')).not.toBe(normalizeTitleKey('3 Ay Bizden'))
    expect(normalizeTitleKey('5.000 TL Hediye')).not.toBe(normalizeTitleKey('10.000 TL Hediye'))
  })
  it('tarih/yıl sayıları gürültü sayılır (belge kopyaları yine birleşir)', () => {
    expect(normalizeTitleKey('DijiBES Bonus 01.06.2026 - 30.06.2026')).toBe(
      normalizeTitleKey('DijiBES Bonus Kampanyası'),
    )
    expect(normalizeTitleKey('DijiBES Bonus 5-30 Haziran 2026')).toBe(
      normalizeTitleKey('DijiBES Bonus'),
    )
  })
  it('60 karakterden sonra ayrışan uzun başlıklar ayrı anahtar alır', () => {
    const prefix = 'Bireysel Emeklilik Sistemi Yeni Katılımcılara Özel Uzun Başlık'
    expect(normalizeTitleKey(`${prefix} Alfa`)).not.toBe(normalizeTitleKey(`${prefix} Beta`))
  })
})

describe('normalizeTitleKey — tarih-gürültüsü kuralı ayırt edici sayıları yutmaz (#8)', () => {
  const differ = (a, b) => expect(normalizeTitleKey(a)).not.toBe(normalizeTitleKey(b))
  const same = (a, b) => expect(normalizeTitleKey(a)).toBe(normalizeTitleKey(b))
  it('ondalık oranlar ayrışır (%1,5 ≠ %2,5)', () => {
    differ('%1,5 Ek Katkı Birikimine', '%2,5 Ek Katkı Birikimine')
    differ('%1.5 Ek Katkı', '%2.5 Ek Katkı')
  })
  it('₺1.900–2.099 tutarları yıl sayılmaz', () => {
    differ("BES'e 2.000 TL Katkı", "BES'e Katkı")
    differ("BES'e 2.000 TL Katkı", "BES'e 2.050 TL Katkı")
    differ('1.900 TL Hediye', '2.050 TL Hediye')
    same('₺2.000 Hediye', '2.000 TL Hediye')
    same('2000 TL Hediye', '2.000 TL Hediye')
  })
  it('ay adından SONRA gelen sayı tarih değildir (Haziran 1 Ay ≠ Haziran 3 Ay)', () => {
    differ('Haziran 1 Ay Bizden', 'Haziran 3 Ay Bizden')
  })
  it('"N+M" ve "N-M Ay" teklifleri ayrışır', () => {
    differ('2+1 Ay Bizden', '3+1 Ay Bizden')
    differ('6+3 Taksit', '3+3 Taksit')
    differ('2-3 Ay Bizden', '4-6 Ay Bizden')
  })
  it('gerçek tarih şekilleri hâlâ gürültüdür', () => {
    same('DijiBES Bonus 2026-06-01', 'DijiBES Bonus')
    same('DijiBES Bonus 15 Haziran', 'DijiBES Bonus')
    same('DijiBES Bonus 5 - 30 Haziran', 'DijiBES Bonus')
    same('DijiBES Bonus 01/06 - 30/06', 'DijiBES Bonus')
    same('DijiBES Bonus 06.2026', 'DijiBES Bonus')
  })
})

describe('baskı (edition) yardımcıları', () => {
  it('labelsConflict: ayrışan ay/yıl etiketi çatışır, etiketsiz başlık çatışmaz', () => {
    const t = (title) => ({ title })
    expect(labelsConflict(t('Bonus (Temmuz 2026)'), t('Bonus (Ağustos 2026)'))).toBe(true)
    expect(labelsConflict(t('Karne 2025'), t('Karne 2026'))).toBe(true)
    expect(labelsConflict(t('Bonus (Temmuz 2026)'), t('Bonus Koşulları'))).toBe(false)
    // "Haziran - Ağustos" aralığı Temmuz'u kapsar
    expect(labelsConflict(t('Yaz (Haziran - Ağustos 2026)'), t('Yaz Koşulları (Temmuz 2026)'))).toBe(false)
  })
  it('periodsIntersect: açık uçlar, toleranssız ardışık aylar, tarihsizde null', () => {
    const jul = { startDate: '2026-07-01', endDate: '2026-07-31' }
    const aug = { startDate: '2026-08-01', endDate: '2026-08-31' }
    expect(periodsIntersect(jul, aug)).toBe(false)
    expect(periodsIntersect({ endDate: '2026-12-31' }, jul)).toBe(true)
    expect(periodsIntersect({}, jul)).toBeNull()
  })
  it('sameEdition / endsConflict', () => {
    const a = { title: 'X', startDate: '2026-07-01', endDate: '2026-09-30' }
    const b = { title: 'X', endDate: '2026-12-31' }
    expect(sameEdition(a, b)).toBe(true)
    expect(endsConflict([a, b])).toBe(true)
    // Yalnız başlangıç farkı (sayfa 06-01, PDF 06-02) dönem çakışması DEĞİLDİR.
    expect(endsConflict([a, { title: 'X', startDate: '2026-07-02', endDate: '2026-09-30' }])).toBe(false)
    expect(endsConflict([a, { title: 'X' }])).toBe(false)
  })
})

describe('dedupeCampaigns — ayrı baskılar birleşmez (#1)', () => {
  const july = camp({
    id: 'jul', insurerSlug: 'garanti-emeklilik', title: 'DijiBES Bonus Kampanyası (Temmuz 2026)',
    sourceUrl: 'https://g.com/temmuz.pdf', startDate: '2026-07-01', endDate: '2026-07-31',
    reward: '₺1.000 bonus + ek ₺500 (uzun, zengin ödül metni)',
  })
  const august = camp({
    id: 'aug', insurerSlug: 'garanti-emeklilik', title: 'DijiBES Bonus Kampanyası (Ağustos 2026)',
    sourceUrl: 'https://g.com/agustos.pdf', startDate: '2026-08-01', endDate: '2026-08-31',
    reward: '₺750 bonus', metric: '₺750',
  })
  it('tarihleri ayrık iki baskı iki kayıt kalır; her biri KENDİ ödülünü taşır', () => {
    const { list, removed } = dedupeCampaigns([july, august])
    expect(removed).toBe(0)
    const byId = Object.fromEntries(list.map((c) => [c.id, c]))
    expect(byId.aug.endDate).toBe('2026-08-31')
    expect(byId.aug.reward).toBe('₺750 bonus')
    expect(byId.jul.endDate).toBe('2026-07-31')
  })
  it('tarihsiz olsalar da ay etiketi ayrışan baskılar birleşmez', () => {
    const undated = { ...august, startDate: undefined, endDate: undefined }
    expect(dedupeCampaigns([july, undated]).list).toHaveLength(2)
  })
  it('uzatılmış kampanya: EN GEÇ bitiş baz olur, eski PDF’in uzun ödülü araya girmez', () => {
    const page = camp({ id: 'page', startDate: '2026-07-01', endDate: '2026-12-31', reward: '₺500' })
    const oldPdf = camp({
      id: 'pdf', title: 'DijiBES Bonus Kampanyası Koşulları', sourceUrl: 'https://example.com/k.pdf',
      startDate: '2026-07-01', endDate: '2026-09-30', reward: 'çok daha uzun eski dönem ödül metni',
      product: 'DijiBES',
    })
    const { list } = dedupeCampaigns([oldPdf, page])
    expect(list).toHaveLength(1)
    expect(list[0].endDate).toBe('2026-12-31')
    expect(list[0].reward).toBe('₺500')
    expect(list[0].product).toBe('DijiBES') // tanımlayıcı alan yine doldurulur
  })
  it('dönem çakışmasında ödül+metrik paketi yalnız bazda yoksa BİRLİKTE alınır', () => {
    const page = camp({ id: 'page', startDate: '2026-07-01', endDate: '2026-12-31' })
    const pdf = camp({
      id: 'pdf', title: 'DijiBES Bonus Koşulları', sourceUrl: 'https://example.com/k.pdf',
      startDate: '2026-07-01', endDate: '2026-09-30', reward: '₺1.000 bonus', metric: '₺1.000',
    })
    const merged = dedupeCampaigns([page, pdf]).list[0]
    expect([merged.reward, merged.metric]).toEqual(['₺1.000 bonus', '₺1.000'])
    const withMetric = dedupeCampaigns([{ ...page, metric: '%10' }, pdf]).list[0]
    expect([withMetric.reward, withMetric.metric]).toEqual([undefined, '%10'])
  })
  it('birden çok baskı varken sinyalsiz belge en güncel baskıya bağlanır ama ŞART taşımaz', () => {
    const floater = camp({
      id: 'doc', insurerSlug: 'garanti-emeklilik', title: 'DijiBES Bonus Kampanyası Koşulları',
      sourceUrl: 'https://g.com/kosullar.pdf', reward: 'çok uzun hangi döneme ait olduğu belirsiz ödül', summary: 'özet',
    })
    const { list } = dedupeCampaigns([floater, july, august])
    expect(list).toHaveLength(2)
    const aug = list.find((c) => c.endDate === '2026-08-31')
    expect(aug.id).toBe('aug')
    expect(aug.reward).toBe('₺750 bonus')
    expect(aug.summary).toBe('özet')
  })
})

describe('dedupeCampaigns', () => {
  it('aynı kampanyanın belge kopyalarını tek kayda indirir + boşlukları doldurur', () => {
    const a = camp({ id: 'a', endDate: '2026-06-30' })
    const b = camp({
      id: 'b',
      title: 'DijiBES Bonus Kampanyası Koşulları',
      sourceUrl: 'https://example.com/kosullar.pdf',
      reward: '2.000 TL bonus',
    })
    const { list, removed } = dedupeCampaigns([a, b])
    expect(removed).toBe(1)
    expect(list).toHaveLength(1)
    expect(list[0].endDate).toBe('2026-06-30') // tarihli kayıt kazandı
    expect(list[0].reward).toBe('2.000 TL bonus') // ödül yedekten dolduruldu
  })
  it('aile ikizleri kanonik şirkete atfedilir (turkiye-sigorta → turkiye-hayat)', () => {
    const ts = camp({
      id: 'ts',
      insurer: 'Türkiye Sigorta',
      insurerSlug: 'turkiye-sigorta',
      endDate: '2026-06-30',
      reward: 'çok zengin ödül metni burada',
    })
    const th = camp({ id: 'th' })
    const { list } = dedupeCampaigns([ts, th])
    expect(list).toHaveLength(1)
    // Daha "dolu" olan TS kopyası olsa bile kanonik şirket kazanır:
    expect(list[0].insurerSlug).toBe('turkiye-hayat')
    // ...ama TS'nin alanları birleşmiş kayda taşınır:
    expect(list[0].endDate).toBe('2026-06-30')
  })
  it('farklı kampanyalar birleşmez', () => {
    const { list } = dedupeCampaigns([
      camp({ id: 'a' }),
      camp({ id: 'b', title: 'Tamamen Farklı Çekiliş Şenliği' }),
    ])
    expect(list).toHaveLength(2)
  })
})

describe('dedupeKey — kararlılık', () => {
  it('belge varyantı ve aile kopyası aynı anahtarı üretir', () => {
    const k1 = dedupeKey(camp())
    const k2 = dedupeKey(
      camp({ insurerSlug: 'turkiye-sigorta', title: 'DijiBES Bonus Kampanyası Koşulları' }),
    )
    expect(k1).toBe(k2)
  })
})

describe('datesOverlap — anlamsal bloklama için tarih örtüşmesi', () => {
  it('örtüşen aralıklar true, ayrık false', () => {
    const a = camp({ startDate: '2026-05-12', endDate: '2026-06-30' })
    const b = camp({ startDate: '2026-05-11', endDate: '2026-06-30' })
    expect(datesOverlap(a, b)).toBe(true)
    const c = camp({ startDate: '2026-08-01', endDate: '2026-09-01' })
    expect(datesOverlap(a, c)).toBe(false)
  })
  it('tolerans dahilinde komşu aralıklar örtüşür', () => {
    const a = camp({ startDate: '2026-05-01', endDate: '2026-05-31' })
    const b = camp({ startDate: '2026-06-03', endDate: '2026-06-30' }) // 3 gün boşluk, tol=5
    expect(datesOverlap(a, b, 5)).toBe(true)
    expect(datesOverlap(a, b, 1)).toBe(false)
  })
  it('en az birinde tarih yoksa false (zayıf eşleşmeye blok açılmaz)', () => {
    const a = camp({ startDate: '2026-05-12', endDate: '2026-06-30' })
    const b = camp({ startDate: undefined, endDate: undefined })
    expect(datesOverlap(a, b)).toBe(false)
  })
})

describe('blockCandidates — aday kümeler (sigortacı-aile + kategori + tarih)', () => {
  it('aynı aile+kategori+örtüşen tarih → tek aday küme', () => {
    const a = camp({ id: 'a', title: 'Bir Taksit Bizden', category: 'hayat', startDate: '2026-05-12', endDate: '2026-06-30' })
    const b = camp({ id: 'b', title: 'Bir Ay Bizden', category: 'hayat', startDate: '2026-05-11', endDate: '2026-06-30' })
    const clusters = blockCandidates([a, b])
    expect(clusters).toHaveLength(1)
    expect(clusters[0]).toHaveLength(2)
  })
  it('farklı kategori → aday değil', () => {
    const a = camp({ id: 'a', category: 'bes', startDate: '2026-05-12', endDate: '2026-06-30' })
    const b = camp({ id: 'b', category: 'hayat', startDate: '2026-05-11', endDate: '2026-06-30' })
    expect(blockCandidates([a, b])).toHaveLength(0)
  })
  it('ayrık tarih → aday değil', () => {
    const a = camp({ id: 'a', category: 'hayat', startDate: '2026-01-01', endDate: '2026-02-01' })
    const b = camp({ id: 'b', category: 'hayat', startDate: '2026-08-01', endDate: '2026-09-01' })
    expect(blockCandidates([a, b])).toHaveLength(0)
  })
  it('Türkiye Sigorta + Türkiye Hayat aynı aile → birlikte bloklanır', () => {
    // Farklı başlık: AYNI anahtarlı ikizler zaten başlık-dedupe'ta birleşir.
    const a = camp({ id: 'a', title: 'Bir Taksit Bizden', insurerSlug: 'turkiye-sigorta', category: 'hayat', startDate: '2026-05-12', endDate: '2026-06-30' })
    const b = camp({ id: 'b', title: 'Bir Ay Bizden', insurerSlug: 'turkiye-hayat', category: 'hayat', startDate: '2026-05-11', endDate: '2026-06-30' })
    expect(blockCandidates([a, b])).toHaveLength(1)
  })
})

describe('applySemanticMerge — onaylanan aynı-grupları birleştir', () => {
  const bankRec = camp({
    id: 'vb', title: 'Bir Taksit Bizden Prim İadeli Hayat Sigortası Kampanyası',
    category: 'hayat', type: 'indirim', sourceName: 'vakifbank.com.tr',
    startDate: '2026-05-12', endDate: '2026-06-30', product: 'Prim İadeli Hayat Sigortası',
    reward: 'Bir aylık prim tutarı Türkiye Hayat Emeklilik tarafından karşılanacaktır',
  })
  const ownRec = camp({
    id: 'th', title: 'Bir Ay Bizden Kampanyası', category: 'hayat', type: 'hediye',
    sourceName: 'turkiyehayatemeklilik.com.tr', startDate: '2026-05-11', endDate: '2026-06-30',
    reward: 'Bir aylık prim ödemesi hediye',
  })

  it('iki kayıt tek karta birleşir; KENDİ-SAYFA (banka değil) kayıt baz alınır', () => {
    const { list, removed } = applySemanticMerge([bankRec, ownRec], [[bankRec, ownRec]])
    expect(removed).toBe(1)
    expect(list).toHaveLength(1)
    // resmî ad (kendi sayfası) hayatta kalır
    expect(list[0].title).toBe('Bir Ay Bizden Kampanyası')
    expect(list[0].sourceName).toBe('turkiyehayatemeklilik.com.tr')
    // boş alan banka kaydından doldurulur (gap-fill, ezilmeden)
    expect(list[0].product).toBe('Prim İadeli Hayat Sigortası')
  })
  it('grup yoksa/tek elemanlıysa liste değişmez', () => {
    const r = applySemanticMerge([bankRec, ownRec], [[ownRec]])
    expect(r.removed).toBe(0)
    expect(r.list).toHaveLength(2)
  })
  it('çakışan gruplar ([A,B],[B,C]) tek bileşende birleşir; A alanları kaybolmaz', () => {
    const a = camp({ id: 'a', title: 'A', metric: '%10', sourceName: 'vakifbank.com.tr' })
    const b = camp({ id: 'b', title: 'B', summary: 'B özeti', sourceName: 'teb.com.tr' })
    const c = camp({ id: 'c', title: 'C', endDate: '2026-06-30' })
    const r = applySemanticMerge([a, b, c], [[a, b], [b, c]])
    expect(r.removed).toBe(2)
    expect(r.list).toHaveLength(1)
    expect(r.list[0].metric).toBe('%10')
    expect(r.list[0].summary).toBe('B özeti')
  })
  it('girdi kayıtlarını değiştirmez', () => {
    const own = { ...ownRec }
    applySemanticMerge([bankRec, own], [[bankRec, own]])
    expect(own.product).toBeUndefined()
  })
})

// ---- 2. tur (inceleme bulguları) --------------------------------------------

const g = (over) => camp({ insurerSlug: 'garanti-emeklilik', insurer: 'Garanti BBVA Emeklilik', ...over })
const brief = (c) => ({ title: c.title, startDate: c.startDate, endDate: c.endDate, reward: c.reward, metric: c.metric })

describe('dedupeCampaigns — tarihsiz/yalnız-başlangıçlı zengin sayfa bitişi YUTMAZ (inceleme #1, regresyon)', () => {
  const page = g({
    id: 'page', title: 'BES Kampanyası', sourceUrl: 'https://g.com/a', startDate: '2026-06-01',
    reward: 'İlk prim ₺2.500 hediye, ikinci yıl ek ₺1.000 bonus ve çekiliş hakkı (uzun ödül metni)',
    summary: 's', metric: '₺2.500', product: 'p', action: 'a', name: 'n',
  })
  const pdf = g({
    id: 'pdf', title: 'BES Kampanyası Koşulları', sourceUrl: 'https://g.com/a.pdf',
    startDate: '2026-06-02', endDate: '2026-09-30', reward: '₺2.500',
  })
  it('HEAD çıktısı korunur: sayfa kimliği + uzun ödül, PDF’in bitişi DOLDURULUR', () => {
    const { list } = dedupeCampaigns([page, pdf])
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: 'page', startDate: '2026-06-01', endDate: '2026-09-30', reward: page.reward })
  })
  it('girdi sırası sonucu değiştirmez', () => {
    expect(dedupeCampaigns([pdf, page]).list).toEqual(dedupeCampaigns([page, pdf]).list)
  })
  it('başlangıçlar eşitken de aynı (HEAD) çıktı', () => {
    const same = dedupeCampaigns([page, { ...pdf, startDate: '2026-06-01' }]).list
    expect(same).toHaveLength(1)
    expect(same[0].endDate).toBe('2026-09-30')
  })
})

describe('dedupeCampaigns — yalnız-başlangıçlı belge sonraki baskıya bağlanmaz (inceleme #1 B)', () => {
  const july = g({ id: 'jul', title: 'DijiBES Bonus (Temmuz 2026)', sourceUrl: 'https://g.com/t', startDate: '2026-07-01', endDate: '2026-07-31', reward: 'temmuz ödülü' })
  const august = g({ id: 'aug', title: 'DijiBES Bonus (Ağustos 2026)', sourceUrl: 'https://g.com/a', startDate: '2026-08-01', endDate: '2026-08-31', reward: '₺750 bonus', metric: '₺750' })
  const julyTerms = g({
    id: 'k', title: 'DijiBES Bonus Koşulları', sourceUrl: 'https://g.com/k', startDate: '2026-07-01',
    reward: 'temmuz koşul ödülü '.repeat(10), summary: 'Temmuz koşulları', metric: '₺1.000', product: 'p', action: 'a',
  })
  it('Ağustos kartı KENDİ kimliği/ödülü/metriği/bitişiyle kalır; koşullar Temmuz’a (başlangıcını içeren baskı) gider', () => {
    const { list } = dedupeCampaigns([july, august, julyTerms])
    expect(list).toHaveLength(2)
    const aug = list.find((c) => c.id === 'aug')
    expect(brief(aug)).toEqual(brief(august))
    expect(aug.summary).toBeUndefined()
    const jul = list.find((c) => c.id !== 'aug')
    expect([jul.endDate, jul.metric]).toEqual(['2026-07-31', '₺1.000'])
  })
  it('tüm baskılar bittikten SONRA başlayan sayfa yeni baskıdır (canlı kart kaybolmaz)', () => {
    const sept = g({ id: 'sep', title: 'DijiBES Bonus Kampanyası', sourceUrl: 'https://g.com/s', startDate: '2026-09-01', summary: 'eylül' })
    const { list } = dedupeCampaigns([july, august, sept])
    expect(list.map((c) => c.id).sort()).toEqual(['aug', 'jul', 'sep'])
  })
  it('tek baskı varsa yalnız-başlangıçlı belge ona tam üye olarak katılır', () => {
    const { list } = dedupeCampaigns([august, { ...julyTerms, startDate: '2026-08-01' }])
    expect(list).toHaveLength(1)
    expect(list[0].endDate).toBe('2026-08-31')
  })
})

describe('dedupeCampaigns — gerçek geçmiş baskılar (git geçmişindeki Garanti Haziran/Temmuz)', () => {
  const real = [
    ['DijiBES Bonus Kampanyası (Haziran 2026)', '2026-06-15', '2026-06-30'],
    ['DijiBES Bonus Kampanyası (Temmuz 2026)', '2026-07-01', '2026-07-31'],
    ['BES Miles&Smiles Mil Kampanyası (Haziran 2026)', '2026-06-01', '2026-06-30'],
    ['BES Miles&Smiles Mil Kampanyası (Temmuz 2026)', '2026-07-01', '2026-07-31'],
    ['BES ve Çocuklara BES Kampanyası (Haziran - Temmuz 2026)', '2026-06-15', '2026-07-31'],
  ].map(([title, startDate, endDate], i) => g({ id: `r${i}`, title, startDate, endDate, sourceUrl: `https://g.com/${i}.pdf` }))
  it('aynı anahtarlı aylık baskılar birleşmez; anahtarlar değişmez', () => {
    const { list, removed } = dedupeCampaigns(real)
    expect(removed).toBe(0)
    expect(list.map((c) => c.id).sort()).toEqual(real.map((c) => c.id).sort())
    for (const c of list) expect(c.endDate).toBe(real.find((r) => r.id === c.id).endDate)
    expect(real.map(dedupeKey)).toEqual([
      'garanti-emeklilik|dijibes bonus', 'garanti-emeklilik|dijibes bonus',
      'garanti-emeklilik|bes miles smiles mil', 'garanti-emeklilik|bes miles smiles mil',
      'garanti-emeklilik|bes cocuklara bes',
    ])
  })
})

describe('sameEdition — tam tarihliyse tarihler karar verir; etiket aralıkları (inceleme #2)', () => {
  const a = (over) => camp({ insurerSlug: 'anadolu-hayat', ...over })
  it('aynı dönemli "Yılbaşı 2026" ve "Koşulları (Aralık 2025)" tek kayıt (HEAD çıktısı)', () => {
    const { list } = dedupeCampaigns([
      a({ id: 'y', title: 'Yılbaşı BES Kampanyası 2026', sourceUrl: 'https://a/1', startDate: '2025-12-15', endDate: '2026-01-31', reward: '₺1.000' }),
      a({ id: 'k', title: 'Yılbaşı BES Kampanyası Koşulları (Aralık 2025)', sourceUrl: 'https://a/1.pdf', startDate: '2025-12-15', endDate: '2026-01-31', summary: 'koşul' }),
    ])
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ reward: '₺1.000', summary: 'koşul' })
  })
  it('"1 Ocak - 31 Mart" aralığı açılır: "Şubat Koşulları" aynı kampanyadır', () => {
    const t = (title) => ({ title })
    expect(labelsConflict(t('BES 1 Ocak - 31 Mart 2026'), t('BES Şubat Koşulları'))).toBe(false)
    expect(labelsConflict(t('BES Ocak 2026 - Mart 2026'), t('BES Şubat'))).toBe(false)
    expect(labelsConflict(t('Karne (1 Haziran – 30 Haziran 2026)'), t('Karne Temmuz'))).toBe(true)
    const { list } = dedupeCampaigns([
      camp({ id: 'q', title: 'BES Kampanyası 1 Ocak - 31 Mart 2026', startDate: '2026-01-01', endDate: '2026-03-31', reward: 'r1' }),
      camp({ id: 's', title: 'BES Kampanyası Şubat Koşulları', sourceUrl: 'https://example.com/k', summary: 'koşul' }),
    ])
    expect(list).toHaveLength(1)
  })
  it('tam tarihli DEĞİLSE etiket hâlâ ayırır (yalnız bitişli Temmuz/Ağustos)', () => {
    const jul = { title: 'Bonus (Temmuz 2026)', endDate: '2026-07-31' }
    const aug = { title: 'Bonus (Ağustos 2026)', endDate: '2026-08-31' }
    expect(sameEdition(jul, aug)).toBe(false)
    expect(sameEdition({ ...jul, startDate: '2026-07-01' }, { ...aug, startDate: '2026-08-01' })).toBe(false)
  })
})

describe('dedupeCampaigns — kanonik kimlik, en geç dönem (inceleme #9)', () => {
  it('Türkiye Hayat kimliği korunur; uzatılmış TS ikizinin bitişi + ödülü alınır', () => {
    const th = camp({ id: 'th', title: 'Bir Ay Bizden', startDate: '2026-06-01', endDate: '2026-09-30', reward: 'th ödülü' })
    const ts = camp({ id: 'ts', insurerSlug: 'turkiye-sigorta', title: 'Bir Ay Bizden', sourceUrl: 'https://ts/1', startDate: '2026-06-01', endDate: '2026-12-31', reward: 'ts ödülü' })
    const [m] = dedupeCampaigns([th, ts]).list
    expect(m).toMatchObject({ id: 'th', insurerSlug: 'turkiye-hayat', endDate: '2026-12-31', reward: 'ts ödülü' })
  })
  it('mergeMembers: bitişler çakışmıyorsa mergeInto ile aynı (HEAD)', () => {
    const a = camp({ reward: 'kısa', endDate: '2026-06-30' })
    const b = camp({ reward: 'daha uzun ödül', summary: 's' })
    expect(mergeMembers([a, b])).toEqual(mergeInto(a, b))
  })
  it('eşit bitişli kümeleme girdi sırasından bağımsızdır', () => {
    const d1 = camp({ id: 'd1', title: 'Katkı Bonus Kampanyası', sourceUrl: 'https://e/4', endDate: '2026-07-31', reward: 'A' })
    const d2 = camp({ id: 'd2', title: 'Katkı Bonus (Temmuz)', sourceUrl: 'https://e/5', endDate: '2026-07-31', reward: 'B' })
    const d3 = camp({ id: 'd3', title: 'Katkı Bonus (Ağustos)', sourceUrl: 'https://e/6', endDate: '2026-07-31', reward: 'C' })
    const ids = (l) => dedupeCampaigns(l).list.map((c) => c.id).sort()
    expect(ids([d2, d3, d1])).toEqual(ids([d1, d2, d3]))
    expect(ids([d3, d1, d2])).toEqual(ids([d1, d2, d3]))
  })
})

describe('anlamsal geçiş ayrı baskıları yeniden birleştirmez (inceleme #3)', () => {
  const jul = g({ id: 'jul', title: 'DijiBES Bonus Kampanyası (Temmuz 2026)', startDate: '2026-07-01', endDate: '2026-07-31', reward: '₺1.000' })
  const aug = g({ id: 'aug', title: 'DijiBES Bonus Kampanyası (Ağustos 2026)', sourceUrl: 'https://g.com/a', startDate: '2026-08-01', endDate: '2026-08-31', reward: '₺750' })
  it('aynı dedupeKey’li baskılar (5 gün tolerans içinde olsa da) aday kümesine girmez', () => {
    expect(blockCandidates([jul, aug])).toEqual([])
  })
  it('farklı başlıklı ama dönemi ayrık (tam tarihli) ikili aday değil', () => {
    const other = g({ id: 'o', title: 'Dijital BES Hoş Geldin', sourceUrl: 'https://g.com/o', startDate: '2026-08-03', endDate: '2026-08-31' })
    expect(blockCandidates([jul, other])).toEqual([])
  })
  it('LLM ayrı baskıları içeren bir grubu "aynı" dese de birleşmez', () => {
    const bridge = g({ id: 'b', title: 'Dijital BES Bonusu', sourceUrl: 'https://g.com/b', startDate: '2026-07-01', endDate: '2026-08-31' })
    const r = applySemanticMerge([jul, aug, bridge], [[jul, aug, bridge]])
    expect(r.removed).toBe(0)
    expect(r.list).toEqual([jul, aug, bridge])
  })
  it('aynı baskının uzatılmış kopyası: kendi-sayfa kimliği + EN GEÇ dönem', () => {
    const bank = camp({ id: 'vb', title: 'Bir Taksit Bizden', sourceName: 'vakifbank.com.tr', sourceUrl: 'https://vb/1', startDate: '2026-05-12', endDate: '2026-08-31', reward: 'banka ödülü' })
    const own = camp({ id: 'th', title: 'Bir Ay Bizden', sourceName: 'turkiyehayatemeklilik.com.tr', startDate: '2026-05-11', endDate: '2026-06-30', reward: 'kendi ödülü' })
    const [m] = applySemanticMerge([bank, own], [[bank, own]]).list
    expect(m).toMatchObject({ id: 'th', endDate: '2026-08-31', startDate: '2026-05-12', reward: 'banka ödülü' })
  })
})

describe('normalizeTitleKey — kalan #8 uç durumları', () => {
  const differ = (a, b) => expect(normalizeTitleKey(a)).not.toBe(normalizeTitleKey(b))
  const same = (a, b) => expect(normalizeTitleKey(a)).toBe(normalizeTitleKey(b))
  it('noktalı ondalık (yüzdesiz) tarih sayılmaz: 1.5 kat ≠ 2.5 kat, 1.5 = 1,5', () => {
    differ('1.5 kat bonus', '2.5 kat bonus')
    same('1.5 kat bonus', '1,5 kat bonus')
  })
  it('birim önündeki 19xx/20xx tutardır, yıl değil', () => {
    differ('BES 2000 Mil', 'BES 2026 Mil')
    differ('BES 2026 Mil', 'BES Mil')
    differ('1999 BolPuan Hediye', '2001 BolPuan Hediye')
  })
  it('gerçek tarihler/yıllar hâlâ gürültü', () => {
    same('DijiBES Bonus 01.06.2026', 'DijiBES Bonus')
    same('DijiBES Bonus 1.6.2026', 'DijiBES Bonus')
    same('DijiBES Bonus 15.06', 'DijiBES Bonus')
    same('BES Miles&Smiles Mil Kampanyası (Temmuz 2026)', 'BES Miles&Smiles Mil Kampanyası')
  })
})

describe('dedupeCampaigns — ay etiketi tarihli döneme karşı kanıttır (kontrol S1–S3)', () => {
  const g = {
    insurer: 'Garanti BBVA Emeklilik',
    insurerSlug: 'garanti-emeklilik',
    category: 'bes',
    sourceName: 'garantibbvaemeklilik.com.tr',
  }
  const titlesWith = (list, reward) => list.filter((c) => c.reward === reward)
  it('S1: etiketli, yalnız başlangıçlı Temmuz koşulları Ağustos kartına KARIŞMAZ', () => {
    const julPdf = { ...g, id: 'j', title: 'DijiBES Bonus Kampanyası (Temmuz 2026)', sourceUrl: 'https://g.com/t.pdf', startDate: '2026-07-01', endDate: '2026-07-31', reward: 'İlk katkıya ₺1.000 bonus' }
    const julKos = { ...g, id: 'jk', title: 'DijiBES Bonus Kampanyası Koşulları (Temmuz 2026)', sourceUrl: 'https://g.com/tk.pdf', startDate: '2026-07-01', reward: 'Temmuz: ilk katkıya ₺1.000 bonus, 12 ay düzenli ödeyene ek ₺500' }
    const aug = { ...g, id: 'a', title: 'DijiBES Bonus Kampanyası', sourceUrl: 'https://g.com/d', startDate: '2026-08-01', endDate: '2026-08-31', reward: 'İlk katkıya ₺750 bonus', metric: '₺750' }
    const { list } = dedupeCampaigns([julPdf, julKos, aug])
    const august = list.find((c) => c.endDate === '2026-08-31')
    expect(august.reward).toBe('İlk katkıya ₺750 bonus')
    expect(titlesWith(list, 'İlk katkıya ₺750 bonus')).toHaveLength(1)
  })
  it('S3: etiketli yalnız-bitişli Ağustos, tarihli etiketsiz Temmuz ile birleşmez', () => {
    const augEnd = { ...g, id: 'ae', title: 'DijiBES Bonus Kampanyası (Ağustos 2026)', sourceUrl: 'https://g.com/ag', endDate: '2026-08-31', summary: 'Ağustos' }
    const julUnl = { ...g, id: 'ju', title: 'DijiBES Bonus Kampanyası', sourceUrl: 'https://g.com/d', startDate: '2026-07-01', endDate: '2026-07-31', reward: 'Temmuz: ₺1.000 bonus', metric: '₺1.000' }
    const { list } = dedupeCampaigns([augEnd, julUnl])
    expect(list).toHaveLength(2)
    expect(list.find((c) => c.endDate === '2026-08-31').reward).toBeUndefined()
  })
})
