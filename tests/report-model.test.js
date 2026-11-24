import { describe, it, expect } from 'vitest'
import { OFFICIAL_MODEL } from '../src/components/report/report-model.js'

// PDF "Şirket kırılımı (gönüllü BES fon büyüklüğüne göre)" tablosu ekranla AYNI
// ölçüyü (EGM gönüllü BES fonu) basar ve sırası başlığıyla tutarlıdır.
describe('OFFICIAL_MODEL.companyRows — PDF şirket kırılımı', () => {
  const rows = OFFICIAL_MODEL.companyRows
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

  it('is ordered by the EGM voluntary BES fund (the measure printed under "Fon büyüklüğü")', () => {
    const vals = rows.map((r) => r.voluntaryFund)
    const known = vals.filter(isNum)
    expect(known.length).toBeGreaterThan(0)
    expect(known).toEqual([...known].sort((a, b) => b - a))
    // Değeri bilinmeyenler sonda (sıralamayı bölmez)
    const firstUnknown = vals.findIndex((v) => !isNum(v))
    if (firstUnknown !== -1) expect(vals.slice(firstUnknown).every((v) => !isNum(v))).toBe(true)
  })

  it('carries the EGM sector share for every row with a voluntary fund (sums to ~100%)', () => {
    const withFund = rows.filter((r) => isNum(r.voluntaryFund))
    expect(withFund.every((r) => isNum(r.voluntaryShare))).toBe(true)
    const total = withFund.reduce((s, r) => s + r.voluntaryShare, 0)
    expect(total).toBeGreaterThan(99)
    expect(total).toBeLessThanOrEqual(100.0001)
  })
})
