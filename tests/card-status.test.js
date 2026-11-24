import { describe, it, expect } from 'vitest'
import { getStatus } from '../src/lib/card-status.js'

// 2026-11-11 12:00 İstanbul
const NOW = new Date('2026-11-11T09:00:00Z')

describe('getStatus — kart durum etiketi', () => {
  it('bitişi geçmiş → Süresi doldu (yalnız bitişi bilinen dahil)', () => {
    expect(getStatus({ startDate: '2026-07-01', endDate: '2026-07-31' }, NOW).tone).toBe('expired')
    expect(getStatus({ endDate: '2026-09-30' }, NOW)).toEqual({
      label: 'Süresi doldu',
      tone: 'expired',
    })
  })
  it('henüz başlamamış → Yakında + başlangıç günü (eskiden "Süresi doldu")', () => {
    expect(getStatus({ startDate: '2026-12-01', endDate: '2027-01-31' }, NOW)).toEqual({
      label: 'Yakında · 01 Ara',
      tone: 'upcoming',
    })
  })
  it('bitiş günü bugün → Son gün', () => {
    expect(getStatus({ startDate: '2026-11-01', endDate: '2026-11-11' }, NOW)).toEqual({
      label: 'Son gün',
      tone: 'soon',
    })
  })
  it('≤14 gün → N gün kaldı; yalnız bitişi bilinen de aynı mantık', () => {
    expect(getStatus({ startDate: '2026-11-01', endDate: '2026-11-20' }, NOW).label).toBe(
      '9 gün kaldı',
    )
    expect(getStatus({ endDate: '2026-11-25' }, NOW).label).toBe('14 gün kaldı')
  })
  it('>14 gün → Aktif (yalnız bitişi bilinen dahil)', () => {
    expect(getStatus({ startDate: '2026-11-01', endDate: '2026-12-31' }, NOW).tone).toBe('active')
    expect(getStatus({ endDate: '2027-05-06' }, NOW).tone).toBe('active')
  })
  it('bitişi bilinmeyen (tarihsiz / yalnız başlangıçlı) → Güncel', () => {
    expect(getStatus({}, NOW)).toEqual({ label: 'Güncel', tone: 'neutral' })
    expect(getStatus({ startDate: '2025-08-05' }, NOW).label).toBe('Güncel')
  })
})
