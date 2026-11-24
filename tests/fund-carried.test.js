import { describe, it, expect } from 'vitest'
import { carriedInfo, oldestCarriedFrom } from '../src/lib/official.js'

// fetch-funds/funds-merge: TEFAS bir gün boş dönerse değer ÖNCEKİ yayından
// taşınır ve `carried` (grup listesi) + `carriedFrom` (grup → kaynak günü) +
// geriye dönük `carriedAsOf` ile işaretlenir. Ekran bu işareti okuyup taşınan
// değeri güncel tarihin altında işaretsiz göstermemeli.
const fund = (over = {}) => ({ code: 'AH5', r1y: 20.7, investors: 370467, ...over })
const CARRIED = {
  carried: ['investors', 'returns'],
  carriedFrom: { investors: '2026-07-06', returns: '2026-07-06' },
  carriedAsOf: '2026-07-06',
}

describe('carriedInfo — alan değeri önceki günden mi taşındı?', () => {
  it('taşınmamış fon → null', () => {
    expect(carriedInfo(fund(), 'r1y')).toBeNull()
  })
  it('getiri alanları "returns" grubundan okunur (tüm dönemler)', () => {
    for (const key of ['r1a', 'r3a', 'r6a', 'ytd', 'r1y', 'r3y', 'r5y']) {
      expect(carriedInfo(fund(CARRIED), key)).toEqual({ from: '2026-07-06' })
    }
  })
  it('yatırımcı kendi grubundan okunur; taşınmayan alan (büyüklük) null', () => {
    expect(carriedInfo(fund(CARRIED), 'investors')).toEqual({ from: '2026-07-06' })
    expect(carriedInfo(fund(CARRIED), 'fundSize')).toBeNull()
  })
  it('grup başına gün yoksa geriye dönük carriedAsOf kullanılır', () => {
    const legacy = fund({ carried: ['returns'], carriedAsOf: '2026-07-05' })
    expect(carriedInfo(legacy, 'r1y')).toEqual({ from: '2026-07-05' })
  })
  it('gün hiç bilinmiyorsa yine TAŞINDI sayılır (from: null) — işaret düşmez', () => {
    expect(carriedInfo(fund({ carried: ['returns'] }), 'r1y')).toEqual({ from: null })
  })
  it('bozuk/eksik işaret (carried dizi değil) → null', () => {
    expect(carriedInfo(fund({ carried: 'returns' }), 'r1y')).toBeNull()
    expect(carriedInfo(null, 'r1y')).toBeNull()
  })
})

describe('oldestCarriedFrom — not satırı için en eski kaynak günü', () => {
  it('yalnız verilen alanda taşınan fonlara bakar; en eski günü döndürür', () => {
    const list = [
      fund(),
      fund({ code: 'B', carried: ['returns'], carriedFrom: { returns: '2026-07-06' } }),
      fund({ code: 'C', carried: ['returns'], carriedFrom: { returns: '2026-07-03' } }),
      fund({ code: 'D', carried: ['investors'], carriedFrom: { investors: '2026-06-30' } }),
    ]
    expect(oldestCarriedFrom(list, 'r1y')).toBe('2026-07-03')
  })
  it('taşınan yoksa null', () => {
    expect(oldestCarriedFrom([fund()], 'r1y')).toBeNull()
    expect(oldestCarriedFrom([], 'r1y')).toBeNull()
  })
})
