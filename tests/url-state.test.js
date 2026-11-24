import { describe, it, expect } from 'vitest'
import {
  FILTER_DEFAULTS,
  MAX_QUERY_LENGTH,
  buildSearch,
  mergeSearch,
  nextUrl,
  parseUrlState,
  resolveInsurer,
  sanitizeFilterState,
  validOr,
} from '../src/lib/url-state.js'

const INDEX = {
  categories: new Set(['bes', 'marka']),
  insurers: new Set(['Allianz Türkiye', 'QNB Sigorta']),
  types: new Set(['ek-katki', 'indirim']),
}

describe('parseUrlState — biçimsel okuma', () => {
  it('boş query → varsayılanlar', () => {
    expect(parseUrlState('')).toEqual(FILTER_DEFAULTS)
    expect(parseUrlState(undefined)).toEqual(FILTER_DEFAULTS)
  })
  it('tüm parametreleri okur, q ve firma trim edilir', () => {
    const s = parseUrlState('?kat=bes&firma=%20QNB%20Sigorta%20&tur=indirim&q=%20bes%20')
    expect(s).toEqual({ filter: 'bes', insurer: 'QNB Sigorta', type: 'indirim', query: 'bes' })
  })
  it('yalnız boşluktan oluşan q → boş (hasFilters tetiklenmez)', () => {
    expect(parseUrlState('?q=%20%20').query).toBe('')
  })
  it('büyük harfli kimlikler normalleşir (?kat=BES, ?tur=EK-KATKI)', () => {
    const s = parseUrlState('?kat=BES&tur=EK-KATKI')
    expect(s.filter).toBe('bes')
    expect(s.type).toBe('ek-katki')
  })
  it('bilinmeyen kategori → all', () => {
    expect(parseUrlState('?kat=kasko').filter).toBe('all')
  })
  it('aşırı uzun q kırpılır', () => {
    const long = 'a'.repeat(MAX_QUERY_LENGTH + 50)
    expect(parseUrlState(`?q=${long}`).query).toHaveLength(MAX_QUERY_LENGTH)
  })
})

describe('sanitizeFilterState — canlı veriye karşı doğrulama', () => {
  it('veride olmayan firma (?firma=Bogus) → all', () => {
    const s = sanitizeFilterState({ ...FILTER_DEFAULTS, insurer: 'Bogus' }, INDEX)
    expect(s.insurer).toBe('all')
  })
  it('canlı veride olmayan kategori (kat=hayat, hayat kampanyası kalmadı) → all', () => {
    expect(sanitizeFilterState({ ...FILTER_DEFAULTS, filter: 'hayat' }, INDEX).filter).toBe('all')
  })
  it('geçerli değerler korunur', () => {
    const s = sanitizeFilterState(
      { filter: 'marka', insurer: 'QNB Sigorta', type: 'indirim', query: ' x ' },
      INDEX,
    )
    expect(s).toEqual({ filter: 'marka', insurer: 'QNB Sigorta', type: 'indirim', query: 'x' })
  })
  it('firma büyük/küçük harf ve aksandan bağımsız kanonik ada çözülür', () => {
    expect(resolveInsurer('qnb sigorta', INDEX.insurers)).toBe('QNB Sigorta')
    expect(resolveInsurer('ALLIANZ TURKIYE', INDEX.insurers)).toBe('Allianz Türkiye')
    expect(resolveInsurer('Bogus', INDEX.insurers)).toBe('all')
    expect(resolveInsurer('all', INDEX.insurers)).toBe('all')
  })
  it('validOr: varsayılan her zaman geçerli', () => {
    expect(validOr('all', new Set())).toBe('all')
    expect(validOr('x', new Set(['x']))).toBe('x')
    expect(validOr('y', new Set(['x']))).toBe('all')
  })
})

describe('buildSearch / nextUrl — yazma', () => {
  it('varsayılanlar URL kirletmez', () => {
    expect(buildSearch(FILTER_DEFAULTS)).toBe('')
  })
  it('parametre sırası kararlı: kat, firma, tur, q', () => {
    expect(
      buildSearch({ filter: 'bes', insurer: 'QNB Sigorta', type: 'indirim', query: ' a b ' }),
    ).toBe('?kat=bes&firma=QNB+Sigorta&tur=indirim&q=a+b')
  })
  it('hash korunur', () => {
    const loc = { pathname: '/', search: '', hash: '#nabiz' }
    expect(nextUrl(loc, { ...FILTER_DEFAULTS, filter: 'bes' })).toBe('/?kat=bes#nabiz')
  })
  it('mevcut URL ile aynıysa null (gereksiz replaceState yok)', () => {
    const loc = { pathname: '/', search: '?kat=bes', hash: '' }
    expect(nextUrl(loc, { ...FILTER_DEFAULTS, filter: 'bes' })).toBeNull()
    expect(nextUrl({ pathname: '/', search: '', hash: '' }, FILTER_DEFAULTS)).toBeNull()
    expect(nextUrl({ pathname: '/', search: '?', hash: '' }, FILTER_DEFAULTS)).toBeNull()
  })
  it('filtre temizlenince query silinir, path ve hash kalır', () => {
    const loc = { pathname: '/', search: '?kat=bes', hash: '#kampanyalar' }
    expect(nextUrl(loc, FILTER_DEFAULTS)).toBe('/#kampanyalar')
  })
  it('filtreye ait olmayan parametreler (utm_*, fbclid) korunur', () => {
    const loc = { pathname: '/', search: '?utm_source=newsletter&fbclid=abc&kat=bes', hash: '#nabiz' }
    // ilk render: filtre durumu URL ile aynı → yazma yok, yabancı anahtarlar yerinde
    expect(nextUrl(loc, { ...FILTER_DEFAULTS, filter: 'bes' })).toBeNull()
    expect(nextUrl(loc, { ...FILTER_DEFAULTS, filter: 'marka' })).toBe(
      '/?utm_source=newsletter&fbclid=abc&kat=marka#nabiz',
    )
    expect(nextUrl(loc, FILTER_DEFAULTS)).toBe('/?utm_source=newsletter&fbclid=abc#nabiz')
  })
  it('yalnız yabancı parametreler varken varsayılan durum URL\'e dokunmaz', () => {
    const loc = { pathname: '/', search: '?ref=x', hash: '' }
    expect(nextUrl(loc, FILTER_DEFAULTS)).toBeNull()
  })
  it('mergeSearch: filtre anahtarlarının eski/yinelenen değerleri silinir', () => {
    expect(mergeSearch('?kat=bes&kat=hayat&utm=1&q=eski', { ...FILTER_DEFAULTS, query: 'yeni' })).toBe(
      '?utm=1&q=yeni',
    )
  })
  it('okuma ↔ yazma gidiş-dönüşü kayıpsız', () => {
    const state = { filter: 'marka', insurer: 'Allianz Türkiye', type: 'ek-katki', query: 'çiçek' }
    expect(parseUrlState(buildSearch(state))).toEqual(state)
  })
})
