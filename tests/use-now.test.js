import { describe, it, expect } from 'vitest'
import { msUntilNextTrDay, nextNow } from '../src/components/app/useNow.js'

// 2026-12-31 23:50 İstanbul = 20:50 UTC
const BEFORE_MIDNIGHT = Date.parse('2026-12-31T20:50:00Z')
const AFTER_MIDNIGHT = Date.parse('2026-12-31T21:00:30Z') // 2027-01-01 00:00:30 TR

describe('nextNow — "şimdi" yalnız TR takvim günü değişince yenilenir', () => {
  it('aynı TR gününde önceki referans korunur (yeniden hesap/3B yeniden kurulum yok)', () => {
    const prev = new Date(BEFORE_MIDNIGHT)
    expect(nextNow(prev, BEFORE_MIDNIGHT + 5 * 60_000)).toBe(prev)
  })
  it('TR gece yarısı geçilince yeni Date döner', () => {
    const prev = new Date(BEFORE_MIDNIGHT)
    const next = nextNow(prev, AFTER_MIDNIGHT)
    expect(next).not.toBe(prev)
    expect(next.getTime()).toBe(AFTER_MIDNIGHT)
  })
  it('UTC gün sınırı (03:00 TR) yeni gün SAYILMAZ', () => {
    const prev = new Date(Date.parse('2027-01-01T23:30:00Z')) // 02:30 TR, 2 Oca
    expect(nextNow(prev, Date.parse('2027-01-02T00:30:00Z'))).toBe(prev) // 03:30 TR, 2 Oca
  })
})

describe('msUntilNextTrDay', () => {
  it('bir sonraki 00:00 İstanbul anına kalan süre (+ küçük pay)', () => {
    const ms = msUntilNextTrDay(BEFORE_MIDNIGHT)
    expect(ms).toBeGreaterThanOrEqual(10 * 60_000)
    expect(ms).toBeLessThan(10 * 60_000 + 5_000)
  })
  it('gece yarısının hemen üstünde bile pozitif ve ~24 saat', () => {
    const ms = msUntilNextTrDay(Date.parse('2026-12-31T21:00:00Z'))
    expect(ms).toBeGreaterThan(23 * 3_600_000)
    expect(ms).toBeLessThanOrEqual(24 * 3_600_000 + 5_000)
  })
})
