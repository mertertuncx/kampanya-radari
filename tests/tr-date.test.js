import { describe, it, expect } from 'vitest'
import { toTrDate, trDateString, shiftTrDate } from '../src/lib/tr-date.js'

describe('toTrDate — "bugün" referansı → TR takvim günü', () => {
  it("'YYYY-MM-DD' olduğu gibi döner", () => {
    expect(toTrDate('2026-07-31')).toBe('2026-07-31')
  })
  it('UTC zaman damgası metni o anın İSTANBUL gününe çevrilir (UTC tarihi değil)', () => {
    expect(toTrDate('2026-07-31T22:30:00.000Z')).toBe('2026-08-01')
    expect(toTrDate('2026-07-31T20:59:59.999Z')).toBe('2026-07-31')
  })
  it('Date ve epoch ms trDateString ile aynı sonucu verir', () => {
    const d = new Date('2026-07-31T22:30:00Z')
    expect(toTrDate(d)).toBe(trDateString(d))
    expect(toTrDate(d.getTime())).toBe('2026-08-01')
  })
  it('geçersiz / takvimde olmayan girdide null', () => {
    expect(toTrDate('bozuk')).toBeNull()
    expect(toTrDate('2026-02-31')).toBeNull()
    expect(toTrDate(new Date(NaN))).toBeNull()
    expect(toTrDate(undefined)).toBeNull()
  })
  it('shiftTrDate ile tutarlı', () => {
    expect(shiftTrDate(toTrDate('2026-12-31T21:00:00Z'), 0)).toBe('2027-01-01')
  })
})
