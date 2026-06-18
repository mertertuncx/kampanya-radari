import { describe, it, expect } from 'vitest'
import {
  isActive,
  daysLeft,
  isCurrent,
  sortCampaigns,
  searchCampaigns,
  filterByType,
  typesOf,
  endingSoonCount,
  durationProgress,
  isNew,
} from '../src/lib/campaigns.js'

// Saat-dilimi taşınabilirliği: tüm "now" değerleri gün ORTASI seçilir —
// `new Date('YYYY-MM-DD')` UTC, setHours yerel çalışır; gün ortası her iki
// yorumda da aynı güne düşer (UTC runner'da da TR'de de aynı sonuç).
const NOON = (d) => new Date(`${d}T12:00:00`)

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

describe('isActive — bitiş günü dahil', () => {
  const c = camp({ startDate: '2026-06-01', endDate: '2026-06-30' })
  it('aralık içinde aktif', () => {
    expect(isActive(c, NOON('2026-06-15'))).toBe(true)
  })
  it('bitiş gününün kendisi hâlâ aktif (gün sonuna dek)', () => {
    expect(isActive(c, NOON('2026-06-30'))).toBe(true)
  })
  it('bitişten sonraki gün pasif', () => {
    expect(isActive(c, NOON('2026-07-01'))).toBe(false)
  })
  it('başlangıçtan önce pasif', () => {
    expect(isActive(c, NOON('2026-05-31'))).toBe(false)
  })
})

describe('daysLeft', () => {
  const c = camp({ endDate: '2026-06-30' })
  it('gün ortasından bitiş günü sonuna: kalan kısmi gün yukarı yuvarlanır', () => {
    expect(daysLeft(c, NOON('2026-06-28'))).toBe(3)
  })
  it('bitiş günü öğlen: 1', () => {
    expect(daysLeft(c, NOON('2026-06-30'))).toBe(1)
  })
  it('süresi geçmişte negatif', () => {
    expect(daysLeft(c, NOON('2026-07-05'))).toBeLessThan(0)
  })
})

describe('isCurrent — tarihsiz kampanya güncel sayılır', () => {
  it('tarihsiz → true', () => {
    expect(isCurrent(camp(), NOON('2026-06-15'))).toBe(true)
  })
  it('süresi dolmuş → false', () => {
    const c = camp({ startDate: '2026-01-01', endDate: '2026-02-01' })
    expect(isCurrent(c, NOON('2026-06-15'))).toBe(false)
  })
})

describe('sortCampaigns(urgency) — kova sırası', () => {
  const now = NOON('2026-06-15')
  const soon = camp({ id: 'soon', startDate: '2026-06-01', endDate: '2026-06-20' })
  const later = camp({ id: 'later', startDate: '2026-06-01', endDate: '2026-08-20' })
  const dateless = camp({ id: 'dateless' })
  const expired = camp({ id: 'expired', startDate: '2026-01-01', endDate: '2026-02-01' })
  it('yakında biten önce; tarihsiz güncellerden sonra; süresi dolmuş en sonda', () => {
    const ids = sortCampaigns([expired, dateless, later, soon], 'urgency', now).map((c) => c.id)
    expect(ids).toEqual(['soon', 'later', 'dateless', 'expired'])
  })
  it('girdiyi değiştirmez (immutable)', () => {
    const input = [expired, soon]
    sortCampaigns(input, 'urgency', now)
    expect(input.map((c) => c.id)).toEqual(['expired', 'soon'])
  })
})

describe('sortCampaigns(start) — en son başlatılan üstte', () => {
  const now = NOON('2026-06-15')
  const may = camp({ id: 'may', startDate: '2026-05-04', endDate: '2026-08-20' })
  const jun = camp({ id: 'jun', startDate: '2026-06-01', endDate: '2026-08-20' })
  const jan = camp({ id: 'jan', startDate: '2026-01-01', endDate: '2026-08-20' })
  const dateless = camp({ id: 'dateless' })
  it('startDate azalan sırada; tarihsizler en sona', () => {
    const ids = sortCampaigns([jan, dateless, jun, may], 'start', now).map((c) => c.id)
    expect(ids).toEqual(['jun', 'may', 'jan', 'dateless'])
  })
  it('girdiyi değiştirmez (immutable)', () => {
    const input = [jan, jun]
    sortCampaigns(input, 'start', now)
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
