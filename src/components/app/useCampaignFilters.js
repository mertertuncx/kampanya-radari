import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CATEGORY_LABELS, TYPE_LABELS, filterByType, typesOf } from '../../lib/campaigns.js'
import { insurerNameBySlug, liveFilterIndex, orderForGrid } from '../../lib/live-model.js'
import {
  FILTER_DEFAULTS,
  nextUrl,
  parseUrlState,
  resolveInsurer,
  sanitizeFilterState,
} from '../../lib/url-state.js'
import { categoryFacets, insurerFacets, normalizeFilters, resolveType, scopeChain } from './filter-model.js'
import { withTransition } from './view-transition.js'

/** Arama yazılırken URL'e en geç bu kadar ms sonra yazılır (her tuşta değil). */
export const QUERY_URL_DEBOUNCE_MS = 300

/** URL'den okunur, canlı veriye VE başlangıç kapsamına karşı doğrulanır
 *  (?firma=QNB&tur=cekilis → QNB'de çekiliş yok → tür baştan 'all'). */
function readInitial(live, index) {
  if (typeof window === 'undefined') return FILTER_DEFAULTS
  const sanitized = sanitizeFilterState(parseUrlState(window.location.search), index)
  return normalizeFilters(live, index.insurers, sanitized)
}

/** Filtre durumunu URL'e yansıtır: hash + yabancı parametreler korunur, aynı URL yazılmaz, arama gecikmeli. */
function useUrlSync(state) {
  const { filter, insurer, type, query } = state
  const lastQuery = useRef(query)
  useEffect(() => {
    const write = () => {
      const url = nextUrl(window.location, { filter, insurer, type, query })
      if (url != null) window.history.replaceState(window.history.state, '', url)
    }
    const queryChanged = lastQuery.current !== query
    lastQuery.current = query
    if (!queryChanged) {
      write()
      return undefined
    }
    const id = window.setTimeout(write, QUERY_URL_DEBOUNCE_MS)
    return () => window.clearTimeout(id)
  }, [filter, insurer, type, query])
}

/**
 * Filtre zincirinin türetmeleri (yalnız useMemo; state yok).
 * @param {Array} live
 * @param {Date} now
 * @param {ReturnType<typeof liveFilterIndex>} index
 * @param {{filter:string, query:string, insurer:string, type:string}} state
 */
function useDerivedFilters(live, now, index, { filter, query, insurer, type }) {
  const effectiveInsurer = resolveInsurer(insurer, index.insurers)
  const chain = useMemo(
    () => scopeChain(live, { query, insurer: effectiveInsurer, filter }),
    [live, query, effectiveInsurer, filter],
  )
  const typeOptions = useMemo(() => typesOf(chain.categoryScoped), [chain])
  const effectiveType = resolveType(type, typeOptions)
  const visible = useMemo(
    () => orderForGrid(filterByType(chain.categoryScoped, effectiveType), now),
    [chain, effectiveType, now],
  )
  const hasMarka = index.categories.has('marka')
  const categories = useMemo(
    () => categoryFacets(filterByType(chain.insurerScoped, effectiveType), hasMarka),
    [chain, effectiveType, hasMarka],
  )
  const insurerOptions = useMemo(
    () => insurerFacets(chain.searchList, { filter, type: effectiveType, insurer: effectiveInsurer }),
    [chain, filter, effectiveType, effectiveInsurer],
  )
  return { effectiveInsurer, effectiveType, visible, typeOptions, categories, insurerOptions }
}

/** Mobil token şeridi (arama hariç — input'un kendi "temizle"si var). */
function useActiveFilters(filter, insurer, type, commit) {
  return useMemo(() => {
    const remove = (patch) => () => withTransition(() => commit(patch))
    const list = []
    if (filter !== 'all') {
      list.push({ id: 'cat', label: CATEGORY_LABELS[filter] ?? filter, onRemove: remove({ filter: 'all' }) })
    }
    if (insurer !== 'all') list.push({ id: 'insurer', label: insurer, onRemove: remove({ insurer: 'all' }) })
    if (type !== 'all') list.push({ id: 'type', label: TYPE_LABELS[type], onRemove: remove({ type: 'all' }) })
    return list
  }, [filter, insurer, type, commit])
}

/**
 * Kampanya filtre durumu — TEK state nesnesi (arama → şirket → kategori → tür),
 * CANLI kümeye karşı doğrulanmış etkin değerler, URL senkronu ve uygulayıcılar.
 *
 * Gizli seçim yok: ayrık her eylem durumu önce kullanıcının GÖRDÜĞÜ hâle indirger
 * (normalizeFilters), sonra değişikliği uygular. Yazarken kapsam dışı kalan tür,
 * yazma duraksayınca (URL yazımıyla aynı anda) düşer — URL ne diyorsa state odur.
 *
 * @param {Array} live  canlı (süresi dolmamış) kampanyalar
 * @param {Date} now
 * @param {{ onScrollToResults: () => void, onRevealResults?: () => ({ finish: () => void } | void),
 *   onAfterReset?: () => void }} callbacks
 *   onRevealResults: "kampanyalarını listele" (kapsam ağı / Resmî / 3B) sonrası —
 *   sonuca kaydırır VE odağı sonuç başlığına taşır; bekleyen taşımayı döndürür
 *   (geçiş güncellemesi beklenirken gelen Tab'ı withTransition ona iletir).
 */
/**
 * Tek state nesnesi + `commit`: ayrık eylem önce GÖRÜNENİ sabitler, sonra yamayı
 * uygular, sonra yeniden indirger (gizli seçim yamayla geri dirilmez).
 */
function useFilterState(live, index) {
  const [state, setState] = useState(() => readInitial(live, index))
  const commit = useCallback(
    (patch) =>
      setState((prev) => {
        const seen = normalizeFilters(live, index.insurers, prev)
        return normalizeFilters(live, index.insurers, { ...seen, ...patch })
      }),
    [live, index],
  )
  return { state, setState, commit }
}

/** Yazma/veri yenilenmesiyle kayan gizli seçimi, duraksayınca (URL yazımıyla aynı an) state'e işler. */
function useReconcileDrift({ drifted, query, live, index, setState }) {
  useEffect(() => {
    if (!drifted) return undefined
    const id = window.setTimeout(
      () => setState((prev) => normalizeFilters(live, index.insurers, prev)),
      QUERY_URL_DEBOUNCE_MS,
    )
    return () => window.clearTimeout(id)
  }, [drifted, query, live, index, setState])
}

/** Uygulayıcılar — çip/token/sıfırla/harita geçişli; select ve arama senkron. */
function useFilterActions({ commit, setState, nameBySlug, index, onScrollToResults, onRevealResults, onAfterReset }) {
  return useMemo(() => {
    // "Kampanyalarını listele": düğümün vaat ettiği TÜM canlı kampanyalar — diğer
    // filtreler sıfırlanır (aksi hâlde aktif kategori/arama ızgarayı boşaltıyordu).
    const showInsurer = (name) =>
      withTransition(() => setState({ ...FILTER_DEFAULTS, insurer: name }), onRevealResults ?? onScrollToResults)
    return {
      // Çip = açık eylem → geçiş + sonuca kaydırma.
      applyFilter: (v) => withTransition(() => commit({ filter: v }), onScrollToResults),
      // Select değişimi SENKRON (geçiş yok): ok tuşu her adımda change atar; ertelenen
      // güncelleme kontrollü değeri eskiye döndürüp adım kaybettiriyordu. Kaydırma da
      // yok (WCAG 3.2.2 — bağlam değişmez).
      applyInsurer: (v) => commit({ insurer: v }),
      applyType: (v) => commit({ type: v }),
      // Yazarken indirgeme YOK (ara tuşta tür düşmesin); duraksayınca useReconcileDrift.
      setQuery: (v) => setState((prev) => ({ ...prev, query: v })),
      selectInsurerBySlug: (slug) => {
        const name = nameBySlug.get(slug)
        if (name) showInsurer(name)
      },
      selectInsurerByName: (name) => {
        const resolved = resolveInsurer(name, index.insurers)
        if (resolved !== FILTER_DEFAULTS.insurer) showInsurer(resolved)
      },
      reset: () => withTransition(() => setState({ ...FILTER_DEFAULTS }), onAfterReset),
    }
  }, [commit, setState, nameBySlug, index, onScrollToResults, onRevealResults, onAfterReset])
}

export function useCampaignFilters(live, now, callbacks) {
  const index = useMemo(() => liveFilterIndex(live), [live])
  const nameBySlug = useMemo(() => insurerNameBySlug(live), [live])
  const { state, setState, commit } = useFilterState(live, index)
  const derived = useDerivedFilters(live, now, index, state)
  const { effectiveInsurer, effectiveType } = derived
  const drifted = state.type !== effectiveType || state.insurer !== effectiveInsurer
  useReconcileDrift({ drifted, query: state.query, live, index, setState })

  const trimmedQuery = state.query.trim()
  useUrlSync({ filter: state.filter, insurer: effectiveInsurer, type: effectiveType, query: trimmedQuery })

  const hasFilters =
    state.filter !== FILTER_DEFAULTS.filter ||
    trimmedQuery !== FILTER_DEFAULTS.query ||
    effectiveInsurer !== FILTER_DEFAULTS.insurer ||
    effectiveType !== FILTER_DEFAULTS.type

  const actions = useFilterActions({ commit, setState, nameBySlug, index, ...callbacks })
  const activeFilters = useActiveFilters(state.filter, effectiveInsurer, effectiveType, commit)

  return {
    filter: state.filter,
    query: state.query,
    insurer: effectiveInsurer,
    type: effectiveType,
    visible: derived.visible,
    insurerTotal: derived.insurerOptions.total,
    categories: derived.categories,
    insurers: derived.insurerOptions.options,
    typeOptions: derived.typeOptions,
    activeFilters,
    hasFilters,
    ...actions,
  }
}
