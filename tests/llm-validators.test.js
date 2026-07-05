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
    expect(validType(undefined)).toBe('diger')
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
  it('Türkçe uzun tarihi temizler', () => {
    expect(stripDates('1 Haziran 2026 tarihinden önce sözleşme açın')).toBe(
      'tarihinden önce sözleşme açın',
    )
  })
  it('sayısal tarihi ve yalın yılı temizler', () => {
    expect(stripDates('30.06.2026 son gün, 2026 boyunca geçerli')).toBe('son gün, boyunca geçerli')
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
