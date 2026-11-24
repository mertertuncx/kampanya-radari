/**
 * URL-as-state — filtre durumunun paylaşılabilir linke okunması/yazılması.
 * Saf, DOM'suz yardımcılar (App yalnız `window.location` / `history` köprüsüdür).
 *
 * Parametreler: kat=bes|hayat|marka · firma=<kampanya insurer adı> · tur=<tip>
 * · q=<arama>. Okunan değer CANLI veriye karşı doğrulanır: veride olmayan
 * kategori/firma/tür (bayat link, elle yazılmış ?firma=Bogus) 'all'a düşer —
 * kontrollü <select> "Tümü" gösterirken ızgaranın sessizce boşalması olmaz.
 */

import { foldForSearch } from './campaigns.js'

export const FILTER_DEFAULTS = Object.freeze({
  filter: 'all',
  query: '',
  insurer: 'all',
  type: 'all',
})

const KNOWN_CATEGORIES = new Set(['bes', 'hayat', 'marka'])

/** Arama sorgusu için üst sınır (URL'den gelen aşırı uzun değeri kırpar). */
export const MAX_QUERY_LENGTH = 120

/**
 * Query string'i ham filtre durumuna çevirir (yalnız biçimsel temizlik:
 * trim + uzunluk; veri doğrulaması `sanitizeFilterState`'te).
 * @param {string} search  `location.search` (başında '?' olabilir)
 * @returns {{filter:string, query:string, insurer:string, type:string}}
 */
export function parseUrlState(search) {
  const p = new URLSearchParams(search ?? '')
  // Kimlikler ASCII'dir → yerel-bağımsız küçük harf (?kat=BES, ?tur=EK-KATKI).
  // toLocaleLowerCase('tr') 'I'yı 'ı' yapıp 'katki'yi bozardı.
  const kat = (p.get('kat') ?? '').trim().toLowerCase()
  const firma = (p.get('firma') ?? '').trim()
  const tur = (p.get('tur') ?? '').trim().toLowerCase()
  const q = (p.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH)
  return {
    filter: KNOWN_CATEGORIES.has(kat) ? kat : FILTER_DEFAULTS.filter,
    query: q,
    insurer: firma || FILTER_DEFAULTS.insurer,
    type: tur || FILTER_DEFAULTS.type,
  }
}

/**
 * Bir değer verilen kümede yoksa varsayılana düşer ('all' her zaman geçerli).
 * @param {string} value
 * @param {{has:(v:string)=>boolean}} allowed
 * @param {string} fallback
 */
export function validOr(value, allowed, fallback = 'all') {
  if (value === fallback) return value
  return allowed.has(value) ? value : fallback
}

/**
 * Firma adını canlı adlar arasında büyük/küçük harf ve Türkçe aksandan bağımsız
 * çözer (?firma=qnb%20sigorta → "QNB Sigorta"); bulunamazsa 'all'.
 * @param {string} value
 * @param {Iterable<string>} names
 */
export function resolveInsurer(value, names) {
  if (!value || value === FILTER_DEFAULTS.insurer) return FILTER_DEFAULTS.insurer
  const key = foldForSearch(value).trim()
  for (const name of names) {
    if (name === value || foldForSearch(name).trim() === key) return name
  }
  return FILTER_DEFAULTS.insurer
}

/**
 * Ham durumu canlı veri dizinine karşı doğrular.
 * @param {{filter:string, query:string, insurer:string, type:string}} state
 * @param {{categories:Set<string>, insurers:Set<string>, types:Set<string>}} index
 */
export function sanitizeFilterState(state, index) {
  return {
    filter: validOr(state.filter, index.categories, FILTER_DEFAULTS.filter),
    query: String(state.query ?? '').trim(),
    insurer: resolveInsurer(state.insurer, index.insurers),
    type: validOr(state.type, index.types, FILTER_DEFAULTS.type),
  }
}

/**
 * Durumu query string'e çevirir; varsayılanlar URL'i kirletmez.
 * @returns {string} '' ya da '?kat=…&…'
 */
export function buildSearch(state) {
  const p = new URLSearchParams()
  if (state.filter && state.filter !== FILTER_DEFAULTS.filter) p.set('kat', state.filter)
  if (state.insurer && state.insurer !== FILTER_DEFAULTS.insurer) p.set('firma', state.insurer)
  if (state.type && state.type !== FILTER_DEFAULTS.type) p.set('tur', state.type)
  const q = String(state.query ?? '').trim()
  if (q) p.set('q', q)
  const qs = p.toString()
  return qs ? `?${qs}` : ''
}

/** Uygulamanın sahip olduğu query anahtarları — gerisi (utm_*, fbclid, ref…) dokunulmaz. */
const FILTER_PARAM_KEYS = new Set(['kat', 'firma', 'tur', 'q'])

/**
 * Mevcut query'deki YABANCI parametreleri (kampanya/atıf anahtarları) sırasıyla
 * korur, filtre anahtarlarını durumdan yeniden yazar (kararlı sıra: kat, firma,
 * tur, q). Filtre anahtarlarının eski/yinelenen değerleri düşer.
 * @param {string} currentSearch  `location.search`
 * @param {object} state
 * @returns {string} '' ya da '?…'
 */
export function mergeSearch(currentSearch, state) {
  const out = new URLSearchParams()
  for (const [key, value] of new URLSearchParams(currentSearch ?? '')) {
    if (!FILTER_PARAM_KEYS.has(key)) out.append(key, value)
  }
  for (const [key, value] of new URLSearchParams(buildSearch(state))) out.append(key, value)
  const qs = out.toString()
  return qs ? `?${qs}` : ''
}

/**
 * Yazılacak tam göreli URL (path + yeni query + MEVCUT hash) — ya da mevcut
 * URL ile aynıysa null (gereksiz replaceState yok). Hash ve filtreye ait
 * olmayan parametreler korunur: `#nabiz` çapası ya da `?utm_source=…` filtre
 * değişiminde silinmez.
 * @param {{pathname:string, search:string, hash:string}} location
 * @param {object} state
 * @returns {string|null}
 */
export function nextUrl(location, state) {
  const search = mergeSearch(location.search, state)
  const current = location.search === '?' ? '' : location.search
  if (search === current) return null
  return `${location.pathname}${search}${location.hash ?? ''}`
}
