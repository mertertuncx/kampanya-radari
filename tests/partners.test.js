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
