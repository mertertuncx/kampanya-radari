import { describe, it, expect } from 'vitest'
import { refineBesHayat } from '../scripts/classify.mjs'

describe('refineBesHayat — kaynak metniyle bes↔hayat düzeltmesi', () => {
  it('belirsiz başlık + hayat ürünü → bes yanlışını hayat\'a çevirir', () => {
    expect(
      refineBesHayat(
        'bes',
        'Bir Ay Bizden Kampanyası',
        'Prim İadeli Hayat Sigortası veya Yaşam Sigortası satın alanlara bir aylık prim ödemesi hediye edilir.',
      ),
    ).toBe('hayat')
  })

  it('güçlü BES sinyali → hayat yanlışını bes\'e çevirir', () => {
    expect(
      refineBesHayat('hayat', 'X Kampanyası', 'Yeni BES sözleşmesine ek katkı payı ödülü'),
    ).toBe('bes')
  })

  it('güçlü sinyal yoksa kategoriyi DEĞİŞTİRMEZ (ör. GAP/Ferdi Kaza)', () => {
    expect(
      refineBesHayat(
        'bes',
        'Gelecek Sensin',
        "GAP'ten 600 TL ve üzeri alışveriş yapanlara Ferdi Kaza ve Eğitim Destek Hizmetleri sigorta paketi hediye edilir.",
      ),
    ).toBe('bes')
  })

  it('marka adındaki "hayat" tetiklemez (yalnız "hayat sigorta" gibi ürün-sinyali)', () => {
    expect(
      refineBesHayat('bes', 'Türkiye Hayat ile birikim', 'Birikimlerinizi büyütün'),
    ).toBe('bes')
  })

  it('hem bes hem hayat sinyali → belirsiz, değiştirmez', () => {
    expect(
      refineBesHayat('bes', '', 'Hayat Sigortası alana ek katkı payı'),
    ).toBe('bes')
  })

  it('sadakat / diger kategorilerine dokunmaz', () => {
    expect(refineBesHayat('sadakat', 'X', 'Hayat Sigortası')).toBe('sadakat')
    expect(refineBesHayat('diger', 'X', 'BES')).toBe('diger')
  })
})
