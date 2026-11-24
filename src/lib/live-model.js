/**
 * Render-anı "canlı" modeli — saf (immutable) türetmeler.
 *
 * Kampanya verisi build anında üretilir ve repoya gömülür; ziyaretçi onu günler/
 * aylar sonra görebilir. Bu yüzden "şu an devam ediyor" kararı RENDER anında
 * verilir: süresi dolanlar canlı akıştan çıkıp arşive gider, sayılar canlı
 * kümeden yeniden hesaplanır, bayat AI paragrafı gizlenir. Tek `now` ile çağrılır
 * → sayfanın tüm bölümleri aynı referans ana göre tutarlıdır.
 */
import {
  dataAgeDays,
  filterByCategory,
  insurersOf,
  isCurrent,
  isUpcoming,
  endingSoonCount,
  mergeArchive,
  partitionByExpiry,
  sortByStart,
  topType,
} from './campaigns.js'
import { computeOverviewFacts } from './overview-facts.js'
import { ENDING_SOON_DAYS } from './card-status.js'

/** Bu yaştan (gün) eski veri "canlı" sayılmaz — başlıkta tazelik çipi çıkar.
 *  Yaş = TR takvim günü farkı (dataAgeDays): D günü derlenen veri D, D+1, D+2
 *  boyunca taze; D+3 TR gününün 00:00'ından itibaren bayat (geçen süre derleme
 *  saatine göre 48–72 sa; çip "3 gün önce" der — eşik ve metin aynı sayıyı kullanır). */
export const STALE_DATA_DAYS = 2

/** AI paragrafı göreli iddialar taşır ("bu ay 10 yeni", "önümüzdeki hafta");
 *  veri bu yaştan (gün) eskiyse paragraf gösterilmez. Takvim günüyle: D günü
 *  derlenen paragraf D+7 sonuna dek görünür, D+8 TR gününde gizlenir (kampanya
 *  tarihleri de TR takvim günüdür → "bu hafta" iddiası gün sınırında eskir). */
export const AI_OVERVIEW_MAX_AGE_DAYS = 7

/**
 * Verinin tazelik durumu.
 * @param {string|null|undefined} generatedAt
 * @param {Date} now
 * @returns {{ageDays:number|null, isStale:boolean, canShowAiOverview:boolean}}
 */
export function freshnessOf(generatedAt, now) {
  const ageDays = dataAgeDays(generatedAt, now)
  return {
    ageDays,
    isStale: ageDays != null && ageDays > STALE_DATA_DAYS,
    canShowAiOverview: ageDays != null && ageDays <= AI_OVERVIEW_MAX_AGE_DAYS,
  }
}

/**
 * BAŞLANGIÇ pencereli sayaçlar ("bu ay/hafta başladı") yalnız TAZE anlık
 * görüntüde bilinebilir: veri bayatsa derlemeden SONRA başlayan kampanyalar
 * veride yoktur → sayı tanım gereği eksiktir (Temmuz verisinde "Kasım'da
 * başladı: 0" piyasa hakkında hiçbir şey söylemez). Bitiş sayaçları (bilinen
 * bitiş tarihleri) bundan etkilenmez. Tazelik bilinmiyorsa (örnek veri) sayılır.
 * @param {{isStale?:boolean}|null|undefined} freshness  freshnessOf çıktısı
 * @returns {boolean}
 */
export function canCountRecentStarts(freshness) {
  return !freshness?.isStale
}

/** Şansa bağlı ödül türleri — tutar kesin kazanç değil, çekilişte kazanılabilir. */
const CHANCE_TYPES = new Set(['cekilis'])

/**
 * "En yüksek ödül" künyesinin etiketi. Tutar ₺ olarak en yüksektir
 * (pickTopReward) ama bir ÇEKİLİŞ ödülüyse bu açıkça söylenir — yoksa "₺50.000"
 * garantili bir kazanç gibi okunur (AI paragrafı bayat veride gizlendiğinden
 * ödülün doğasını söyleyen başka metin kalmaz).
 * @param {{type?:string}|null} topReward
 * @returns {string}
 */
export function topRewardLabel(topReward) {
  return CHANCE_TYPES.has(topReward?.type) ? 'en yüksek ödül · çekiliş' : 'en yüksek ödül'
}

/**
 * Pano KPI'ları — yalnız CANLI kümeden (süresi dolmamış) ve yalnız gerçek sayılar.
 * @param {Array} live
 * @param {ReturnType<typeof computeOverviewFacts>} facts  computeOverviewFacts(live, now)
 * @param {object|null} payloadFacts  payload `overviewFacts` (yalnız kaynak sayıları için)
 * @param {Date} now
 */
export function computeStats(live, facts, payloadFacts, now) {
  return {
    active: live.filter((c) => isCurrent(c, now)).length,
    total: live.length,
    startedThisMonth: facts.startedThisMonth,
    topReward: facts.topReward,
    endingSoon: endingSoonCount(live, ENDING_SOON_DAYS, now),
    companies: insurersOf(live).length,
    bes: filterByCategory(live, 'bes').length,
    hayat: filterByCategory(live, 'hayat').length,
    marka: filterByCategory(live, 'marka').length,
    topInsurer: facts.topInsurer,
    topType: topType(live),
    // İzlenen/taranan kaynak sayısı zamana bağlı değildir → payload'dan okunur.
    scanned: payloadFacts?.totalSources ?? payloadFacts?.scannedCompanies ?? null,
  }
}

/**
 * Tüm canlı modeli tek seferde kurar.
 * @param {{campaigns:Array, archived?:Array, payloadFacts?:object|null}} data
 * @param {Date} now
 */
export function buildLiveModel({ campaigns, archived = [], payloadFacts = null }, now) {
  const { live, expired } = partitionByExpiry(campaigns, now)
  const facts = computeOverviewFacts(live, now)
  return {
    live,
    expired,
    archive: mergeArchive(archived, expired),
    facts,
    stats: computeStats(live, facts, payloadFacts, now),
  }
}

/**
 * slug → kampanyadaki `insurer` metni. Kayıt-defteri adı (ör. "Allianz Yaşam ve
 * Emeklilik") kampanya adıyla ("Allianz Türkiye") aynı olmayabilir; şirket
 * seçimi slug ile yapılır ve buradan filtre değerine çevrilir. Bir slug birden
 * çok adla geçerse en çok kampanyalı ad (eşitlikte alfabetik ilk) seçilir.
 * @param {Array} list
 * @returns {Map<string,string>}
 */
export function insurerNameBySlug(list) {
  const bySlug = new Map()
  for (const c of list) {
    if (!c.insurerSlug || !c.insurer) continue
    const names = bySlug.get(c.insurerSlug) ?? new Map()
    bySlug.set(c.insurerSlug, new Map(names).set(c.insurer, (names.get(c.insurer) ?? 0) + 1))
  }
  const out = new Map()
  for (const [slug, names] of bySlug) {
    const [best] = [...names.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr'),
    )
    out.set(slug, best[0])
  }
  return out
}

/**
 * URL/seçim doğrulaması için canlı veri dizini (kategori/firma/tür kümeleri).
 * @param {Array} list
 */
export function liveFilterIndex(list) {
  return {
    categories: new Set(list.map((c) => c.category).filter(Boolean)),
    insurers: new Set(list.map((c) => c.insurer).filter(Boolean)),
    types: new Set(list.map((c) => c.type).filter((t) => t && t !== 'diger')),
  }
}

/**
 * Izgara sırası: şu an geçerli + başlangıcı bilinenler (en yeni başlayan önce)
 * → henüz başlamamışlar (en yakın başlangıç önce) → başlangıcı bilinmeyenler.
 * Yakında başlayacak kampanya öne çıkan (ilk) kart olup "aktif" izlenimi vermez;
 * yine de gizlenmez. Kararlı, girdiyi değiştirmez.
 * @param {Array} list
 * @param {Date} now
 */
export function orderForGrid(list, now) {
  const upcoming = list
    .filter((c) => isUpcoming(c, now))
    .sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0))
  const rest = sortByStart(list.filter((c) => !isUpcoming(c, now)))
  return [
    ...rest.filter((c) => c.startDate),
    ...upcoming,
    ...rest.filter((c) => !c.startDate),
  ]
}
