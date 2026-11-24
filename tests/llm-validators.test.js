import { describe, it, expect } from 'vitest'
import {
  validIso,
  validType,
  validCategory,
  validAction,
  cleanStr,
  shortenReward,
  stripDates,
  normalizeSocialAnalysis,
} from '../scripts/llm.mjs'

describe('validAction — emir-kipi kısa eylem güvenlik ağı', () => {
  it('kısa eylemi olduğu gibi bırakır', () => {
    expect(validAction('Yeni BES sözleşmesi açıp ödeme talimatı ver')).toBe(
      'Yeni BES sözleşmesi açıp ödeme talimatı ver',
    )
  })
  it('boş/çok kısa → undefined (stub yazılmaz)', () => {
    expect(validAction('')).toBeUndefined()
    expect(validAction('   ')).toBeUndefined()
    expect(validAction(undefined)).toBeUndefined()
    expect(validAction(null)).toBeUndefined()
  })
  it('16 kelimeyi aşan eylemi 14 kelimede keser ("…" yok)', () => {
    const long =
      'Pazarama Sigorta aracılığıyla yeni bireysel emeklilik hesabı açıp aylık düzenli katkı payını minimum üç bin lira belirlemek ve harcama yapmak'
    const out = validAction(long)
    expect(out.split(/\s+/).length).toBe(14)
    expect(out.endsWith('…')).toBe(false)
  })
})

describe('validCategory — analyzeCampaign detay kategorisi (bes/hayat/marka/diger)', () => {
  it('geçerli kategorileri kabul, normalize eder', () => {
    expect(validCategory('bes')).toBe('bes')
    expect(validCategory('HAYAT')).toBe('hayat')
    expect(validCategory(' marka ')).toBe('marka')
    expect(validCategory(' diger ')).toBe('diger')
  })
  it('geçersiz/boş → undefined (çağıran mevcut sınıflandırmayı korur)', () => {
    expect(validCategory('sadakat')).toBeUndefined() // sadakat tür'den türetilir, kategori değil
    expect(validCategory('foo')).toBeUndefined()
    expect(validCategory('')).toBeUndefined()
    expect(validCategory(null)).toBeUndefined()
    expect(validCategory(undefined)).toBeUndefined()
  })
})

describe('validIso — tarih bandı 2024-2031', () => {
  it('geçerli ISO kabul', () => {
    expect(validIso('2026-06-30')).toBe('2026-06-30')
    expect(validIso(' 2026-06-30 ')).toBe('2026-06-30')
  })
  it('imkânsız ay/gün reddedilir', () => {
    expect(validIso('2099-13-40')).toBeUndefined()
    expect(validIso('2026-00-10')).toBeUndefined()
    expect(validIso('2026-06-32')).toBeUndefined()
  })
  it('bant dışı yıllar (arşiv/halüsinasyon) reddedilir', () => {
    expect(validIso('2023-06-30')).toBeUndefined()
    expect(validIso('2032-06-30')).toBeUndefined()
  })
  it('biçim dışı reddedilir', () => {
    expect(validIso('30.06.2026')).toBeUndefined()
    expect(validIso(20260630)).toBeUndefined()
    expect(validIso(null)).toBeUndefined()
  })
})

describe('validType — enum kilidi', () => {
  it('geçerli türler normalize edilir', () => {
    expect(validType('cekilis')).toBe('cekilis')
    expect(validType(' EK-KATKI ')).toBe('ek-katki')
    expect(validType('hediye')).toBe('hediye')
    expect(validType('tavsiye')).toBe('tavsiye')
    expect(validType('hosgeldin')).toBe('hosgeldin')
    expect(validType('taksit')).toBe('taksit')
    expect(validType('sadakat')).toBe('sadakat')
  })
  it('bilinmeyen tür diger olur', () => {
    expect(validType('jackpot')).toBe('diger')
    expect(validType('bonus')).toBe('diger') // 'bonus' kaldırıldı → 'hediye'ye eritildi
    expect(validType(undefined)).toBeUndefined() // boş → mevcut türü EZME
  })
})

describe('cleanStr', () => {
  it('açılı ayraçları söker, boşlukları sıkıştırır', () => {
    expect(cleanStr('  <b>2.500   TL</b> ödül ', 50)).toBe('b2.500 TL/b ödül')
  })
  it('3 karakterden kısa girdi undefined', () => {
    expect(cleanStr('ab', 50)).toBeUndefined()
    expect(cleanStr(42, 50)).toBeUndefined()
  })
  it('taşan metin kelime sınırında kesilir ve … alır', () => {
    const out = cleanStr('bir iki üç dört beş altı yedi sekiz dokuz on', 20)
    expect(out.endsWith('…')).toBe(true)
    expect(out.length).toBeLessThanOrEqual(21)
    expect(out).not.toMatch(/\s…$/)
  })
})

describe('shortenReward — asla yarıda kalmaz', () => {
  it('kısa ödül olduğu gibi kalır', () => {
    expect(shortenReward('2.500 TL hediye')).toBe('2.500 TL hediye')
  })
  it('taşan ödül son TAM kalemde kesilir ve "vb." ile biter (… ile değil)', () => {
    const long =
      'MacBook Air, iPhone 16, iPad Pro, AirPods Max, Apple Watch Ultra, Samsung Galaxy S25, ' +
      'PlayStation 5 Pro, Nintendo Switch 2, Dyson süpürge, Philips airfryer, Tefal ütü seti, ' +
      'Arzum kahve makinesi ve daha onlarca teknoloji ürününden biri sizin olabilir'
    const out = shortenReward(long)
    expect(out.endsWith('vb.')).toBe(true)
    expect(out).not.toContain('…')
  })
})

describe('stripDates — action içinden tarih ayıklama', () => {
  it('Türkçe uzun tarihi, ona bağlı edatla ("tarihinden önce") birlikte temizler', () => {
    // Eski beklenti "tarihinden önce sözleşme açın" kırık bir parçaydı (bulgu #22).
    expect(stripDates('1 Haziran 2026 tarihinden önce sözleşme açın')).toBe('sözleşme açın')
  })
  it('sayısal tarihi ve yalın yılı (edatıyla) temizler', () => {
    expect(stripDates('30.06.2026 son gün, 2026 boyunca geçerli')).toBe('son gün, geçerli')
  })
  it('boş parantez ve çift boşluk kalıntısı bırakmaz', () => {
    const out = stripDates('Sözleşme açın (30.06.2026) ve talimat verin')
    expect(out).toBe('Sözleşme açın ve talimat verin')
  })
  it('temizleme sonrası anlamsız kalan metin undefined', () => {
    expect(stripDates('30.06.2026')).toBeUndefined()
  })
})

describe('normalizeSocialAnalysis — sosyal gönderi analizi kanonikleştirme', () => {
  it('tam çıktıyı normalize eder (boolean zorlar, temaları kırpar)', () => {
    const out = normalizeSocialAnalysis({
      topic: 'Babalar Günü kutlaması',
      isCampaign: false,
      campaignSummary: null,
      tone: 'kutlama',
      themes: ['babalar günü', 'aile', 'duygusal', 'sevgi', 'baba', 'fazlalık'],
      hasOffer: 0,
      offerDetail: null,
      cta: null,
    })
    expect(out.isCampaign).toBe(false)
    expect(out.hasOffer).toBe(false) // 0 → false
    expect(out.themes).toHaveLength(5) // en çok 5
    expect(out.tone).toBe('kutlama')
    expect(out.campaignSummary).toBe(null)
  })

  it('kampanya gönderisini alan dolu işler', () => {
    const out = normalizeSocialAnalysis({
      topic: 'Yeni BES çekilişi',
      isCampaign: 1,
      campaignSummary: 'Yeni BES açanlar tatil çekilişine katılır.',
      tone: 'satış/kampanya',
      themes: ['emeklilik', 'çekiliş'],
      hasOffer: true,
      offerDetail: '₺100.000 tatil çeki çekilişi',
      cta: 'Profildeki bağlantıdan başvur',
    })
    expect(out.isCampaign).toBe(true)
    expect(out.hasOffer).toBe(true)
    expect(out.offerDetail).toContain('₺')
    expect(out.themes).toEqual(['emeklilik', 'çekiliş'])
  })

  it('boş/geçersiz girdi → {}', () => {
    expect(normalizeSocialAnalysis(null)).toEqual({})
    expect(normalizeSocialAnalysis(undefined)).toEqual({})
    expect(normalizeSocialAnalysis('x')).toEqual({})
  })

  it('themes dizi değilse boş diziye düşer; kısa string alanlar null olur', () => {
    const out = normalizeSocialAnalysis({ themes: 'emeklilik', topic: 'ab' })
    expect(out.themes).toEqual([])
    expect(out.topic).toBe(null) // cleanStr 3 krk altını eler → null
  })
})

import { numbersIn, isGrounded, dedupeSummary, validIso as vIso, cleanStr as cStr } from '../scripts/llm-validate.mjs'

describe('llm-validate — denetim regresyonları', () => {
  it('validIso takvim dışı günü reddeder', () => {
    expect(vIso('2026-02-31')).toBeUndefined()
    expect(vIso('2026-02-28')).toBe('2026-02-28')
  })
  it('cleanStr min parametresi ("%5" metric korunur)', () => {
    expect(cStr('%5', 48, 2)).toBe('%5')
    expect(cStr('a​b​c', 10)).toBe('abc')
  })
  it('stripDates tutarı korur, ay-süre ifadesini atar', () => {
    expect(stripDates('₺2050 ve 2050 TL ödülü al')).toBe('₺2050 ve 2050 TL ödülü al')
    expect(stripDates('Nisan ayı boyunca online kanaldan BES aç')).toBe('online kanaldan BES aç')
  })
  it('validAction tutarı ayıklar ve 14 kelimeye keser', () => {
    expect(validAction('Aynı ay içinde minimum ₺2.000 katkı payı ile BES başlat')).toBe(
      'Aynı ay içinde BES başlat',
    )
  })
  it('numbersIn / isGrounded: kaynakta olmayan tutar uydurmadır', () => {
    expect([...numbersIn('2.500 TL ve 1,5 milyon TL')]).toEqual(expect.arrayContaining([2500, 1500000]))
    expect(isGrounded('İlk prim ₺2.500 hediye', 'ilk primde 2.500 TL hediye')).toBe(true)
    expect(isGrounded('₺100.000 tatil çeki', '100 bin TL değerinde tatil çeki')).toBe(true)
    expect(isGrounded('₺5.000 hediye', 'ilk primde 2.500 TL hediye')).toBe(false)
    expect(isGrounded('6 ay boyunca', 'kampanya metni')).toBe(true) // <10 kontrol dışı
  })
  it('dedupeSummary ödülü tekrar eden özeti düşürür', () => {
    expect(
      dedupeSummary('Pazarama tatil çeki çekilişi ₺100.000', '₺100.000 değerinde Pazarama tatil çeki çekilişi'),
    ).toBeUndefined()
    expect(dedupeSummary('Yeni BES açanlara özel', '₺100.000 tatil çeki')).toBe('Yeni BES açanlara özel')
  })
})

// — 2. tur denetim bulguları (kod-düzeyi "uydurma yok" + action güvenlik ağı) —

describe('isGrounded — Türkçe sayı biçimleri (bulgu #4: doğru ödül düşürülmesin)', () => {
  it('kuruşlu kaynak "2.500,00 TL" → çıktı "₺2.500" kaynakta sayılır', () => {
    expect(isGrounded('İlk prim ₺2.500 hediye', 'ilk katkı payı ödemesinde 2.500,00 TL hediye')).toBe(true)
  })
  it('BÜYÜK HARF "100 BİN TL\'YE VARAN" / "1,5 MİLYON" çarpanı tanınır', () => {
    expect(isGrounded('₺100.000 değerinde tatil çeki', "100 BİN TL'YE VARAN TATİL ÇEKİ")).toBe(true)
    expect(isGrounded('₺1.500.000 ödül havuzu', '1,5 MİLYON TL ÖDÜL HAVUZU')).toBe(true)
    // ASCII büyük harf (I) ile yazılmış "BIN" de çarpandır
    expect(isGrounded('₺100.000 hediye', '100 BIN TL HEDIYE')).toBe(true)
  })
  it('boşlukla ayrılmış komşu sayılar YAPIŞTIRILMAZ (PDF kademe tablosu)', () => {
    const table = 'Kademe Katkı Hediye 1 1.000 100 2 2.500 250 3 5.000 500'
    expect(isGrounded('₺1.000-₺5.000 katkıya ₺100-₺500 hediye', table)).toBe(true)
    expect(isGrounded('₺2.500 ödül', 'Ödül 2.500 150 kişiye')).toBe(true)
  })
  it('çıktıdaki "₺100 bin" yalnız çarpılmış değerle (100.000) denetlenir', () => {
    expect(isGrounded('₺100 bin tatil çeki', '100.000 TL tatil çeki')).toBe(true)
    // ...ve çıplak "100" kaynakta yoksa da geçer; ama 100 bin kaynakta 10 bin ise geçmez
    expect(isGrounded('₺100 bin tatil çeki', '10.000 TL tatil çeki')).toBe(false)
  })
  it('noktalı ondalık çarpan "1.5 milyon" = 1.500.000', () => {
    expect(isGrounded('₺1.500.000 ödül', '1.5 milyon TL ödül')).toBe(true)
    expect(isGrounded('₺5.000.000 ödül', '1.5 milyon TL ödül')).toBe(false)
  })
  it('sayısal tarih "30.06.2026" gün/ay/yıl olarak ayrışır (yıl yapışmaz)', () => {
    expect(isGrounded('2026 Yaz Kampanyası', 'son katılım 30.06.2026')).toBe(true)
  })
  it('uydurma tutar hâlâ yakalanır', () => {
    expect(isGrounded('₺5.000 hediye', 'ilk katkı payı ödemesinde 2.500,00 TL hediye')).toBe(false)
    expect(isGrounded('₺25.000 hediye', '2.500 TL hediye')).toBe(false)
  })
  it('numbersIn sayısal DEĞER kümesi döndürür', () => {
    const s = numbersIn('2.500,00 TL ve 1,5 milyon TL')
    expect(s.has(2500)).toBe(true)
    expect(s.has(1500000)).toBe(true)
    // çarpanlı ifadenin çıplak mantisi ayrıca sayılmaz
    expect(s.has(1.5)).toBe(false)
  })
})

describe('stripDates — kırık parça bırakmaz (bulgu #22)', () => {
  it("tarih + kesme-ekli edat birlikte gider (\"2026'ya kadar\")", () => {
    expect(stripDates("30 Haziran 2026'ya kadar yeni BES sözleşmesi aç")).toBe('yeni BES sözleşmesi aç')
    expect(stripDates("30.06.2026'ya kadar yeni BES sözleşmesi aç")).toBe('yeni BES sözleşmesi aç')
  })
  it('gün aralığı + "arasında" gider', () => {
    expect(stripDates('5-30 Haziran 2026 arasında BES aç')).toBe('BES aç')
    expect(stripDates('1 Haziran 2026 - 30 Haziran 2026 tarihleri arasında BES aç')).toBe('BES aç')
  })
  it("yılsız tarih (\"30 Haziran'a kadar\") da temizlenir", () => {
    expect(stripDates("30 Haziran'a kadar BES sözleşmesi aç")).toBe('BES sözleşmesi aç')
    expect(stripDates("Haziran sonuna kadar BES sözleşmesi aç")).toBe('BES sözleşmesi aç')
  })
  it('bilinmeyen kalıp kesme işaretiyle başlayan parça bırakırsa eylem DÜŞER', () => {
    expect(stripDates("2026'nın ilk yarısı içinde BES aç")).not.toMatch(/^['’]/)
  })
  it('tutar korunur (yıl benzeri ₺/TL tutarı silinmez)', () => {
    expect(stripDates('₺2050 ve 2050 TL ödülü al')).toBe('₺2050 ve 2050 TL ödülü al')
  })
})

describe('validAction — tutar ayıklama metni bozmaz (bulgu #52)', () => {
  it('karşılaştırma eki tutarla birlikte gider ("3.000 TL üzeri")', () => {
    expect(validAction('Ayda 3.000 TL üzeri katkı yap')).toBe('Ayda katkı yap')
    expect(validAction('1.000 TL ve üzeri katkı payıyla BES aç')).toBe('BES aç')
  })
  it('"N bin TL" ve "yüzde N" tutarları da ayıklanır', () => {
    expect(validAction('100 bin TL birikim yap ve BES aç')).toBe('birikim yap ve BES aç')
    expect(validAction('Yüzde 25 indirim için hayat poliçesi başlat')).toBe('indirim için hayat poliçesi başlat')
  })
})

describe('shortenReward — modelin yazdığı "…" kesilme sayılmaz (bulgu #50)', () => {
  it('kısa ödülde sondaki "…" atılır, fayda sözcüğü KORUNUR', () => {
    expect(shortenReward('İlk prim ₺2.500 hediye…')).toBe('İlk prim ₺2.500 hediye')
    expect(shortenReward("Yeni BES'e ₺1.000 ek katkı...")).toBe("Yeni BES'e ₺1.000 ek katkı")
  })
  it('gerçekten uzun ödül hâlâ son tam kalemde "vb." ile kesilir', () => {
    const long =
      'MacBook Air, iPhone 16, iPad Pro, AirPods Max, Apple Watch Ultra, Samsung Galaxy S25, ' +
      'PlayStation 5 Pro, Nintendo Switch 2, Dyson süpürge, Philips airfryer ve daha fazlası…'
    const out = shortenReward(long)
    expect(out.endsWith(' vb.')).toBe(true)
    expect(out.length).toBeLessThanOrEqual(115)
  })
})

// — 2. inceleme (grup C) bulguları: regresyon kilitleri + yeni davranış —

import { countsIn, countsGrounded } from '../scripts/llm-validate.mjs'

const parensBalanced = (s) => s.split('(').length === s.split(')').length

describe('numbersIn / isGrounded — virgül binlik ÇIKTI tarafında da tam sayı (2. inceleme #1)', () => {
  const SRC = 'ilk katkı payı ödemesinde 2.500 TL hediye'
  it('uydurma "₺5,000" / "₺1,000,000" artık yakalanır', () => {
    expect(isGrounded('Yeni BES’e ₺5,000 hediye', SRC)).toBe(false)
    expect(isGrounded('₺1,000,000 ödül', SRC)).toBe(false)
    // kaynakta yalnız "10" geçmesi "₺10,000"ı dayanaklı kılmaz
    expect(isGrounded('₺10,000 ödül', '10 ay boyunca 2.500 TL')).toBe(false)
  })
  it('değer kümesi: "5,000" → 5000, "1,000,000" → 1000000 (parçalar sayılmaz)', () => {
    expect([...numbersIn('₺5,000')]).toEqual([5000])
    expect([...numbersIn('1,000,000')]).toEqual([1000000])
    expect([...numbersIn('₺5,000.')]).toEqual([5000])
  })
  it('kaynakta geçen tutar virgül binlikle yazılsa da dayanaklıdır', () => {
    expect(isGrounded('₺2,500 hediye', '2.500 TL hediye')).toBe(true)
  })
  it('virgüllü ONDALIK değişmedi ("%1,5", "2.500,50")', () => {
    expect(isGrounded('%1,5 getiri ve ₺15', 'yüzde 1,5 ve 15 TL')).toBe(true)
    expect(numbersIn('2.500,50 TL').has(2500.5)).toBe(true)
    expect(isGrounded('İlk prim ₺2.500 hediye', 'ilk katkı payı ödemesinde 2.500,00 TL hediye')).toBe(true)
  })
  it('bileşik "2 bin 500 TL" = 2.500 (doğru "₺2.500" düşmez); para birimi yoksa birleştirilmez', () => {
    expect(isGrounded('₺2.500 hediye', '2 bin 500 TL hediye')).toBe(true)
    expect([...numbersIn('2 bin 500 TL')]).toEqual([2500])
    expect(isGrounded('₺2 bin 500 TL hediye', '2.500 TL hediye')).toBe(true)
    const s = numbersIn('100 bin 12 ay')
    expect(s.has(100000)).toBe(true)
    expect(s.has(12)).toBe(true)
  })
})

describe('countsIn / countsGrounded — sayım bağlamı (2. inceleme #2)', () => {
  it('firma/kampanya/tane/adet ve parantez sayımlarını bulur, tutarı sayım saymaz', () => {
    expect([...countsIn('Bu hafta 12 firma 30 kampanya sunuyor; en çok kampanya Garanti BBVA Emeklilik (15).')]).toEqual([12, 30, 15])
    expect([...countsIn('Sektörde 20 firma aktif; 25 kampanyanın 18 tanesi ek katkı.')]).toEqual([20, 25, 18])
    expect([...countsIn("8 emeklilik şirketi, 6'şar kampanya, aktif kampanya sayısı 31")]).toEqual([8, 6, 31])
    expect([...countsIn('₺2.500 kampanyası ve 2.500 TL kampanya; önümüzdeki 1 hafta içinde')]).toEqual([])
  })
  it('eşik YOK: küçük sayım da kesin sayımla eşleşmeli', () => {
    expect(countsGrounded('9 firma aktif', new Set([8]))).toBe(false)
    expect(countsGrounded('8 firma aktif, 10 yeni kampanya', new Set([8, 10]))).toBe(true)
  })
})

describe('stripDates — günsüz ay kalıpları artık parça bırakmaz (2. inceleme #3)', () => {
  it.each([
    ["Haziran 2026'dan sonra BES aç", 'BES aç'],
    ["Haziran'dan önce BES sözleşmesi aç", 'BES sözleşmesi aç'],
    ["Kasım'ın sonuna kadar BES aç", 'BES aç'],
    ['Ocak ayı boyunca ve sonrasında katkı yap', 'katkı yap'],
    ['Haziran ayında BES sözleşmesi aç', 'BES sözleşmesi aç'],
    ['Mart ayına kadar BES aç', 'BES aç'],
    ["Aralık 2026'ya kadar BES aç", 'BES aç'],
    ['Aralık içinde BES aç', 'BES aç'],
    ["en geç 30 Haziran'a kadar BES aç", 'BES aç'],
    ["BES aç ve Haziran'da ödeme yap", 'BES aç ve ödeme yap'],
  ])('%s → %s', (input, out) => {
    expect(stripDates(input)).toBe(out)
  })
  it('REGRESYON: cins isim "aralık" (zaman aralığı) silinmez — HEAD çıktısı korunur', () => {
    expect(stripDates('Belirli aralık içinde katkı yap')).toBe('Belirli aralık içinde katkı yap')
  })
  it('işaretsiz yalın ay adı (kampanya adı) silinmez', () => {
    expect(stripDates("Haziran Kampanyası'na katıl")).toBe("Haziran Kampanyası'na katıl")
  })
  it('"2000 puan" gibi miktar yıl sayılmaz', () => {
    expect(stripDates('2000 puan kazanmak için BES aç')).toBe('2000 puan kazanmak için BES aç')
  })
  it('kesmeyle başlayan artık kalırsa eylem DÜŞER (dal gerçekten çalışır)', () => {
    expect(stripDates('30 Haziran ’a kadar BES aç')).toBeUndefined()
  })
})

describe('validAction — yalın "katkı payı" fiilin nesnesidir, silinmez (2. inceleme #4)', () => {
  it('REGRESYON: nesne korunur', () => {
    expect(validAction('Ayda 500 TL ve üstü katkı payı öde')).toBe('Ayda katkı payı öde')
    expect(validAction('minimum ₺2.000 katkı payı ödeyerek BES aç')).toBe('katkı payı ödeyerek BES aç')
    // gerçek geçmiş eylemi (campaigns.generated.json): eskiden "… başlatıp yatırmak"
    expect(validAction("AgeSA Mobil'den yeni BES sözleşmesi başlatıp minimum 3.000 TL katkı payı yatırmak")).toBe(
      "AgeSA Mobil'den yeni BES sözleşmesi başlatıp katkı payı yatırmak",
    )
  })
  it('araç hâli ("katkı payıyla", "katkı payı ile", "katkı payınızla") tutarla gider', () => {
    expect(validAction('1.000 TL ve üzeri katkı payıyla BES aç')).toBe('BES aç')
    expect(validAction('Aynı ay içinde minimum ₺2.000 katkı payı ile BES başlat')).toBe('Aynı ay içinde BES başlat')
    expect(validAction('₺500 katkı payınızla BES aç')).toBe('BES aç')
  })
  it('"ve üzeri tutarda" ölçü sözü tutarla gider (gerçek geçmiş eylemi)', () => {
    expect(
      validAction("Akbank Mobil'den Akbanklı Kadınlar Platformuna gelip 1.500 TL ve üzeri tutarda Bireysel Emeklilik Sözleşmesi başlatmak"),
    ).toBe("Akbank Mobil'den Akbanklı Kadınlar Platformuna gelip Bireysel Emeklilik Sözleşmesi başlatmak")
  })
  it('REGRESYON: ≤16 kelime OLDUĞU GİBİ kalır (HEAD davranışı; 15 kelimelik gerçek eylem fiilini yitirmez)', () => {
    const real = 'Dijital kanallardan Prim İadeli Hayat Sigortası başlat ve Garanti BBVA Bireysel Bonus kartı ile öde'
    expect(validAction(real)).toBe(real)
  })
  it('kesilen uzun eylem sarkan bağlaçla bitmez', () => {
    const out = validAction(
      "Pazarama Sigorta aracılığıyla yeni bireysel emeklilik hesabı açmak, aylık düzenli katkı payını minimum 3.000 TL ve üzerinde belirlemek ve Pazarama'da minimum 2.000 TL harcama yapmak",
    )
    expect(out).toBe('Pazarama Sigorta aracılığıyla yeni bireysel emeklilik hesabı açmak, aylık düzenli katkı payını belirlemek')
  })
})

describe('shortenReward — parantez dengesi (2. inceleme #7)', () => {
  it('") " sınırında kapanış parantezi korunur', () => {
    const out = shortenReward(
      'MacBook Air (2 adet), iPhone 16 (3 adet), iPad Pro (5 adet), AirPods Max (10 adet) ve onlarca teknoloji ürününden biri sizin olabilir burada',
    )
    expect(out).toBe('MacBook Air (2 adet), iPhone 16 (3 adet), iPad Pro (5 adet), AirPods Max (10 adet) vb.')
    expect(parensBalanced(out)).toBe(true)
  })
  it('kesim parantez İÇİNDE kaldıysa "vb." parantezi kapatır', () => {
    const out = shortenReward(
      'Ödül havuzu (MacBook Air, iPhone 16, iPad Pro, AirPods Max, Apple Watch Ultra, Samsung Galaxy S25, PlayStation 5 Pro, Nintendo Switch 2) ve daha fazlası',
    )
    expect(out).toBe('Ödül havuzu (MacBook Air, iPhone 16, iPad Pro, AirPods Max, Apple Watch Ultra, Samsung Galaxy S25 vb.)')
    expect(parensBalanced(out)).toBe(true)
  })
})
