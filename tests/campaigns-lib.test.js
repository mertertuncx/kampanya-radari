import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import {
  daysLeft,
  isCurrent,
  sortByStart,
  searchCampaigns,
  filterByType,
  typesOf,
  endingSoonCount,
  durationProgress,
  isNew,
  isExpired,
  isUpcoming,
  partitionByExpiry,
  mergeArchive,
  dataAgeDays,
  formatDate,
  foldForSearch,
  formatTRY,
} from '../src/lib/campaigns.js'

// Saat-dilimi taşınabilirliği: "now" değerleri MUTLAK an olarak verilir —
// İstanbul'da gün ortası (12:00 TR = 09:00Z). Eskiden `new Date('…T12:00:00')`
// YEREL gün ortasıydı: UTC-10'da (Honolulu) 22:00Z = ertesi gün 01:00 TR olup
// tüm TR-takvim beklentilerini bir gün kaydırıyordu.
const NOON = (d) => new Date(`${d}T09:00:00Z`)

const camp = (over = {}) => ({
  id: 'x',
  insurer: 'Test',
  insurerSlug: 'test',
  category: 'bes',
  title: 'Test Kampanyası',
  sourceUrl: 'https://example.com/k',
  sourceName: 'example.com',
  ...over,
})

describe('isCurrent — bitiş günü dahil (iki tarihli)', () => {
  const c = camp({ startDate: '2026-06-01', endDate: '2026-06-30' })
  it('aralık içinde aktif', () => {
    expect(isCurrent(c, NOON('2026-06-15'))).toBe(true)
  })
  it('bitiş gününün kendisi hâlâ aktif (gün sonuna dek)', () => {
    expect(isCurrent(c, NOON('2026-06-30'))).toBe(true)
  })
  it('bitişten sonraki gün pasif', () => {
    expect(isCurrent(c, NOON('2026-07-01'))).toBe(false)
  })
  it('başlangıçtan önce pasif', () => {
    expect(isCurrent(c, NOON('2026-05-31'))).toBe(false)
  })
})

describe('daysLeft — takvim günü farkı (TR)', () => {
  const c = camp({ endDate: '2026-06-30' })
  it('iki gün önce: 2', () => {
    expect(daysLeft(c, NOON('2026-06-28'))).toBe(2)
  })
  it('bitiş günü: 0 ("son gün")', () => {
    expect(daysLeft(c, NOON('2026-06-30'))).toBe(0)
  })
  it('süresi geçmişte negatif', () => {
    expect(daysLeft(c, NOON('2026-07-05'))).toBe(-5)
  })
})

describe('isCurrent / isExpired / isUpcoming', () => {
  it('tarihsiz → güncel', () => {
    expect(isCurrent(camp(), NOON('2026-06-15'))).toBe(true)
  })
  it('süresi dolmuş → güncel değil', () => {
    const c = camp({ startDate: '2026-01-01', endDate: '2026-02-01' })
    expect(isCurrent(c, NOON('2026-06-15'))).toBe(false)
  })
  it('YALNIZ bitişi olan ve bitişi geçmiş → süresi dolmuş (eskiden "Güncel")', () => {
    const c = camp({ endDate: '2026-09-30' })
    expect(isExpired(c, NOON('2026-11-11'))).toBe(true)
    expect(isCurrent(c, NOON('2026-11-11'))).toBe(false)
  })
  it('henüz başlamamış → yaklaşan; süresi DOLMUŞ değil', () => {
    const c = camp({ startDate: '2026-12-01', endDate: '2026-12-31' })
    expect(isUpcoming(c, NOON('2026-11-11'))).toBe(true)
    expect(isExpired(c, NOON('2026-11-11'))).toBe(false)
    expect(isCurrent(c, NOON('2026-11-11'))).toBe(false)
  })
  it('İstanbul günü sınırları: başlangıç günü 00:30 TR aktif, bitiş günü 23:30 TR aktif', () => {
    const c = camp({ startDate: '2026-07-01', endDate: '2026-07-31' })
    // 2026-07-01 00:30 TR = 2026-06-30 21:30Z
    expect(isCurrent(c, new Date('2026-06-30T21:30:00Z'))).toBe(true)
    // 2026-07-31 23:30 TR = 2026-07-31 20:30Z
    expect(isCurrent(c, new Date('2026-07-31T20:30:00Z'))).toBe(true)
    // 2026-08-01 00:30 TR = 2026-07-31 21:30Z
    expect(isExpired(c, new Date('2026-07-31T21:30:00Z'))).toBe(true)
  })
})

describe('partitionByExpiry / mergeArchive / dataAgeDays', () => {
  const now = NOON('2026-11-11')
  const live = camp({ id: 'a', endDate: '2026-12-31' })
  const dateless = camp({ id: 'b' })
  const expired = camp({ id: 'c', endDate: '2026-07-31' })
  const upcoming = camp({ id: 'd', startDate: '2026-12-01', endDate: '2026-12-31' })
  it('süresi dolanlar ayrılır; yaklaşan ve tarihsiz canlıda kalır', () => {
    const p = partitionByExpiry([live, dateless, expired, upcoming], now)
    expect(p.live.map((c) => c.id)).toEqual(['a', 'b', 'd'])
    expect(p.expired.map((c) => c.id)).toEqual(['c'])
  })
  it('mergeArchive id’ye göre tekil, bitiş azalan', () => {
    const old = camp({ id: 'z', endDate: '2026-05-01' })
    const out = mergeArchive([old, expired], [expired])
    expect(out.map((c) => c.id)).toEqual(['c', 'z'])
  })
  it('dataAgeDays', () => {
    expect(dataAgeDays('2026-11-01T00:00:00Z', new Date('2026-11-11T12:00:00Z'))).toBe(10)
    expect(dataAgeDays(null)).toBeNull()
  })
  // Yaş = TR takvim günü farkı (sabit UTC+3), geçen 24 sa blok sayısı DEĞİL.
  it('dataAgeDays: sosyal derleme 28 Haz 16:04Z (19:04 TR) → 11 Kas’ta 136 gün (blok sayımı 135)', () => {
    expect(dataAgeDays('2026-06-28T16:04:02.800Z', new Date('2026-11-11T09:00:00Z'))).toBe(136)
  })
  it('dataAgeDays: TR gece yarısı (21:00Z) sınırı — 20:59Z vs 21:01Z', () => {
    const gen = '2026-11-10T12:00:00Z' // 10 Kas 15:00 TR
    expect(dataAgeDays(gen, new Date('2026-11-10T20:59:00Z'))).toBe(0) // 10 Kas 23:59 TR
    expect(dataAgeDays(gen, new Date('2026-11-10T21:01:00Z'))).toBe(1) // 11 Kas 00:01 TR
    // Derleme TR gece yarısından hemen ÖNCE / SONRA: 2 dk fark, bir takvim günü fark
    const now = new Date('2026-11-13T09:00:00Z') // 13 Kas TR
    expect(dataAgeDays('2026-11-09T20:59:00Z', now)).toBe(4) // 9 Kas 23:59 TR
    expect(dataAgeDays('2026-11-09T21:01:00Z', now)).toBe(3) // 10 Kas 00:01 TR
  })
  it('dataAgeDays: aynı TR günü 0; 2 dk sonra gece yarısını geçen 1 (blok sayımı 0 derdi)', () => {
    expect(dataAgeDays('2026-11-10T20:58:00Z', new Date('2026-11-10T20:59:59Z'))).toBe(0)
    expect(dataAgeDays('2026-11-10T20:58:00Z', new Date('2026-11-10T21:00:00Z'))).toBe(1)
  })
  it('dataAgeDays: tarih-yalnız (TR günü) girdi, gelecek tarih → 0, bozuk → null', () => {
    expect(dataAgeDays('2026-11-01', new Date('2026-11-10T21:30:00Z'))).toBe(10) // 11 Kas TR
    expect(dataAgeDays('2026-12-01T00:00:00Z', new Date('2026-11-11T09:00:00Z'))).toBe(0)
    expect(dataAgeDays('bozuk', new Date('2026-11-11T09:00:00Z'))).toBeNull()
    expect(dataAgeDays('2026-11-01T00:00:00Z', new Date(Number.NaN))).toBeNull()
  })
})

describe('formatDate / foldForSearch', () => {
  it('gün girdisi TR gününde biçimlenir; geçersizde boş', () => {
    expect(formatDate('2026-07-31')).toBe('31 Tem 2026')
    // 2026-07-31 22:30Z = 1 Ağustos 01:30 TR
    expect(formatDate('2026-07-31T22:30:00Z')).toBe('01 Ağu 2026')
    expect(formatDate('bozuk')).toBe('')
  })
  it('ASCII / büyük harf sorgular Türkçe metni bulur', () => {
    const list = [camp({ insurer: 'Türkiye Hayat', reward: 'Güvence hediyesi' })]
    for (const q of ['turkiye', 'TURKIYE', 'TÜRKİYE', 'guvence', 'GÜVENCE']) {
      expect(searchCampaigns(list, q)).toHaveLength(1)
    }
    expect(foldForSearch('İş Bankası')).toBe('is bankasi')
  })
})

describe('sortByStart — en son başlatılan üstte', () => {
  const may = camp({ id: 'may', startDate: '2026-05-04', endDate: '2026-08-20' })
  const jun = camp({ id: 'jun', startDate: '2026-06-01', endDate: '2026-08-20' })
  const jan = camp({ id: 'jan', startDate: '2026-01-01', endDate: '2026-08-20' })
  const dateless = camp({ id: 'dateless' })
  it('startDate azalan sırada; tarihsizler en sona', () => {
    const ids = sortByStart([jan, dateless, jun, may]).map((c) => c.id)
    expect(ids).toEqual(['jun', 'may', 'jan', 'dateless'])
  })
  it('girdiyi değiştirmez (immutable)', () => {
    const input = [jan, jun]
    sortByStart(input)
    expect(input.map((c) => c.id)).toEqual(['jan', 'jun'])
  })
})

describe('searchCampaigns — Türkçe büyük/küçük harf', () => {
  const list = [camp({ reward: '2.500 TL indirim fırsatı' }), camp({ id: 'y', title: 'Başka' })]
  it("'İNDİRİM' sorgusu (noktalı İ) 'indirim' ödülünü bulur", () => {
    expect(searchCampaigns(list, 'İNDİRİM')).toHaveLength(1)
  })
  it('boş sorgu kopya döndürür', () => {
    const out = searchCampaigns(list, '  ')
    expect(out).toHaveLength(2)
    expect(out).not.toBe(list)
  })
})

describe('typesOf / filterByType', () => {
  const list = [
    camp({ type: 'hediye' }),
    camp({ id: 'b', type: 'cekilis' }),
    camp({ id: 'c', type: 'cekilis' }),
    camp({ id: 'd', type: 'diger' }),
    camp({ id: 'e' }),
  ]
  it("'diger' ve boş tür listelenmez; sıra TYPE_LABELS sırasıdır", () => {
    expect(typesOf(list).map((t) => t.id)).toEqual(['cekilis', 'hediye'])
  })
  it('türe göre filtre', () => {
    expect(filterByType(list, 'cekilis')).toHaveLength(2)
    expect(filterByType(list, 'all')).toHaveLength(5)
  })
})

describe('endingSoonCount', () => {
  const now = NOON('2026-06-15')
  it('14 gün içinde biten AKTİF kampanyaları sayar; dolmuş/tarihsiz saymaz', () => {
    const list = [
      camp({ startDate: '2026-06-01', endDate: '2026-06-20' }), // 5 gün — sayılır
      camp({ id: 'b', startDate: '2026-06-01', endDate: '2026-08-01' }), // uzak
      camp({ id: 'c' }), // tarihsiz
      camp({ id: 'd', startDate: '2026-01-01', endDate: '2026-02-01' }), // dolmuş
    ]
    expect(endingSoonCount(list, 14, now)).toBe(1)
  })
})

describe('durationProgress', () => {
  it('tarihsizde null', () => {
    expect(durationProgress(camp(), NOON('2026-06-15'))).toBeNull()
  })
  it('ters aralıkta (toplam <= 0) null', () => {
    const c = camp({ startDate: '2026-07-01', endDate: '2026-06-01' })
    expect(durationProgress(c, NOON('2026-06-15'))).toBeNull()
  })
  it('orta noktada ~%50 ve kalan gün daysLeft ile tutarlı', () => {
    const c = camp({ startDate: '2026-06-01', endDate: '2026-06-29' })
    const p = durationProgress(c, NOON('2026-06-15'))
    expect(p.pct).toBeGreaterThanOrEqual(45)
    expect(p.pct).toBeLessThanOrEqual(55)
    expect(p.remainingDays).toBe(daysLeft(c, NOON('2026-06-15')))
  })
})

describe('isNew — startDate son 7 günde mi (firstSeen ARTIK etkilemez)', () => {
  const now = NOON('2026-06-15')
  it('3 gün önce başlayan yeni', () => {
    expect(isNew(camp({ startDate: '2026-06-12' }), 7, now)).toBe(true)
  })
  it('tam 7 gün önce başlayan hâlâ yeni (sınır dahil)', () => {
    expect(isNew(camp({ startDate: '2026-06-08' }), 7, now)).toBe(true)
  })
  it('10 gün önce başlayan yeni değil (varsayılan 7 gün)', () => {
    expect(isNew(camp({ startDate: '2026-06-05' }), 7, now)).toBe(false)
  })
  it('gelecekte başlayacak yeni değil (henüz başlamadı)', () => {
    expect(isNew(camp({ startDate: '2026-06-20' }), 7, now)).toBe(false)
  })
  it('startDate YOKSA yeni değil (tarihsiz "Güncel" rozet almaz)', () => {
    expect(isNew(camp(), 7, now)).toBe(false)
  })
  it('firstSeen ARTIK rozeti etkilemez — yalnız startDate sayılır', () => {
    // eski kampanya radara yeni eklendi (firstSeen yeni) ama startDate eski → YENİ DEĞİL
    expect(isNew(camp({ startDate: '2026-01-01', firstSeen: '2026-06-13' }), 7, now)).toBe(false)
    // tarihsiz ama firstSeen yeni → YENİ DEĞİL (eski davranışta true idi)
    expect(isNew(camp({ firstSeen: '2026-06-13' }), 7, now)).toBe(false)
  })
})

describe('saat dilimi taşınabilirliği — UTC-10 (Honolulu) çalıştırıcıda da aynı TR günü (#66)', () => {
  let prevTz
  beforeAll(() => {
    prevTz = process.env.TZ
    process.env.TZ = 'Pacific/Honolulu'
  })
  afterAll(() => {
    if (prevTz === undefined) delete process.env.TZ
    else process.env.TZ = prevTz
  })
  it('NOON(d) her saat diliminde İstanbul’da d günüdür', () => {
    expect(new Date().getTimezoneOffset()).toBe(600) // gerçekten UTC-10'dayız
    const c = camp({ startDate: '2026-06-01', endDate: '2026-06-30' })
    expect(isCurrent(c, NOON('2026-06-30'))).toBe(true)
    expect(isCurrent(c, NOON('2026-05-31'))).toBe(false)
    expect(daysLeft(c, NOON('2026-06-28'))).toBe(2)
    expect(daysLeft(c, NOON('2026-06-30'))).toBe(0)
    expect(isNew(camp({ startDate: '2026-06-08' }), 7, NOON('2026-06-15'))).toBe(true)
  })
})

describe('formatTRY — kaynakta olmayan yuvarlanmış rakam yok (#47)', () => {
  it('tam sayı tutar kuruşsuz', () => {
    expect(formatTRY(100000)).toBe('₺100.000')
    expect(formatTRY(0)).toBe('₺0')
  })
  it('kuruşlu tutar YUVARLANMAZ, kaynaktaki gibi iki haneyle gösterilir', () => {
    expect(formatTRY(1250.5)).toBe('₺1.250,50')
    expect(formatTRY(999.5)).toBe('₺999,50')
  })
})

describe('foldForSearch / searchCampaigns — kesme işareti türevleri (#49)', () => {
  const list = [camp({ name: 'İş Bankası’na özel BES', title: 'Dialog’tan hediye' })]
  it('düz, kıvrık ve kesmesiz sorgu aynı kampanyayı bulur', () => {
    for (const q of ["iş bankası'na", 'İŞ BANKASI’NA', 'is bankasina', "dialog'tan", 'dialogtan']) {
      expect(searchCampaigns(list, q)).toHaveLength(1)
    }
  })
  it('iOS akıllı noktalaması (’) düz kesmeli metni bulur', () => {
    const plain = [camp({ name: "BES'e ek katkı" })]
    expect(searchCampaigns(plain, 'bes’e')).toHaveLength(1)
  })
  it('kesme işaretleri ASCII’ye tekleşir (silinmez → partner \b sınırı korunur), boşluk daralır', () => {
    expect(foldForSearch('AÇEV’den  ve\tİş ´Bankası')).toBe("acev'den ve is 'bankasi")
    expect(/\bacev\b/.test(foldForSearch('AÇEV’den'))).toBe(true)
  })
})
