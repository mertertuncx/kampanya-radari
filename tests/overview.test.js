import { describe, it, expect } from 'vitest'
import { computeOverviewFacts } from '../scripts/overview.mjs'

const REF = '2026-06-15' // sabit referans → hafta/ay pencereleri deterministik

const list = [
  {
    insurer: 'Anadolu Hayat Emeklilik',
    name: 'Anında Tatil',
    type: 'cekilis',
    category: 'bes',
    reward: '100.000 TL değerinde tatil çeki',
    startDate: '2026-06-10',
    endDate: '2026-06-18',
  },
  {
    insurer: 'Garanti BBVA Emeklilik',
    name: 'Shop&Fly',
    type: 'hediye',
    category: 'bes',
    reward: '500.000 mile kadar ek mil',
    startDate: '2026-05-01',
    endDate: '2027-01-01',
  },
  {
    insurer: 'Türkiye Hayat ve Emeklilik',
    name: 'Ek Katkı',
    type: 'ek-katki',
    category: 'bes',
    reward: '25.000 TL ek katkı',
    startDate: '2026-06-02',
  },
  {
    insurer: 'Türkiye Hayat ve Emeklilik',
    name: 'İkinci',
    type: 'ek-katki',
    category: 'hayat',
    reward: 'sürpriz hediye',
    startDate: '2026-06-12',
  },
]

describe('computeOverviewFacts — topReward ₺ tabanlı, birim karışıklığı yok', () => {
  const facts = computeOverviewFacts(list, REF)

  it('topReward 500.000 mili DEĞİL, 100.000 TL çekilişi seçer', () => {
    expect(facts.topReward).toMatchObject({
      insurer: 'Anadolu Hayat Emeklilik',
      amount: 100000,
      type: 'cekilis',
    })
  })

  it('firma/tür dağılımını ve en çok kampanyalı firmayı doğru sayar', () => {
    expect(facts.companies).toBe(3)
    expect(facts.topInsurer).toMatchObject({
      insurer: 'Türkiye Hayat ve Emeklilik',
      count: 2,
    })
    expect(facts.typeCounts).toMatchObject({ 'ek-katki': 2, cekilis: 1, hediye: 1 })
  })

  it('hafta/ay pencereleri referans tarihe göre (bu ay başlayan / bu hafta biten)', () => {
    expect(facts.startedThisMonth).toBe(3) // Haziran 2026 başlangıçlı 3 kampanya
    expect(facts.endingThisWeek).toBe(1) // 2026-06-18, REF+7 içinde
  })
})
