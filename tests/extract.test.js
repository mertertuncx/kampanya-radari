import { describe, it, expect } from 'vitest'
import { parseDateRange, pickMetric, bodyText, pickSummary } from '../scripts/extract.mjs'

describe('parseDateRange', () => {
  it('sayısal çift (gg.aa.yyyy - gg.aa.yyyy)', () => {
    expect(parseDateRange('Kampanya 01.06.2026 - 30.06.2026 tarihleri arasında')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
  })
  it('eğik çizgili ve tek haneli (g/a/yyyy)', () => {
    expect(parseDateRange('1/6/2026 - 30/6/2026')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
  })
  it('Türkçe metin çifti (gg Ay yyyy)', () => {
    expect(parseDateRange('1 Haziran 2026 – 30 Haziran 2026 arasında geçerli')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
  })
  it('aksansız ay adları (subat/agustos)', () => {
    expect(parseDateRange('15 subat 2026 ile 15 agustos 2026 arasi')).toEqual({
      startDate: '2026-02-15',
      endDate: '2026-08-15',
    })
  })
  it('ters sırada verilmiş aralık takas edilir', () => {
    expect(parseDateRange('30.06.2026 - 01.06.2026')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
  })
  it('süresi DOLMUŞ (geçmiş) tarih KORUNUR → expired filtresi arşivler', () => {
    // Eski davranış bitiş<2025 tarihleri tümden atıyordu → 2022'de biten kampanya
    // "tarihsiz/Güncel" görünüyordu (kullanıcı bug'ı). Artık geçerli geçmiş tarih tutulur.
    expect(parseDateRange('Başlangıç ve Bitiş Tarihi: 03.06.2021 - 22.12.2022')).toEqual({
      startDate: '2021-06-03',
      endDate: '2022-12-22',
    })
    expect(parseDateRange('01.01.2024 - 31.12.2024')).toEqual({
      startDate: '2024-01-01',
      endDate: '2024-12-31',
    })
  })
  it('AÇIKÇA hatalı yıl (mis-parse: <2015 / >2035) yok sayılır', () => {
    expect(parseDateRange('01.01.1999 - 31.12.2003')).toEqual({})
    expect(parseDateRange('01.01.2050 - 31.12.2099')).toEqual({})
  })
  it('paylaşılan-ay aralığı: "5-30 Haziran 2026"', () => {
    expect(parseDateRange('Kampanya 5-30 Haziran 2026 tarihleri arasında geçerli')).toEqual({
      startDate: '2026-06-05',
      endDate: '2026-06-30',
    })
  })
  it('bağlam ipuçlu TEK bitiş tarihi (son katılım/…tarihine kadar) çıkar', () => {
    expect(parseDateRange('Son katılım 30 Haziran 2026.')).toEqual({ endDate: '2026-06-30' })
    expect(parseDateRange('Kampanya 31.12.2026 tarihine kadar geçerlidir.')).toEqual({
      endDate: '2026-12-31',
    })
  })
  it('bağlam ipucu YOKSA tek tarih çıkarılmaz (yanlış tarih riski)', () => {
    expect(parseDateRange('Detayda geçen 15 Mart 2026 tarihli duyuru')).toEqual({})
  })
  // Sınır RANGE_GAP_MAX = 30 karakter (eski ad "18 karakter" diyordu ama kod 30'du
  // ve sınır hiç test edilmiyordu).
  it('tarihler arası boşluk TAM 30 karakterse aralık eşleşir', () => {
    const gap = ' - ' + 'x'.repeat(27) // 30 karakter, rakamsız, "-" ayraçlı
    expect(gap).toHaveLength(30)
    expect(parseDateRange(`01.06.2026${gap}30.06.2026`)).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
  })
  it('tarihler arası boşluk 31 karakterse aralık eşleşmez', () => {
    const gap = ' - ' + 'x'.repeat(28)
    expect(gap).toHaveLength(31)
    expect(parseDateRange(`01.06.2026${gap}30.06.2026`)).toEqual({})
  })
  it('boş/null girdide boş nesne', () => {
    expect(parseDateRange('')).toEqual({})
    expect(parseDateRange(null)).toEqual({})
  })
})

describe('pickMetric', () => {
  it('yüzde yakalar', () => {
    expect(pickMetric('BES katkısında %25 artış')).toBe('%25')
  })
  it('binlik ayraçlı TL yakalar', () => {
    expect(pickMetric('Toplam 2.500 TL ödül')).toBe('2.500 TL')
  })
  it('puan yakalar', () => {
    expect(pickMetric('5.000 puan hediye')).toBe('5.000 puan')
  })
  it('"bin TL" biçimini yakalar', () => {
    expect(pickMetric('100 bin TL ödül havuzu')).toBe('100 bin TL')
  })
  it('rakam yoksa undefined', () => {
    expect(pickMetric('Sürpriz hediyeler sizi bekliyor')).toBeUndefined()
  })
  it('birden çok kaynaktan ilkini alır', () => {
    expect(pickMetric('Başlıkta %10', 'gövdede 9.999 TL')).toBe('%10')
  })
})

describe('bodyText — gürültü temizliği', () => {
  it('çerez/nav/header gürültüsünü atar, ana içeriği tutar', () => {
    const html = `<html><body>
      <div class="cookie-banner">Çerezleri kabul edin lütfen bu metin çok uzun</div>
      <nav>Ana menü linkleri</nav>
      <main><p>Kampanya 01.06.2026 - 30.06.2026 arasında geçerlidir.</p></main>
      <footer>Telif</footer>
    </body></html>`
    const text = bodyText(html)
    expect(text).toContain('01.06.2026')
    expect(text).not.toContain('Çerezleri')
    expect(text).not.toContain('Ana menü')
    expect(text).not.toContain('Telif')
  })
  it('main yoksa body metnine düşer', () => {
    expect(bodyText('<body><p>düz içerik</p></body>')).toBe('düz içerik')
  })
})

describe('pickSummary', () => {
  it('og:description önceliklidir', () => {
    const html =
      '<head><meta property="og:description" content="OG özeti burada yer alır">' +
      '<meta name="description" content="meta özeti"></head>'
    expect(pickSummary(html)).toBe('OG özeti burada yer alır')
  })
  it('çok kısa açıklama elenir', () => {
    expect(pickSummary('<head><meta name="description" content="kısa"></head>')).toBeUndefined()
  })
})

describe('parseDateRange — denetim regresyonları', () => {
  it('kısmi aralık: yıl yalnız sonda ("1 Haziran - 30 Haziran 2026")', () => {
    expect(parseDateRange('1 Haziran - 30 Haziran 2026')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
  })
  it('kısmi aralık: farklı aylar ("25 Mayıs - 15 Haziran 2026")', () => {
    expect(parseDateRange('25 Mayıs - 15 Haziran 2026')).toEqual({
      startDate: '2026-05-25',
      endDate: '2026-06-15',
    })
  })
  it('kısmi aralık yıl dönümü ("15 Aralık - 15 Ocak 2027")', () => {
    expect(parseDateRange('15 Aralık - 15 Ocak 2027')).toEqual({
      startDate: '2026-12-15',
      endDate: '2027-01-15',
    })
  })
  it('BÜYÜK HARF Türkçe ay adı ("15 EKİM 2026 - 30 EKİM 2026")', () => {
    expect(parseDateRange('15 EKİM 2026 - 30 EKİM 2026')).toEqual({
      startDate: '2026-10-15',
      endDate: '2026-10-30',
    })
  })
  it('takvimde olmayan gün reddedilir (13. ay, 31 Şubat)', () => {
    expect(parseDateRange('01.13.2026 - 31.13.2026')).toEqual({})
    expect(parseDateRange('31.02.2026 - 15.03.2026')).toEqual({})
  })
  it('ayraçsız iki ilgisiz tarih aralık sayılmaz; "son tarih" bitiş ipucudur', () => {
    expect(parseDateRange('Yayın tarihi: 03.05.2025 Son tarih 30.06.2026')).toEqual({
      endDate: '2026-06-30',
    })
  })
  it('"… tarihinden … tarihine kadar" aralıktır', () => {
    expect(parseDateRange('01.07.2026 tarihinden 31.07.2026 tarihine kadar')).toEqual({
      startDate: '2026-07-01',
      endDate: '2026-07-31',
    })
  })
})

describe('pickMetric — denetim regresyonları', () => {
  it('binlik ayraçsız ve 1.000 altı tutarlar', () => {
    expect(pickMetric('2500 TL hediye')).toBe('2500 TL')
    expect(pickMetric('500 ₺ hediye')).toBe('500 ₺')
  })
})

describe('bodyText — sayfa sarmalayıcısı silinmez', () => {
  it('<body class="menu-open"> içeriği korunur', () => {
    expect(bodyText('<body class="menu-open"><main>kampanya metni</main></body>')).toBe(
      'kampanya metni',
    )
  })
  it('main’i saran "modal" sınıflı kap silinmez', () => {
    expect(
      bodyText('<body><div class="page-modal-wrap"><main>kampanya metni</main></div></body>'),
    ).toBe('kampanya metni')
  })
  it('içeriğin tamamını taşıyan "overlay" sarmalayıcı silinmez', () => {
    expect(
      bodyText('<body><div class="overlay-root"><p>kampanya metni burada</p></div></body>'),
    ).toBe('kampanya metni burada')
  })
  it('gerçek çerez banner’ı yine atılır', () => {
    const html =
      '<body><div class="cookie-banner">çerez metni</div>' +
      '<p>asıl kampanya içeriği uzun uzun anlatılıyor</p></body>'
    expect(bodyText(html)).toBe('asıl kampanya içeriği uzun uzun anlatılıyor')
  })
})

describe('parseDateRange — ikinci tur denetim regresyonları', () => {
  it('"son güncelleme" bir bitiş ipucu değildir; güncellenme tarihi yok sayılır (#10)', () => {
    expect(
      parseDateRange('Son güncelleme: 03.05.2025. Kampanya 30.06.2026 tarihine kadar geçerlidir.'),
    ).toEqual({ endDate: '2026-06-30' })
    expect(parseDateRange('Son güncelleme: 03.05.2025')).toEqual({})
    expect(parseDateRange('Son günü 30.06.2026')).toEqual({ endDate: '2026-06-30' })
  })

  it('paylaşılan-ay aralığı yıl/telefon rakamından gün UYDURMAZ (#11)', () => {
    expect(parseDateRange('Kampanya dönemi: Mayıs 2026 – 20 Haziran 2026')).toEqual({})
    expect(parseDateRange('31 Haziran 2026 - 15 Temmuz 2026')).toEqual({})
    expect(parseDateRange('31 Şubat 2026 - 15 Mart 2026')).toEqual({})
    expect(parseDateRange('© 2026 - 30 Haziran 2026')).toEqual({})
    expect(parseDateRange('0850 222 0 724 - 15 Haziran 2026 tarihine kadar')).toEqual({
      endDate: '2026-06-15',
    })
  })
  it('ters sıralı paylaşılan-ay aralığı sessizce takas EDİLMEZ (#11)', () => {
    expect(parseDateRange('30-5 Haziran 2026')).toEqual({})
  })

  it('açık son-katılım tarihi, ONDAN SONRA başlayan ödeme/çekiliş penceresine yenilmez (#12)', () => {
    expect(
      parseDateRange(
        'Son katılım tarihi 30.06.2026. Hediyeler 5-10 Temmuz 2026 tarihlerinde hesaplara yüklenecektir.',
      ),
    ).toEqual({ endDate: '2026-06-30' })
    expect(
      parseDateRange('son başvuru 30 Haziran 2026. Çekiliş 15 Temmuz - 20 Temmuz 2026'),
    ).toEqual({ endDate: '2026-06-30' })
    expect(
      parseDateRange(
        'Son katılım tarihi 30.06.2026. Ödemeler 05.07.2026 - 10.07.2026 tarihlerinde yapılır.',
      ),
    ).toEqual({ endDate: '2026-06-30' })
  })
  it('kampanya dönemi aralığı son-katılım tarihini kapsıyorsa başlangıç korunur, bitiş = son katılım', () => {
    expect(parseDateRange('Kampanya 01.06.2026 - 30.09.2026. Son başvuru 31.08.2026')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-08-31',
    })
    expect(
      parseDateRange('Kampanya 01.06.2026 - 30.06.2026 tarihleri arasında. Son katılım 30.06.2026'),
    ).toEqual({ startDate: '2026-06-01', endDate: '2026-06-30' })
  })

  it('"ve"/"ile" ancak "arasında" ile aralıktır; ayrık tarih listesi aralık değildir (#13, #37)', () => {
    expect(
      parseDateRange(
        'Çekilişler 15.07.2026 ve 15.08.2026 tarihlerinde yapılacaktır. Kampanya 30.09.2026 tarihine kadar',
      ),
    ).toEqual({ endDate: '2026-09-30' })
    expect(
      parseDateRange(
        'Çekilişler 15.06.2026 ve 30.06.2026 tarihlerinde yapılacaktır. Son katılım tarihi 31.07.2026.',
      ),
    ).toEqual({ endDate: '2026-07-31' })
    expect(parseDateRange('01.06.2026 ve 30.06.2026 tarihleri arasında')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
  })
  it('aynı ayraçla zincirlenmiş üç tarih bir LİSTEDİR, aralık değil (#13)', () => {
    expect(parseDateRange('Çekiliş tarihleri: 15.07.2026 - 15.08.2026 - 15.09.2026')).toEqual({})
  })
  it('virgülle ayrılmış iki dönem: ilk dönem aralıktır', () => {
    expect(parseDateRange('01.06.2026 - 30.06.2026, 01.07.2026 - 31.07.2026')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
  })
  it('yayın tarihi ve "tarihli duyuru" kampanya başlangıcı sayılmaz (#13)', () => {
    expect(parseDateRange('Yayın tarihi: 03.05.2025 - Son katılım tarihi 30.06.2026')).toEqual({
      endDate: '2026-06-30',
    })
    expect(
      parseDateRange('10.06.2026 tarihli duyuru ile 30.06.2026 tarihine kadar uzatılmıştır'),
    ).toEqual({ endDate: '2026-06-30' })
  })

  it('tarihin yanındaki günün saati aralığı ve bitiş ipucunu bozmaz (#19)', () => {
    expect(
      parseDateRange('Kampanya 01.06.2026 09:00 - 30.06.2026 23:59 arasında geçerlidir'),
    ).toEqual({ startDate: '2026-06-01', endDate: '2026-06-30' })
    expect(parseDateRange("Kampanya 30.06.2026 saat 23:59'a kadar geçerlidir")).toEqual({
      endDate: '2026-06-30',
    })
    // Saatli aralık bulunduğunda sonraki "…tarihine kadar" (yükleme) bitişi EZMEZ.
    expect(
      parseDateRange(
        'Kampanya 01.06.2026 09:00 - 30.06.2026 23:59 arasında. Hediyeler 31.07.2026 tarihine kadar yüklenir.',
      ),
    ).toEqual({ startDate: '2026-06-01', endDate: '2026-06-30' })
  })

  it('ASCII büyük harf ay adları (NISAN/HAZIRAN/EKIM) tanınır (#46)', () => {
    expect(parseDateRange('1 EKIM 2026 - 30 EKIM 2026')).toEqual({
      startDate: '2026-10-01',
      endDate: '2026-10-30',
    })
    expect(parseDateRange('1 NISAN 2026 - 30 NISAN 2026')).toEqual({
      startDate: '2026-04-01',
      endDate: '2026-04-30',
    })
    expect(parseDateRange('1 HAZIRAN 2026 - 30 HAZIRAN 2026')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
  })
  it('etiketli başlangıç ve "başlayıp/itibaren" başlangıç tarihi yakalanır (#46)', () => {
    expect(
      parseDateRange('Kampanya Başlangıç Tarihi: 01.06.2026 Kampanya Bitiş Tarihi: 30.06.2026'),
    ).toEqual({ startDate: '2026-06-01', endDate: '2026-06-30' })
    expect(
      parseDateRange('Kampanya 15.06.2026 tarihinde başlayıp, 30.07.2026 tarihine kadar'),
    ).toEqual({ startDate: '2026-06-15', endDate: '2026-07-30' })
  })
  it('ISO ve tireli (gg-aa-yyyy) tarihler tanınır (#46)', () => {
    const r = { startDate: '2026-06-01', endDate: '2026-06-30' }
    expect(parseDateRange('2026-06-01 - 2026-06-30')).toEqual(r)
    expect(parseDateRange('01-06-2026 / 30-06-2026')).toEqual(r)
    expect(parseDateRange('01-06-2026 - 30-06-2026')).toEqual(r)
  })
})

describe('pickMetric — sol sınır, ondalık çarpan, birim zorunlu (#14, #17)', () => {
  it('ondalıklı çarpan tam sayısıyla alınır', () => {
    expect(pickMetric('1,5 Milyon TL Değerinde Ödüller')).toBe('1,5 Milyon TL')
    expect(pickMetric('2,5 milyon TL')).toBe('2,5 milyon TL')
    expect(pickMetric('1.5 milyon TL')).toBe('1.5 milyon TL')
    expect(pickMetric('1.250 bin TL')).toBe('1.250 bin TL')
  })
  it('yılın kuyruğu sonraki tutara yapışmaz', () => {
    expect(pickMetric('Ekim 2026 500 TL hediye')).toBe('500 TL')
    expect(pickMetric('Temmuz 2026', '2.500 TL ödül')).toBe('2.500 TL')
  })
  it('birimsiz "bin/milyon" (kişi sayısı) metrik değildir', () => {
    expect(pickMetric('İlk 10 bin müşteriye 1.000 TL hediye')).toBe('1.000 TL')
    expect(pickMetric('İlk 10 bin müşteriye sürpriz')).toBeUndefined()
  })
})

describe('bodyText — ikinci tur denetim regresyonları', () => {
  it('yalnız boşluklu <main> article/body’ye düşmeyi engellemez (#18)', () => {
    expect(
      bodyText('<body><main>\n   </main><div><p>Kampanya 01.06.2026 - 30.06.2026</p></div></body>'),
    ).toBe('Kampanya 01.06.2026 - 30.06.2026')
    expect(bodyText('<body><main> </main><article><p>makale</p></article></body>')).toBe('makale')
  })
  it('bitişik blok/hücre öğeleri ayraçla birleşir → yapışık tarih uydurulmaz (#44)', () => {
    const li = '<body><ul><li>Kampanya kodu: BES2</li><li>1.07.2026 tarihine kadar</li></ul></body>'
    expect(bodyText(li)).toBe('Kampanya kodu: BES2 1.07.2026 tarihine kadar')
    expect(parseDateRange(bodyText(li))).toEqual({ endDate: '2026-07-01' })
    const td =
      '<body><table><tr><td>01.06.2026</td><td>-</td><td>30.06.2026</td></tr></table></body>'
    expect(parseDateRange(bodyText(td))).toEqual({ startDate: '2026-06-01', endDate: '2026-06-30' })
  })
  it('main/article İÇİNDEKİ <header> ve "menu" sınıflı içerik silinmez (#45)', () => {
    const art =
      "<body><article><header><h1>Yeni BES'e ₺2.000</h1><p>1 - 30 Haziran 2026</p></header>" +
      '<p>detay</p></article></body>'
    expect(parseDateRange(bodyText(art))).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
    const tab =
      '<body><main><div class="tab-menu-content"><p>Kampanya 01.06.2026 - 30.06.2026</p></div>' +
      '<p>diğer içerik</p></main></body>'
    expect(bodyText(tab)).toContain('01.06.2026 - 30.06.2026')
  })
  it('içerik içindeki çerez kutusu yine atılır; içerik DIŞINDAKİ header da', () => {
    const html =
      '<body><header>Site başlığı</header><main><div class="cookie-banner">çerez metni</div>' +
      '<p>Kampanya metni burada uzun uzun</p></main></body>'
    expect(bodyText(html)).toBe('Kampanya metni burada uzun uzun')
  })
})

// Üçüncü tur inceleme (B). Regresyon girdileri ESKİ (ikinci tur öncesi) doğru
// çıktıyı kilitler: aralıktan SONRAKİ güçlü bitiş çoğu kez ödülün süresidir.
describe('parseDateRange — aralıktan sonraki güçlü bitiş aralığı ezmez (regresyon kilidi)', () => {
  const JUNE = { startDate: '2026-06-01', endDate: '2026-06-30' }
  it.each([
    "Kampanya 01.06.2026 - 30.06.2026 tarihleri arasında geçerlidir. Kazanılan ParafPara'lar 31.12.2026 tarihinde sona erecektir.",
    'Kampanya 01.06.2026 - 30.06.2026 tarihleri arasındadır. Bonuslar 31.07.2026 tarihinde biter.',
    'Kampanya 01.06.2026 - 30.06.2026 tarihleri arasında geçerlidir. Hediye yüklemesi için son gün 15.07.2026',
    'Kampanya 1 Haziran - 30 Haziran 2026 tarihleri arasında geçerlidir. Son başvuru 15.07.2026',
    'Kampanya 01.06.2026 - 30.06.2026. Kazanılan puanlar 31.12.2026 tarihinde sona erer.',
  ])('%s', (text) => {
    expect(parseDateRange(text)).toEqual(JUNE)
  })
  it('aralıktan ÖNCEKİ son katılım yine otoriterdir; aralık içindeki erken kapanır (#12)', () => {
    expect(
      parseDateRange('Son katılım tarihi 30.06.2026. Ödemeler 05.07.2026 - 10.07.2026 tarihlerinde yapılır.'),
    ).toEqual({ endDate: '2026-06-30' })
    expect(parseDateRange('Kampanya 01.06.2026 - 30.09.2026. Son başvuru 31.08.2026')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-08-31',
    })
  })
  it('açık uzatma aralık sonrasındaki bitişi kabul eder, başlangıç korunur', () => {
    expect(
      parseDateRange(
        'Kampanya 01.06.2026 - 30.06.2026 tarihleri arasında geçerli olup, kampanya bitiş tarihi uzatılarak 31.07.2026 olmuştur',
      ),
    ).toEqual({ startDate: '2026-06-01', endDate: '2026-07-31' })
  })
})

describe('parseDateRange — etiketli üçüncü tarih ve "itibarıyla" (inceleme B)', () => {
  it('" / Ödeme: X" etiketli tarih aralığı LİSTE yapmaz (regresyon kilidi)', () => {
    expect(parseDateRange('Başvuru: 01.06.2026 - 30.06.2026 / Ödeme: 15.07.2026')).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    })
    // Etiketsiz aynı ayraçla zincir hâlâ listedir.
    expect(parseDateRange('Çekiliş tarihleri: 15.07.2026 - 15.08.2026 - 15.09.2026')).toEqual({})
  })
  it('"itibarıyla / itibariyle / itibariyla sona erer" güçlü bitiştir', () => {
    for (const w of ['itibarıyla', 'itibariyle', 'itibariyla', 'İTİBARIYLA']) {
      expect(parseDateRange(`Kampanya 30.06.2026 ${w} sona erecektir`)).toEqual({
        endDate: '2026-06-30',
      })
    }
  })
})

describe('bodyText — içerik içindeki kesin gürültü yine atılır (regresyon kilidi, #45)', () => {
  it('main içindeki <aside> (eski kampanya tarihleri) atılır', () => {
    const html =
      '<body><main><aside class="related"><h3>Diğer kampanyalar</h3><p>Eski kampanya 01.01.2026 - 31.01.2026</p></aside>' +
      '<section><p>Bu kampanya 01.06.2026 - 30.06.2026 tarihleri arasında geçerlidir.</p></section></main></body>'
    expect(bodyText(html)).not.toContain('Eski kampanya')
    expect(parseDateRange(bodyText(html))).toEqual({ startDate: '2026-06-01', endDate: '2026-06-30' })
  })
  it('main içindeki modal/dialog ve breadcrumb nav atılır', () => {
    const modal =
      '<body><main><div class="modal" role="dialog"><p>Duyuru 01.02.2026 - 28.02.2026 bakım</p></div>' +
      '<p>Kampanya 01.06.2026 - 30.06.2026</p></main></body>'
    expect(parseDateRange(bodyText(modal))).toEqual({ startDate: '2026-06-01', endDate: '2026-06-30' })
    const nav =
      '<body><main><nav class="breadcrumb">Anasayfa / Kampanyalar</nav><p>Kampanya 01.06.2026 - 30.06.2026</p></main></body>'
    expect(bodyText(nav)).toBe('Kampanya 01.06.2026 - 30.06.2026')
    const aria =
      '<body><article><div aria-modal="true">Bülten aboneliği 01.01.2026 - 31.01.2026</div><p>Kampanya 01.06.2026 - 30.06.2026</p></article></body>'
    expect(bodyText(aria)).toBe('Kampanya 01.06.2026 - 30.06.2026')
  })
  it('içerik içindeki <header> ve *menu*/*overlay* blokları korunur', () => {
    const html =
      '<body><main><header><h1>Yeni BES</h1></header><div class="banner-overlay">1 - 30 Haziran 2026</div>' +
      '<div class="tab-menu-content">detay metni</div></main></body>'
    expect(bodyText(html)).toBe('Yeni BES 1 - 30 Haziran 2026 detay metni')
  })
})
