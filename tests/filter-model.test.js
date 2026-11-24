import { describe, it, expect } from 'vitest'
import {
  categoryFacets,
  insurerFacets,
  normalizeFilters,
  resolveType,
  scopeChain,
} from '../src/components/app/filter-model.js'
import { FILTER_DEFAULTS } from '../src/lib/url-state.js'

const c = (id, insurer, category, type, title = id) => ({
  id,
  insurer,
  insurerSlug: insurer.toLowerCase().replace(/\s+/g, '-'),
  category,
  type,
  title,
  sourceUrl: `https://example.com/${id}`,
})

// Anadolu: BES çekiliş + BES ek-katkı · QNB: marka indirim ×2 · AgeSA: BES ek-katkı
const LIVE = [
  c('a1', 'Anadolu Hayat', 'bes', 'cekilis', 'Büyük çekiliş'),
  c('a2', 'Anadolu Hayat', 'bes', 'ek-katki', 'Ek katkı'),
  c('q1', 'QNB Sigorta', 'marka', 'indirim', 'Çiçek indirimi'),
  c('q2', 'QNB Sigorta', 'marka', 'indirim', 'Kahve indirimi'),
  c('g1', 'AgeSA', 'bes', 'ek-katki', 'AgeSA ek katkı'),
]
const NAMES = new Set(LIVE.map((x) => x.insurer))

describe('scopeChain — arama → şirket → kategori', () => {
  it('her halkayı ayrı döndürür, girdiyi değiştirmez', () => {
    const before = JSON.stringify(LIVE)
    const s = scopeChain(LIVE, { query: '', insurer: 'Anadolu Hayat', filter: 'bes' })
    expect(s.searchList).toHaveLength(5)
    expect(s.insurerScoped.map((x) => x.id)).toEqual(['a1', 'a2'])
    expect(s.categoryScoped.map((x) => x.id)).toEqual(['a1', 'a2'])
    expect(JSON.stringify(LIVE)).toBe(before)
  })
})

describe('resolveType', () => {
  it("kapsamda olmayan tür 'all'a düşer, 'all' her zaman geçerli", () => {
    const types = [{ id: 'indirim', label: 'İndirim', count: 2 }]
    expect(resolveType('cekilis', types)).toBe('all')
    expect(resolveType('indirim', types)).toBe('indirim')
    expect(resolveType('all', [])).toBe('all')
  })
})

describe('normalizeFilters — gizli (hayalet) seçim kalmaz', () => {
  it('şirket değişince kapsamda olmayan tür state içinde de sıfırlanır', () => {
    const state = { ...FILTER_DEFAULTS, type: 'cekilis', insurer: 'QNB Sigorta' }
    expect(normalizeFilters(LIVE, NAMES, state)).toEqual({ ...state, type: 'all' })
  })

  it('kapsam geri genişlediğinde eski tür GERİ GELMEZ (state zaten all)', () => {
    const narrowed = normalizeFilters(LIVE, NAMES, {
      ...FILTER_DEFAULTS,
      type: 'cekilis',
      insurer: 'QNB Sigorta',
    })
    const widened = normalizeFilters(LIVE, NAMES, { ...narrowed, insurer: 'all' })
    expect(widened.type).toBe('all')
  })

  it('derin link: ?firma=QNB&tur=cekilis → tür başlangıçta sıfırlanır', () => {
    const s = normalizeFilters(LIVE, NAMES, { ...FILTER_DEFAULTS, insurer: 'qnb sigorta', type: 'cekilis' })
    expect(s.insurer).toBe('QNB Sigorta')
    expect(s.type).toBe('all')
  })

  it('geçerli durum aynı referansla döner (gereksiz render yok)', () => {
    const state = { ...FILTER_DEFAULTS, insurer: 'Anadolu Hayat', type: 'cekilis' }
    expect(normalizeFilters(LIVE, NAMES, state)).toBe(state)
  })

  it('veride olmayan şirket all olur', () => {
    expect(normalizeFilters(LIVE, NAMES, { ...FILTER_DEFAULTS, insurer: 'Bogus' }).insurer).toBe('all')
  })
})

describe('insurerFacets — sayımlar aktif kategori/türü yansıtır (şirket hariç)', () => {
  it("BES aktifken QNB (yalnız marka) 0 sayılır, 'Tümü' de BES sayısını gösterir", () => {
    const { searchList } = scopeChain(LIVE, { query: '', insurer: 'all', filter: 'bes' })
    const { options, total } = insurerFacets(searchList, { filter: 'bes', type: 'all', insurer: 'all' })
    expect(total).toBe(3)
    expect(options.find((o) => o.insurer === 'QNB Sigorta').count).toBe(0)
    expect(options.find((o) => o.insurer === 'Anadolu Hayat').count).toBe(2)
  })

  it('tür filtresi de sayımlara yansır (çekiliş yalnız Anadolu)', () => {
    const { options, total } = insurerFacets(LIVE, { filter: 'all', type: 'cekilis', insurer: 'all' })
    expect(total).toBe(1)
    expect(options.map((o) => [o.insurer, o.count])).toEqual([
      ['AgeSA', 0],
      ['Anadolu Hayat', 1],
      ['QNB Sigorta', 0],
    ])
  })

  it('seçili şirket aramaya uymasa da listede kalır (0)', () => {
    const searchList = LIVE.filter((x) => x.insurer !== 'AgeSA')
    const { options } = insurerFacets(searchList, { filter: 'all', type: 'all', insurer: 'AgeSA' })
    expect(options.find((o) => o.insurer === 'AgeSA')).toMatchObject({ count: 0 })
  })
})

describe('categoryFacets', () => {
  it('marka yalnız veride varsa listelenir', () => {
    expect(categoryFacets(LIVE, true).map((f) => [f.id, f.count])).toEqual([
      ['all', 5],
      ['bes', 3],
      ['hayat', 0],
      ['marka', 2],
    ])
    expect(categoryFacets(LIVE, false).map((f) => f.id)).toEqual(['all', 'bes', 'hayat'])
  })
})
