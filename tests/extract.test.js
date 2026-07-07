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
  it('tarihler arası 18 karakterden uzun boşlukta aralık eşleşmez', () => {
    expect(
      parseDateRange('01.06.2026 ile başlayan, çok uzun bir açıklama metni sonra 30.06.2026'),
    ).toEqual({})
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
