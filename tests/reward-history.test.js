import { describe, it, expect } from 'vitest'
import { rewardAmountFromText, pickTopReward } from '../src/lib/reward-core.js'

// GERÇEK boru hattı çıktıları: `git log -p -- src/data/campaigns.generated.json`
// içindeki tüm farklı `reward` metinlerinden ₺/TL taşıyanlar (2026-11 itibarıyla
// 83 metin) ve elle denetlenmiş beklenen en yüksek ₺ ÖDÜL tutarı. Rol modeli
// (reward / threshold / cost / coverage — bkz. reward-core.js) değiştiğinde bu
// tablo gerçek veride neyin kaydığını gösterir. Bilinçli 0'lar: koşul aralıkları
// ("200.000 TL-499.999 TL için … Mil"), taksit/fiyat ("9.900 TL fiyat",
// "…Sigortası 9.900 TL'ye"), prim ve teminat tutarları.
const HISTORY = [
  ['1.000 TL ek katkı payı', 1000],
  ['1.000 TL – 100.000 TL arası tek çekim BES ödemelerine faizsiz 3 taksit sunulacaktır.', 0],
  ['1.500 TL değerinde CarrefourSA çeki', 1500],
  ['1.500 TL değerinde CarrefourSA çeki hediye edilecektir.', 1500],
  ["1.500 TL'den 5.000 TL'ye kadar Bonus, 3 kademe", 5000],
  ['1.500 TL, 3.000 TL veya 5.000 TL değerinde Bonus', 5000],
  ['100.000 TL değerinde Pazarama tatil çeki', 100_000],
  ['100.000 TL değerinde Pazarama tatil çeki kazanma fırsatı', 100_000],
  ['2.000 TL değerinde Migros Hediye Çeki', 2000],
  ["2.000 TL'ye varan ek katkı payı", 2000],
  ['3.000 TL ek katkı payı', 3000],
  ['3.500 TL ek katkı payı ve 200.000 TL teminatlı Ferdi Kaza Sigortası', 3500],
  ['3.500 TL ek katkı payı ve 200.000 TL teminatlı Ferdi Kaza Sigortası hediyesi', 3500],
  ['Aylık 250 TL, yıllık toplamda 3.000 TL katkı payı iadesi', 3000],
  ['Aylık katkı payı tutarına göre 1.000 TL, 1.250 TL veya 1.500 TL ParafPara', 1500],
  ['Aylık katkı payına göre 2.000 TL, 5.000 TL veya 10.000 TL Bonus', 10_000],
  ['Aylık katkı payına göre 2.000 TL, 5.000 TL veya 10.000 TL Bonus kazanma fırsatı sunulmaktadır.', 10_000],
  ['Aylık katkı payına göre 2.000 TL, 5.000 TL veya 10.000 TL Bonus, 3 kademe', 10_000],
  ["Aylık katkı payına göre 6 ayda ₺12.000'ye varan nakit iade", 12_000],
  ["BES'e ₺2.500-₺25.000 ek katkı payı, 7 kademe", 25_000],
  ['Bireysel Emeklilik Sözleşmenize tek seferde yatıracağınız 100.000 TL ve üzeri ek katkı payları için %1 ek fayda ödülü, sözleşme başına maksimum 2.500 TL ile sınırlı.', 2500],
  ["CarrefourSA ve Payfour uygulamasında geçerli ₺2.000 hoş geldin hediye çeki ve her yıl ₺100.000'e varan sadakat hediyesi", 100_000],
  ['Ebeveyn vefatı/maluliyetinde çocuğun 18 yaşına kadar aylık ₺985 ek katkı payı', 985],
  ['Ek katkı payı ödemesine bağlı olarak ₺2.500-₺25.000 ek katkı payı', 25_000],
  ['Fon büyüklüğüne göre %25 Kasko indirimi, %50 Konut indirimi ve 10.000 TL veya 15.000 TL BES ek katkı payı hediyesi', 15_000],
  ['Her geçerli referans için 2.000 TL değerinde Migros Hediye Çeki', 2000],
  ['Her geçerli referans için ₺2.000 Migros Hediye Çeki', 2000],
  ['Her yeni BES sözleşmesi için 650 TL bonus', 650],
  ['Her yeni BES sözleşmesi için 650 TL bonus.', 650],
  ['Her yeni BES sözleşmesi için ₺650 bonus', 650],
  ['Kasko %25 indirim, Konut %50 indirim ve ₺10.000-₺15.000 BES ek katkı payı hediyesi', 15_000],
  ['Kasko %25 indirim, Konut %50 indirim ve ₺10.000-₺15.000 BES ek katkı payı hediyesi, 3 kademe', 15_000],
  ['Kasko sigortasında %25 indirim, Konut sigortasında %50 indirim ve fon büyüklüğüne göre 10.000 TL veya 15.000 TL BES ek katkı payı hediyesi', 15_000],
  ['Kasko sigortasında %25 indirim, Konut sigortasında %50 indirim ve fon büyüklüğüne göre 10.000 TL veya 15.000 TL BES ek katkı payı hediyesi, 3 kademe', 15_000],
  ['Kasko sigortasında %25 indirim, Konut sigortasında %50 indirim ve fon büyüklüğüne göre 10.000 TL veya 15.000 TL BES ek katkı payı hediyesi, 3 kademe.', 15_000],
  ["Pazarama harcama tutarlarının %10'u kadar, 2.000 TL'ye varan ek katkı payı", 2000],
  ["Pazarama harcama tutarlarının yüzde 10'u kadar ek katkı payı, aylık azami 2.000 TL", 2000],
  ["Pazarama harcamalarının %10'u kadar, aylık azami ₺2.000 ek katkı payı", 2000],
  ["Pazarama harcamalarının %10'u kadar, aylık azami ₺4.000 ek katkı payı", 4000],
  ["Pazarama harcamalarının %10'u kadar, ₺2.000'ye varan ek katkı payı", 2000],
  ['Referans olunan her yeni poliçe için ₺2.000 Migros Hediye Çeki', 2000],
  ['Shop&Fly bireysel kredi kartına 200.000 TL-499.999 TL için 100.000 ek Mil, 500.000 TL-999.999 TL için 250.000 ek Mil, 1.000.000 TL ve üzeri için 500.000 ek Mil', 0],
  ["Tamamlayıcı Sağlık Sigortası'nda ₺9.900 prim ve 12 taksit imkanı", 0],
  ['Tek seferde yatırılan ek katkı payı için %1 ek fayda ödülü, maksimum 2.500 TL ile sınırlıdır.', 2500],
  ['Toplam 3.500 TL ek fayda', 3500],
  ['Toplam 3.500 TL ek katkı payı ve 200.000 TL teminatlı Ferdi Kaza Sigortası', 3500],
  ['Toplam ₺3.500 ek katkı payı ve ₺200.000 teminatlı Ferdi Kaza Sigortası', 3500],
  ['Toplam ₺3.500 ek katkı payı, ₺200.000 teminatlı Ferdi Kaza Sigortası ve Seyahat Sağlık Sigortalarında %25 indirim', 3500],
  ["Türkiye Sigorta Tamamlayıcı Sağlık Sigortası 9.900 TL'ye", 0],
  ["Türkiye Sigorta Tamamlayıcı Sağlık Sigortası'nda 9.900 TL fiyat ve 12 taksit imkanı", 0],
  ["Türkiye Sigorta Tamamlayıcı Sağlık Sigortası'nda 9.900 TL prim ve 12 taksit imkanı", 0],
  ['Yeni BES hesabına %20 Devlet Katkısı üzerine ek %10 katkı payı, azami 3.303 TL', 3303],
  ['Yeni BES sözleşmesine ₺650 bonus', 650],
  ["Yeni BES'e %10 ek katkı payı, azami ₺3.303", 3303],
  ["Yeni BES'e aylık katkı payına göre ₺1.000-₺1.500 ParafPara", 1500],
  ["Yeni BES'e aylık katkı payına göre ₺2.000-₺10.000 Bonus", 10_000],
  ["Yeni BES'e aylık katkı payına göre ₺2.000-₺10.000 Bonus, 3 kademe", 10_000],
  ["Yeni BES'e aylık katkı payına göre ₺5.000 veya ₺10.000 Bonus", 10_000],
  ["Yeni BES'e aylık ₺250, toplam ₺3.000 katkı payı iadesi", 3000],
  ["Yeni BES'e ilk düzenli katkı payı tutarı kadar ek katkı payı, azami ₺5.000", 5000],
  ["Yeni BES'e ilk katkı payı üzerinden %10 ek katkı payı, azami ₺3.303", 3303],
  ["Yeni BES'e toplam ₺3.500 ek fayda", 3500],
  ["Yeni BES'e toplam ₺3.500 ek fayda, 2 kademe", 3500],
  ["Yeni BES'e toplam ₺3.500 ek katkı payı ve ₺200.000 teminatlı Ferdi Kaza Sigortası", 3500],
  ["Yeni BES'e ₺3.000 ek katkı payı", 3000],
  ["Yeni Gelecek Net BES'e ₺1.500 CarrefourSA çeki", 1500],
  ["Yeni Prim İadeli Hayat Sigortası'na ₺1.500-₺5.000 Bonus, 3 kademe", 5000],
  ["Yeni Çocuğuma BES'e ₺3.000 ek katkı payı", 3000],
  ["Yeni İş Black Emeklilik Planı'na ₺1.000 ek katkı payı", 1000],
  ["Yeni İş Black Emeklilik Planı'na ₺2.000'ye varan ek katkı payı", 2000],
  ['Çekilişle ₺50.000 değerinde Pazarama hediye çeki', 50_000],
  ["Çocuğa ve kendine yeni BES'e toplam ₺2.000'ye varan ek katkı payı", 2000],
  ['Ödenen ek katkı payı tutarına göre 2.500 TL ile 25.000 TL arasında değişen ek katkı payı hediye edilir.', 25_000],
  ['Ödenen ek katkı payı tutarına göre 2.500 TL ile 25.000 TL arasında hediye ek katkı payı', 25_000],
  ['Ödenen ek katkı payı tutarına göre 2.500 TL ile 25.000 TL arasında hediye ek katkı payı, 7 kademe', 25_000],
  ['Ödenen ilk düzenli katkı payı tutarının aylık karşılığı kadar ek katkı payı (azami ₺5.000)', 5000],
  ['Ödenen ilk düzenli katkı payı tutarının aylık karşılığı kadar ek katkı payı, azami ₺10.000', 10_000],
  ['İlk düzenli katkı payı tutarının aylık karşılığı kadar ek katkı payı, azami ₺10.000', 10_000],
  ["İş Black Emeklilik Planı'na ₺2.000'ye varan ek katkı payı", 2000],
  ["₺1.500'den ₺5.000'e varan Bonus, 3 kademe", 5000],
  ['₺100.000 değerinde Pazarama tatil çeki çekilişi', 100_000],
  ['₺100.000 değerinde Pazarama tatil çeki çekilişi, 10 kişiye', 100_000],
  ['₺2.000 chip-para', 2000],
  ['₺50.000 değerinde Pazarama hediye çeki çekilişi', 50_000],
]

// ₺ tutarı OLMAYAN gerçek metinler (mil/puan/% ödülleri) → 0.
const NON_TL = [
  'Miles&Smiles Garanti BBVA bireysel kredi kartına 10.000, 20.000 veya 30.000 ek Mil',
  'Shop&Fly bireysel kredi kartına 100.000-500.000 Mil, 3 kademe',
  "15.000 BolPuan hoş geldin hediyesi ve her yıl 500.000 BolPuan'a varan sadakat hediyesi",
  "Yeni BES'e %10 ek katkı payı",
  'Bir aylık prim ödemesi hediye',
]

describe('rewardAmountFromText — gerçek ödül metinleri (git geçmişi)', () => {
  it.each(HISTORY)('%s → %d', (text, expected) => {
    expect(rewardAmountFromText(text)).toBe(expected)
  })
  it.each(NON_TL)('₺ tutarsız: %s → 0', (text) => {
    expect(rewardAmountFromText(text)).toBe(0)
  })
  it('tüm geçmişte en yüksek ₺ ödül gerçek ₺100.000 ödüldür (koşul aralığı ₺999.999 değil)', () => {
    const list = HISTORY.map(([reward], i) => ({ insurer: `S${i}`, name: 'x', reward }))
    expect(pickTopReward(list).amount).toBe(100_000)
  })
})
