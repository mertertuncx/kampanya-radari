/**
 * Kampanya filtre modeli — saf (immutable) türetmeler. Hook (useCampaignFilters)
 * yalnız state + bellekleme yapar; tüm kural burada, birim testli.
 *
 * Zincir: arama → şirket → kategori → tür. Her facet'in sayımı DİĞER aktif
 * filtreleri yansıtır, kendisini hariç tutar (çip "(4)" diyorsa seçince 4 gelir).
 */
import {
  filterByCategory,
  filterByType,
  insurersOf,
  searchCampaigns,
  filterByInsurer,
  typesOf,
} from '../../lib/campaigns.js'
import { FILTER_DEFAULTS, resolveInsurer } from '../../lib/url-state.js'

/**
 * Arama → şirket → kategori halkaları (tür hariç).
 * @param {Array} live
 * @param {{query:string, insurer:string, filter:string}} state  insurer ÇÖZÜLMÜŞ olmalı
 */
export function scopeChain(live, { query, insurer, filter }) {
  const searchList = searchCampaigns(live, query)
  const insurerScoped = filterByInsurer(searchList, insurer)
  const categoryScoped = filterByCategory(insurerScoped, filter)
  return { searchList, insurerScoped, categoryScoped }
}

/**
 * Seçili tür kapsamdaki türler arasında yoksa 'all' ('all' her zaman geçerli).
 * @param {string} type
 * @param {Array<{id:string}>} scopedTypes  typesOf(categoryScoped)
 */
export function resolveType(type, scopedTypes) {
  if (type === FILTER_DEFAULTS.type) return type
  return scopedTypes.some((t) => t.id === type) ? type : FILTER_DEFAULTS.type
}

/**
 * Ham durumu kullanıcının GÖRDÜĞÜ etkin duruma indirger: veride olmayan şirket
 * ve kapsamda olmayan tür 'all' olur. Böylece select/URL "Tümü" derken state'te
 * gizli bir tür saklanıp kapsam genişleyince sessizce geri gelmez.
 * Değişiklik yoksa AYNI referans döner (gereksiz render yok).
 * @param {Array} live
 * @param {Iterable<string>} insurerNames  canlı şirket adları
 * @param {{filter:string, query:string, insurer:string, type:string}} state
 */
export function normalizeFilters(live, insurerNames, state) {
  const insurer = resolveInsurer(state.insurer, insurerNames)
  const { categoryScoped } = scopeChain(live, { ...state, insurer })
  const type = resolveType(state.type, typesOf(categoryScoped))
  if (insurer === state.insurer && type === state.type) return state
  return { ...state, insurer, type }
}

/**
 * Kategori çipleri — sayımlar diğer aktif filtreleri yansıtır, kendini hariç.
 * @param {Array} scope  arama + şirket + tür kapsamı
 * @param {boolean} hasMarka
 */
export function categoryFacets(scope, hasMarka) {
  const list = [
    { id: 'all', label: 'Tümü', count: scope.length },
    { id: 'bes', label: 'BES', count: filterByCategory(scope, 'bes').length },
    { id: 'hayat', label: 'Hayat', count: filterByCategory(scope, 'hayat').length },
  ]
  if (!hasMarka) return list
  return [...list, { id: 'marka', label: 'Ayrıcalık', count: filterByCategory(scope, 'marka').length }]
}

/**
 * Şirket seçenekleri: liste aramaya göre (kararlı, alfabetik), SAYIMLAR arama +
 * kategori + tür kapsamından — şirket facet'i hariç. `total` = "Tümü (N)".
 * Seçili şirket aramaya uymasa da listede kalır (0) — select gerçeği gösterir.
 * @param {Array} searchList
 * @param {{filter:string, type:string, insurer:string}} active  etkin değerler
 * @returns {{ options: Array<{insurer:string, slug:string|null, count:number}>, total:number }}
 */
export function insurerFacets(searchList, { filter, type, insurer }) {
  const scoped = filterByType(filterByCategory(searchList, filter), type)
  const counts = new Map(insurersOf(scoped).map((o) => [o.insurer, o.count]))
  const options = insurersOf(searchList).map((o) => ({ ...o, count: counts.get(o.insurer) ?? 0 }))
  const listed = insurer === FILTER_DEFAULTS.insurer || options.some((o) => o.insurer === insurer)
  return {
    options: listed ? options : [...options, { insurer, slug: null, count: 0 }],
    total: scoped.length,
  }
}
