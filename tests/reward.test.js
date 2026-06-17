import { describe, it, expect } from 'vitest'
import { rewardAmount, pickTopReward } from '../scripts/reward.mjs'
import { rewardAmount as rewardAmountFrontend } from '../src/lib/campaigns.js'

describe('rewardAmount — yalnız ₺/TL okunur (birim-bilinçli)', () => {
  it('₺ ve TL/lira biçimlerini okur (Türkçe binlik nokta)', () => {
    expect(rewardAmount('₺25.000 hediye')).toBe(25000)
    expect(rewardAmount('25.000 TL ek katkı')).toBe(25000)
    expect(rewardAmount('5000 lira')).toBe(5000)
    expect(rewardAmount('100.000 TL değerinde tatil çeki')).toBe(100000)
  })

  it('mil / puan / yüzde ödülleri 0 sayar (₺ değil → kıyaslamaya girmez)', () => {
    expect(rewardAmount('500.000 mile kadar ek mil')).toBe(0)
    expect(rewardAmount('30.000 Mile kadar ek mil yüklemesi')).toBe(0)
    expect(rewardAmount('10.000 BolPuan')).toBe(0)
    expect(rewardAmount('%25 indirim')).toBe(0)
  })

  it('teminat ve prim tutarları ödül DEĞİLDİR → elenir', () => {
    expect(rewardAmount('500.000 TL teminat')).toBe(0)
    expect(rewardAmount('aylık 1.000 TL prim')).toBe(0)
  })

  it('birden çok tutarda en yükseği döner; boş/yok → 0', () => {
    expect(rewardAmount('5.000 TL veya 12.500 TL')).toBe(12500)
    expect(rewardAmount('')).toBe(0)
    expect(rewardAmount(undefined)).toBe(0)
    expect(rewardAmount(null)).toBe(0)
  })
})

describe('pickTopReward — en yüksek ₺ ödüllü kampanya', () => {
  const list = [
    { insurer: 'Garanti BBVA Emeklilik', name: 'Shop&Fly', type: 'hediye', reward: '500.000 mile kadar ek mil' },
    { insurer: 'Anadolu Hayat Emeklilik', name: 'Anında Tatil', type: 'cekilis', reward: '100.000 TL değerinde tatil çeki' },
    { insurer: 'Türkiye Hayat ve Emeklilik', name: 'Ek Katkı', type: 'ek-katki', reward: '25.000 TL ek katkı' },
    { insurer: 'QNB', name: 'Perk', type: 'diger', reward: '%25 indirim' },
  ]

  it('mili değil, gerçek ₺ ödülü en yüksek seçer', () => {
    const top = pickTopReward(list)
    expect(top).toMatchObject({
      insurer: 'Anadolu Hayat Emeklilik',
      amount: 100000,
      type: 'cekilis',
    })
  })

  it('₺ ödül yoksa null döner', () => {
    expect(
      pickTopReward([
        { insurer: 'A', name: 'x', reward: '500.000 mil' },
        { insurer: 'B', name: 'y', reward: '%30 indirim' },
      ]),
    ).toBeNull()
    expect(pickTopReward([])).toBeNull()
    expect(pickTopReward(undefined)).toBeNull()
  })

  it('eşitlikte girdi sırasından bağımsız, kararlı seçim', () => {
    const a = [
      { insurer: 'Zeta', name: 'b', reward: '10.000 TL' },
      { insurer: 'Alfa', name: 'a', reward: '10.000 TL' },
    ]
    expect(pickTopReward(a).insurer).toBe('Alfa')
    expect(pickTopReward([...a].reverse()).insurer).toBe('Alfa')
  })
})

// scripts/reward.mjs ile src/lib/campaigns.js rewardAmount'ı bilinçli olarak
// aynı mantığı taşır (boru hattı src'den import etmez). Bu test ikisini aynı
// girdilerde eşitliğe KİLİTLER → biri değişirse drift hemen yakalanır.
describe('rewardAmount paritesi — scripts ↔ frontend (drift kilidi)', () => {
  const cases = [
    '₺25.000 hediye',
    '25.000 TL ek katkı',
    '5000 lira',
    '100.000 TL değerinde tatil çeki',
    '500.000 mile kadar ek mil',
    '30.000 Mile kadar ek mil yüklemesi',
    '10.000 BolPuan',
    '%25 indirim',
    '500.000 TL teminat',
    'aylık 1.000 TL prim',
    '5.000 TL veya 12.500 TL',
    '1.250.000 TL büyük ödül',
    '100.000TL boşluksuz',
    '',
  ]
  it('tüm örneklerde aynı sonucu döner', () => {
    for (const text of cases) {
      expect(rewardAmount(text)).toBe(rewardAmountFrontend({ reward: text }))
    }
  })
})
