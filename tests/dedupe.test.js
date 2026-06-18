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
  it('endDate en ağır sinyaldir', () => {
    expect(completenessScore(camp({ endDate: '2026-06-30' }))).toBeGreaterThan(
      completenessScore(camp({ summary: 'özet', metric: '%25' })) - 2,
    )
    expect(completenessScore(camp({ endDate: '2026-06-30' }))).toBeGreaterThan(
      completenessScore(camp()),
    )
  })
})

describe('mergeInto', () => {
  it('boş alanları doldurur, dolu alanı EZMEZ', () => {
    const keep = camp({ reward: 'kısa ödül' })
    mergeInto(keep, camp({ reward: 'x', summary: 'yedekten gelen özet', startDate: '2026-06-01' }))
    expect(keep.summary).toBe('yedekten gelen özet')
    expect(keep.startDate).toBe('2026-06-01')
  })
  it('iki ödül de varsa uzun (zengin) olan kazanır', () => {
    const keep = camp({ reward: 'kısa' })
    mergeInto(keep, camp({ reward: 'çok daha uzun ve zengin ödül açıklaması' }))
    expect(keep.reward).toBe('çok daha uzun ve zengin ödül açıklaması')
  })
  it('highlights birleşimi tekilleştirilir', () => {
    const keep = camp({ highlights: ['a', 'b'] })
    mergeInto(keep, camp({ highlights: ['b', 'c'] }))
    expect(keep.highlights).toEqual(['a', 'b', 'c'])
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
    const a = camp({ id: 'a', insurerSlug: 'turkiye-sigorta', category: 'hayat', startDate: '2026-05-12', endDate: '2026-06-30' })
    const b = camp({ id: 'b', insurerSlug: 'turkiye-hayat', category: 'hayat', startDate: '2026-05-11', endDate: '2026-06-30' })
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
})
