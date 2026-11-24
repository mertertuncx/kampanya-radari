import { describe, it, expect } from 'vitest'
import { rewardAmount, pickTopReward } from '../scripts/reward.mjs'
import { rewardRoles } from '../src/lib/reward-core.js'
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

  it('denetim regresyonları: ondalık, sondaki ₺, çarpan, prim-ödülü', () => {
    expect(rewardAmount('1.250,50 TL')).toBe(1250.5)
    expect(rewardAmount('500 ₺ hediye')).toBe(500)
    expect(rewardAmount('100.000₺.')).toBe(100000)
    expect(rewardAmount('1 milyon TL büyük ödül')).toBe(1_000_000)
    expect(rewardAmount('₺1,5 milyon değerinde ödül')).toBe(1_500_000)
    expect(rewardAmount('5 bin TL')).toBe(5000)
    expect(rewardAmount('₺5.000 BES prim desteği')).toBe(5000)
    expect(rewardAmount('₺1.000 prim iadesi')).toBe(1000)
    expect(rewardAmount('İlk prim ₺2.500 hediye')).toBe(2500)
    expect(rewardAmount("500.000 TL'ye kadar teminat")).toBe(0)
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

// Eski "parite / drift kilidi" bloğu bir totolojiydi: scripts/reward.mjs
// `rewardAmount`'ı src/lib/reward-core.js'i yeniden dışa aktarır ve ön yüz
// `rewardAmount(c)` aynı fonksiyonu çağırır — fonksiyon kendisiyle kıyaslanıyordu.
// Yerine AÇIK beklenen değerler: ön yüz sarmalayıcısı da aynı sayıyı vermeli.
describe('rewardAmount — açık beklenen değerler (boru hattı + ön yüz sarmalayıcısı)', () => {
  const cases = [
    ['1.250.000 TL büyük ödül', 1_250_000],
    ['100.000TL boşluksuz', 100_000],
    ['5.000 TL veya 12.500 TL', 12_500],
    ['500.000 TL teminat', 0],
    ['aylık 1.000 TL prim', 0],
    ['%25 indirim', 0],
    ['', 0],
  ]
  it.each(cases)('%s → %d', (text, expected) => {
    expect(rewardAmount(text)).toBe(expected)
    expect(rewardAmountFrontend({ reward: text })).toBe(expected)
  })
})

describe('rewardAmount — koşul eşikleri ödül DEĞİLDİR (#2)', () => {
  it('"en az / minimum / asgari" önekli tutar elenir', () => {
    expect(rewardAmount('En az 5.000 TL birikimi olanlara 250 TL hediye')).toBe(250)
    expect(rewardAmount('Aylık en az ₺1.000 katkı payıyla ₺500 hediye')).toBe(500)
    expect(rewardAmount('Minimum ₺10.000 aktarımda ₺300 iade')).toBe(300)
    expect(rewardAmount('Asgari 2.000 TL ödeyenlere ₺150')).toBe(150)
  })
  it('ardından katkı payı / birikim / harcama / kredi / limit / ve üzeri gelen tutar elenir', () => {
    expect(rewardAmount("50.000 TL'ye kadar faizsiz kredi")).toBe(0)
    expect(rewardAmount('₺1.000 ve üzeri katkıya ₺100 hediye')).toBe(100)
    expect(rewardAmount('₺2.000 harcamaya ₺200 iade')).toBe(200)
    expect(rewardAmount('₺10.000 limitli kart')).toBe(0)
    expect(rewardAmount('₺1.000 katkıya ₺100, ₺5.000 katkıya ₺750 hediye')).toBe(750)
  })
  it('"ek katkı payı" ve "kredi kartı" ödülü elenmez (izinli kalıplar)', () => {
    expect(rewardAmount('Toplam ₺3.500 ek katkı payı')).toBe(3500)
    expect(rewardAmount("₺1.000'e kadar ek katkı")).toBe(1000)
    expect(rewardAmount('₺5.000 BES katkı payı hediye')).toBe(5000)
    expect(rewardAmount('₺500 kredi kartı ekstresine iade')).toBe(500)
  })
})

describe('rewardAmount — teminat/prim cümlecik bağlamında, iki yönlü (#9, #16)', () => {
  it('ÖNÜNDE teminat/prim yazan tutar elenir', () => {
    expect(rewardAmount('Vefat teminatı 500.000 TL')).toBe(0)
    expect(rewardAmount('Vefat teminatı: 500.000 TL')).toBe(0)
    expect(rewardAmount('Aylık prim 1.000 TL')).toBe(0)
    expect(rewardAmount('Yıllık prim 2.400 TL, ₺500 hediye')).toBe(500)
  })
  it('22 karakterden UZAKTAKİ teminat da görülür', () => {
    expect(rewardAmount("İlk yıl ₺1.000 hediye, 500.000 TL'ye kadar vefat teminatı")).toBe(1000)
    expect(rewardAmount('₺200.000 tutarında ferdi kaza teminatı')).toBe(0)
    expect(rewardAmount('Toplam ₺3.500 ek katkı payı, ₺200.000 teminatlı Ferdi Kaza')).toBe(3500)
  })
  it('komşu cümleciğin prim/teminat sözcüğü gerçek ödülü İPTAL ETMEZ', () => {
    expect(rewardAmount('₺1.000 hediye, ₺500 prim iadesi')).toBe(1000)
    expect(rewardAmount('₺1.000 hediye, ilk prim ödemesinde')).toBe(1000)
    expect(rewardAmount('₺2.500 nakit iade, prim ödemesi şartıyla')).toBe(2500)
    expect(rewardAmount('Hediye: 2.500 TL (teminatsız)')).toBe(2500)
  })
  it('prim-ödülü kalıpları tam cümlecikte görülür (kesilmez)', () => {
    expect(rewardAmount('₺500 prim iadesi')).toBe(500)
    expect(rewardAmount('₺9.900 prim ve 12 taksit')).toBe(0)
  })
})

describe('rewardAmount — ondalık çarpan ve sayı sınırı (#15)', () => {
  it('noktalı ondalık + çarpan doğru okunur', () => {
    expect(rewardAmount('1.5 milyon TL')).toBe(1_500_000)
    expect(rewardAmount('2.5 milyon TL çekiliş')).toBe(2_500_000)
    expect(rewardAmount('₺1.5 milyon')).toBe(1_500_000)
    expect(rewardAmount('1.25 milyon TL')).toBe(1_250_000)
    expect(rewardAmount('2,3 milyon TL')).toBe(2_300_000)
    expect(rewardAmount('1.250 bin TL')).toBe(1_250_000)
  })
  it('daha uzun bir sayının ortasından başlayan eşleşme yok (kısmi sayı → 0)', () => {
    expect(rewardAmount('₺1.5')).toBe(0)
    expect(rewardAmount('100.0000 TL')).toBe(0)
  })
})

// Üçüncü tur inceleme (B): ikinci turun eşik listesi bileşik ödül adlarını ve
// edilgen fiilleri eşik sanıyordu (REGRESYON — eskiden doğruydu), aralığın ilk
// tutarı ve "için/taksit/fiyat" rolsüzdü. Regresyon girdileri ESKİ doğru çıktıyı
// kilitler.
describe('rewardAmount — bileşik ödül adları eşik DEĞİLDİR (regresyon kilidi)', () => {
  it.each([
    ['₺500 alışveriş çeki', 500],
    ['1.000 TL alışveriş kuponu', 1000],
    ['₺250 Migros alışveriş çeki hediye', 250],
    ['₺100 harcama iadesi', 100],
    ['₺2.000 transfer bonusu', 2000],
    ['₺2.000 aktarım hediyesi', 2000],
    ['₺1.000 limitli hediye kartı', 1000],
  ])('%s → %d', (text, expected) => {
    expect(rewardAmount(text)).toBe(expected)
  })
  it('çekim eki olmayan (yalın) eşik sözcüğü hâlâ eşiktir', () => {
    expect(rewardAmount('₺2.000 harcamaya ₺200 iade')).toBe(200)
    expect(rewardAmount('₺10.000 limitli kart')).toBe(0)
    expect(rewardAmount('1.000 TL alışverişe 100 TL indirim')).toBe(100)
  })
})

describe('rewardAmount — edilgen aktar/yatır ve "üzerinden" eşik değildir (regresyon kilidi)', () => {
  it('edilgen bitimli fiil ödülü niteler', () => {
    expect(rewardAmount('₺1.000 BES hesabınıza aktarılır')).toBe(1000)
    expect(rewardAmount('₺500 hesabınıza yatırılır')).toBe(500)
    expect(rewardAmount('₺500 hesabınıza yatırılacaktır')).toBe(500)
  })
  it('etken/yönelme biçimi ve adlaşmış edilgen hâlâ koşuldur', () => {
    expect(rewardAmount("BES'e ₺1.000 aktarana ₺100")).toBe(100)
    expect(rewardAmount('₺50.000 yatırılması halinde ₺500 hediye')).toBe(500)
    expect(rewardAmount('Minimum ₺10.000 aktarımda ₺300 iade')).toBe(300)
  })
  it('"üzerinden" bir eşik değildir; "üzeri/üzerinde/üstü" eşiktir', () => {
    expect(rewardAmount('₺500 Akbank Mobil üzerinden')).toBe(500)
    expect(rewardAmount('₺1.000 üzerinde harcamaya ₺50 iade')).toBe(50)
    expect(rewardAmount('₺1.000 ve üzeri katkıya ₺100 hediye')).toBe(100)
  })
})

describe('rewardAmount — "en az/min." öneki ve büyük harf (regresyon kilidi)', () => {
  it('ardından ödül sözcüğü gelen tutar "en az" önekiyle elenmez', () => {
    expect(rewardAmount('En az ₺500 değerinde hediye çeki')).toBe(500)
    expect(rewardAmount('Herkese en az ₺100, en fazla ₺1.000 hediye')).toBe(1000)
  })
  it('"min." kısaltma noktası cümleciği bölmez → eşik görülür', () => {
    expect(rewardAmount('Min. 1.000 TL ilk ödemeye 100 TL hediye')).toBe(100)
    expect(rewardAmount('min. ₺1.000 katkıya ₺100 hediye')).toBe(100)
  })
  it('ASCII büyük harf (I → ı tuzağı) okunur', () => {
    expect(rewardAmount('1 MILYON TL')).toBe(1_000_000)
    expect(rewardAmount('1 MILYON TL ODUL')).toBe(1_000_000)
    expect(rewardAmount('500 LIRA hediye')).toBe(500)
    expect(rewardAmount('VEFAT TEMINATI 500.000 TL')).toBe(0)
  })
})

describe('rewardAmount — aralık, "için", taksit/fiyat (gerçek veri, #2 devamı)', () => {
  const SHOP_FLY =
    'Shop&Fly bireysel kredi kartına 200.000 TL-499.999 TL için 100.000 ek Mil, ' +
    '500.000 TL-999.999 TL için 250.000 ek Mil, 1.000.000 TL ve üzeri için 500.000 ek Mil'
  it('mil ödülünün ₺ harcama kademeleri ödül değildir (aralığın ilk tutarı dahil)', () => {
    expect(rewardAmount(SHOP_FLY)).toBe(0)
    expect(rewardAmount('20.000 TL için 1.000 TL bonus')).toBe(1000)
    expect(rewardAmount("1.000 TL'ye 500 mil")).toBe(0)
  })
  it('taksit aralığı ve fiyat bir maliyettir', () => {
    expect(
      rewardAmount('1.000 TL – 100.000 TL arası tek çekim BES ödemelerine faizsiz 3 taksit'),
    ).toBe(0)
    expect(rewardAmount("Sağlık Sigortası'nda 9.900 TL fiyat ve 12 taksit")).toBe(0)
    expect(rewardAmount('Türkiye Sigorta Tamamlayıcı Sağlık Sigortası 9.900 TL\'ye')).toBe(0)
    expect(rewardAmount('₺500 ücretsiz check-up hediyesi')).toBe(500)
  })
  it('ödül aralığı ödül olarak kalır (ilk tutar sonrakinin rolünü alır)', () => {
    expect(rewardAmount('₺10.000-₺15.000 BES ek katkı payı hediyesi')).toBe(15_000)
    expect(rewardAmount('2.500 TL ile 25.000 TL arasında hediye ek katkı payı')).toBe(25_000)
    expect(rewardAmount("1.500 TL'den 5.000 TL'ye kadar Bonus")).toBe(5000)
  })
  it('topReward koşul kademesini değil gerçek ₺ ödülünü seçer', () => {
    const top = pickTopReward([
      { insurer: 'Anadolu Hayat', name: 'Tatil', reward: '₺100.000 değerinde Pazarama tatil çeki çekilişi' },
      { insurer: 'Garanti BBVA', name: 'Shop&Fly', reward: SHOP_FLY },
    ])
    expect(top).toMatchObject({ insurer: 'Anadolu Hayat', amount: 100_000 })
  })
})

describe('rewardRoles — açık rol modeli', () => {
  it('her ₺ tutarı reward/threshold/cost/coverage rolünden birini alır', () => {
    expect(rewardRoles('20.000 TL için 1.000 TL bonus')).toEqual([
      { amount: 20_000, role: 'threshold' },
      { amount: 1000, role: 'reward' },
    ])
    expect(rewardRoles('Toplam ₺3.500 ek katkı payı ve ₺200.000 teminatlı Ferdi Kaza')).toEqual([
      { amount: 3500, role: 'reward' },
      { amount: 200_000, role: 'coverage' },
    ])
    expect(rewardRoles('₺9.900 prim ve 12 taksit')).toEqual([{ amount: 9900, role: 'cost' }])
    expect(rewardRoles('')).toEqual([])
  })
})

describe('rewardAmount — kontrol turu regresyonları (taksit/fiyat/ücret ödülü, aralık sonu, ikinci ödül)', () => {
  it.each([
    ['₺500 taksit indirimi', 500],
    ['₺2.000 fiyat indirimi', 2000],
    ['450 TL kart ücreti iadesi', 450],
    ['₺500 ilk taksit hediye', 500],
    ["₺1.500'e kadar ilk taksit bizden", 1500],
    ["₺1.500'e kadar bir taksit tutarı hediye", 1500],
    ["Hediye ₺1.500'den ₺5.000'e", 5000],
    ["Bonus ₺1.500'den ₺5.000'e, 3 kademe", 5000],
    ["Ek katkı payı ₺2.500'den ₺25.000'e", 25000],
    ["Prim iadesi 1.000 TL'den 3.000 TL'ye", 3000],
    ['1.000 TL ve 10.000 mil hediye', 1000],
    ['₺500 ParafPara + 2.000 puan', 500],
  ])('%s → %d', (text, expected) => {
    expect(rewardAmount(text)).toBe(expected)
  })
  it("koşul olarak mil/puan önündeki tutar ödül sayılmaz (\"1.000 TL'ye 500 mil\")", () => {
    expect(rewardAmount("1.000 TL'ye 500 mil")).toBe(0)
  })
})
