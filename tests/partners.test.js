import { describe, it, expect } from 'vitest'
import { partnersOf } from '../src/lib/partners.js'

const camp = (over = {}) => ({
  id: 'x',
  insurer: 'Test',
  insurerSlug: 'test',
  category: 'bes',
  title: 'Test',
  sourceUrl: 'https://example.com/k',
  sourceName: 'example.com',
  ...over,
})

describe('partnersOf — kampanya metninden gerçek partner tespiti', () => {
  it('metinde geçen partneri yakalar (alanlar birleşik taranır)', () => {
    const list = [
      camp({
        insurer: 'AgeSA Hayat ve Emeklilik',
        summary: 'Akbanklı Kadınlar Platformu üyelerine özel BES iadesi.',
        sourceUrl: 'https://www.akbank.com/x',
      }),
    ]
    const res = partnersOf(list)
    expect(res.map((p) => p.slug)).toEqual(['akbank'])
    expect(res[0]).toMatchObject({
      name: 'Akbank',
      kind: 'Banka',
      count: 1,
      insurers: ['AgeSA Hayat ve Emeklilik'],
      sampleUrl: 'https://www.akbank.com/x',
    })
  })

  it('partner geçmeyen kampanyalar hiç partner döndürmez (uydurma yok)', () => {
    const list = [camp({ summary: 'Yeni BES sözleşmesine ek katkı payı.' })]
    expect(partnersOf(list)).toEqual([])
  })

  it('aynı partner birden çok kampanyada → count toplanır, sayıya göre sıralı', () => {
    const list = [
      camp({ id: 'a', summary: 'Pegasus BolBol üyelerine 5000 BolPuan.' }),
      camp({ id: 'b', reward: '300.000 BolPuan sadakat hediyesi' }),
      camp({ id: 'c', summary: 'Eczacıbaşı Dynavit’te %15 indirim.' }),
    ]
    const res = partnersOf(list)
    expect(res[0]).toMatchObject({ slug: 'pegasus', count: 2 })
    expect(res.map((p) => p.slug)).toContain('dynavit')
  })

  it('sigortacının kendi adı partner sayılmaz (yalnız sözlükteki dış firmalar)', () => {
    const list = [
      camp({ insurer: 'QNB Sigorta', summary: 'Ayrıcalıklar QNB Sigorta’da.' }),
    ]
    expect(partnersOf(list)).toEqual([])
  })

  it('girdiyi değiştirmez (immutable)', () => {
    const input = [camp({ summary: 'Galatasaray Emeklilik Planı.' })]
    const snapshot = JSON.stringify(input)
    partnersOf(input)
    expect(JSON.stringify(input)).toBe(snapshot)
  })
})

describe('partnersOf — Türkçe büyük/küçük harf ve yanlış pozitifler', () => {
  const slugs = (summary) => partnersOf([camp({ summary })]).map((p) => p.slug)

  it('"İş Bankası" (noktalı İ) yakalanır', () => {
    expect(slugs('İş Bankası müşterilerine özel ek katkı.')).toContain('is-bankasi')
  })
  it('"YAPI KREDİ" (büyük harf) yakalanır', () => {
    expect(slugs('YAPI KREDİ MOBİL ile BES aç.')).toContain('yapi-kredi')
  })
  it('"ÇİÇEKSEPETİ" (büyük harf) yakalanır', () => {
    expect(slugs('ÇİÇEKSEPETİ yazıp SMS gönder.')).toContain('ciceksepeti')
  })
  it('tek başına "dialog" Halkbank sayılmaz', () => {
    expect(slugs('Müşteri dialog hattından bilgi alın.')).not.toContain('halkbank')
  })
  it('"Halkbank Dialog" ve "ParafPara" Halkbank sayılır', () => {
    expect(slugs("Halkbank Dialog'tan BES'e")).toContain('halkbank')
    expect(slugs('1.500 TL ParafPara hediye')).toContain('halkbank')
  })
  it('kısaltmalar büyük harf duyarlı: "TEB" evet, "tebrik" hayır', () => {
    expect(slugs('TEB Kredi Kartlarıyla taksit')).toContain('teb')
    expect(slugs('Yeni üyelerimizi tebrik ederiz')).not.toContain('teb')
    expect(slugs('CEPTETEB uygulaması')).not.toContain('teb')
  })
  it('kaynak bağlantısı yalnız http/https ise sampleUrl olur', () => {
    const res = partnersOf([camp({ summary: 'Akbank', sourceUrl: 'javascript:alert(1)' })])
    expect(res[0].sampleUrl).toBeNull()
  })
})

// Sıradan Türkçe pazarlama ifadeleri partnerlik sayılmaz — şerit "her biri gerçek
// bir kampanyada adı geçtiği için listede" der; genel bir söz öbeği sahte
// iş birliği iddiası üretmemeli. Marka biçimi (BolPuan, Türkiye Finans Katılım
// Bankası, GAP mağazası) ise yakalanmaya devam eder.
describe('partnersOf — sıradan söz öbekleri partner değildir', () => {
  const slugs = (summary) => partnersOf([camp({ summary })]).map((p) => p.slug)

  it('"bol puan" (iki sözcük, genel ifade) Pegasus BolBol sayılmaz', () => {
    expect(slugs('Bol puan kazanma fırsatı')).not.toContain('pegasus')
    expect(slugs('BOL PUAN kazanın')).not.toContain('pegasus')
    expect(slugs('Kartınızla bol puanlı alışveriş')).not.toContain('pegasus')
  })
  it('BolPuan / BolBol / Pegasus marka biçimleri yakalanır', () => {
    expect(slugs('300.000 BolPuan hediye')).toContain('pegasus')
    expect(slugs('BolBol üyelerine özel')).toContain('pegasus')
    expect(slugs('Pegasus uçuşlarında indirim')).toContain('pegasus')
  })
  it('"Türkiye finans sektörü" Türkiye Finans bankası sayılmaz', () => {
    expect(slugs('Türkiye finans sektörünün lideri')).not.toContain('turkiye-finans')
    expect(slugs('Türkiye Finans Sektörünün öncü kurumu')).not.toContain('turkiye-finans')
    expect(slugs('TÜRKİYE FİNANS PİYASALARINDA güven')).not.toContain('turkiye-finans')
  })
  it('Türkiye Finans banka adı (ekli/ünvanlı/host) yakalanır', () => {
    expect(slugs('Türkiye Finans Katılım Bankası müşterilerine BES')).toContain('turkiye-finans')
    expect(slugs("Türkiye Finans'tan katkı payı hediyesi")).toContain('turkiye-finans')
    expect(slugs('TÜRKİYE FİNANS kartlarına özel')).toContain('turkiye-finans')
    expect(slugs('turkiyefinans.com.tr üzerinden başvurun')).toContain('turkiye-finans')
  })
  it('"GAP bölgesi" (bölge adı) GAP markası sayılmaz', () => {
    expect(slugs('GAP bölgesine özel kampanya')).not.toContain('gap')
    expect(slugs('GAP Bölgesi illerinde geçerli')).not.toContain('gap')
    expect(slugs('GAP illerindeki katılımcılar')).not.toContain('gap')
  })
  it('GAP markası (mağaza/ekli kullanım) yakalanır', () => {
    expect(slugs("GAP mağazalarında %20 indirim")).toContain('gap')
    expect(slugs("GAP'te geçerli hediye çeki")).toContain('gap')
  })
})
