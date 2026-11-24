/**
 * Kampanya verisi üzerinde saf (immutable) yardımcı fonksiyonlar.
 * Hiçbir fonksiyon girdiyi değiştirmez; her zaman yeni dizi/değer döndürür.
 */
import { rewardAmountFromText } from './reward-core.js'
import { DAY_MS, trDayEndMs, trDayIndex, trDayStartMs } from './tr-date.js'

/** Kategori etiketleri (UI'da gösterim için). 'marka' ürün-bağımsız üçüncü
 *  kategoridir: bir BES/hayat ürününe BAĞLI OLMAYAN kampanyalar (etkileşim,
 *  perakende/partner ayrıcalığı, kardeş-şirket avantajı, sadakat kulübü) — bu
 *  yüzden bes/hayat altında değil, kendi kovasında gösterilir. */
export const CATEGORY_LABELS = {
  bes: 'BES',
  hayat: 'Hayat Sigortası',
  marka: 'Marka & Ayrıcalık',
}

/** Kampanya türü etiketleri (UI'da çip olarak; 'diger' gösterilmez).
 *  Anahtar SIRASI = UI tür-filtresi sırası (typesOf bu sırayı izler). */
export const TYPE_LABELS = {
  'ek-katki': 'Ek katkı payı',
  cekilis: 'Çekiliş',
  hediye: 'Hediye',
  indirim: 'İndirim',
  tavsiye: 'Tavsiye / referral',
  hosgeldin: 'Hoş geldin',
  taksit: 'Taksit',
  sadakat: 'Sadakat programı',
  diger: 'Diğer',
}

// — Zaman semantiği —
// Tüm tarih kararları TÜRKİYE takvim gününe göredir (tr-date.js): başlangıç günü
// 00:00 İstanbul'da başlar, bitiş günü 23:59:59 İstanbul'a dek sürer — ziyaretçinin
// saat diliminden bağımsız.

/**
 * Bitiş günü geçti mi? YALNIZ endDate'e bakar — başlangıcı bilinmeyen ama bitişi
 * geçmiş kampanya da süresi dolmuştur (eskiden "Güncel" görünüyordu).
 * @param {{endDate?: string}} campaign
 * @param {Date} [now]
 */
export function isExpired(campaign, now = new Date()) {
  return Boolean(campaign.endDate) && now.getTime() > trDayEndMs(campaign.endDate)
}

/**
 * Henüz başlamadı mı? (startDate gelecekte ve süresi dolmamış.) Eskiden bu
 * kampanyalar "Süresi doldu" etiketi alıyordu.
 * @param {{startDate?: string, endDate?: string}} campaign
 * @param {Date} [now]
 */
export function isUpcoming(campaign, now = new Date()) {
  return (
    Boolean(campaign.startDate) &&
    now.getTime() < trDayStartMs(campaign.startDate) &&
    !isExpired(campaign, now)
  )
}

/**
 * Bitişe kalan TAKVİM günü: bitiş günü bugünse 0 ("son gün"), yarınsa 1;
 * süresi dolmuşsa negatif.
 * @param {{endDate: string}} campaign
 * @param {Date} [now]
 * @returns {number}
 */
export function daysLeft(campaign, now = new Date()) {
  return trDayIndex(campaign.endDate) - trDayIndex(now)
}

/**
 * Kampanya ŞU AN geçerli mi? Süresi dolmamış ve başlamış (ya da başlangıcı
 * bilinmiyor) — "şu an aktif" sayaçlarının ölçütü. Tarihsiz liste düzeyi veri
 * güncel sayılır.
 * @param {{startDate?: string, endDate?: string}} campaign
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isCurrent(campaign, now = new Date()) {
  return !isExpired(campaign, now) && !isUpcoming(campaign, now)
}

/**
 * Render-anı süre ayrımı. Payload build anında "devam eden" listesidir; veri
 * bayatladıkça (build ile ziyaret arasında) bazı kayıtların süresi dolar. Bunlar
 * canlı akıştan çıkarılıp arşive gider — ölü kampanya "aktif" görünmez.
 * `live` henüz başlamamışları da içerir (kartta "Yakında" olarak gösterilir).
 * @param {Array} list
 * @param {Date} [now]
 * @returns {{live: Array, expired: Array}}
 */
export function partitionByExpiry(list, now = new Date()) {
  return {
    live: list.filter((c) => !isExpired(c, now)),
    expired: list.filter((c) => isExpired(c, now)),
  }
}

/**
 * Payload arşivi + render anında süresi dolanlar → tek arşiv listesi (id'ye göre
 * tekil; bitiş tarihi azalan, eşitlikte id — kararlı karşılaştırıcı).
 * @param {Array} archived  payload `archived`
 * @param {Array} expiredNow  partitionByExpiry().expired
 */
export function mergeArchive(archived, expiredNow) {
  const byId = new Map()
  for (const c of [...(archived ?? []), ...(expiredNow ?? [])]) byId.set(c.id, c)
  return [...byId.values()].sort((a, b) => {
    const ae = a.endDate ?? ''
    const be = b.endDate ?? ''
    if (ae !== be) return ae < be ? 1 : -1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

/**
 * Verinin yaşı — TÜRKİYE TAKVİM GÜNÜ farkı ("X gün önce"; tr-date.js, sabit UTC+3).
 * Geçen 24 saatlik blok SAYILMAZ: 28 Haz 19:04 (TR) derlemesi 11 Kas'ta "136 gün
 * önce"dir (blok sayımı 135 diyordu); aynı TR gününde 0, ertesi TR gününde 00:00'dan
 * itibaren 1. Çip `useNow` ile TR gece yarısında artar. Gelecek tarihli → 0.
 * generatedAt yoksa/bozuksa null.
 * @param {string|null|undefined} generatedAt
 * @param {Date} [now]
 */
export function dataAgeDays(generatedAt, now = new Date()) {
  if (Number.isNaN(Date.parse(generatedAt ?? ''))) return null
  const days = trDayIndex(now) - trDayIndex(generatedAt)
  return Number.isNaN(days) ? null : Math.max(0, days)
}

/**
 * Kampanyaları kategoriye göre filtreler. 'all' tümünü döndürür.
 * @param {Array} list
 * @param {'all'|'bes'|'hayat'} filterId
 * @returns {Array}
 */
export function filterByCategory(list, filterId) {
  if (filterId === 'all') return [...list]
  return list.filter((c) => c.category === filterId)
}

/**
 * En son başlatılan kampanya en üstte (startDate DESC); başlangıç tarihi
 * olmayanlar en sona. Girdiyi değiştirmez. Eşit tarihlerde girdi sırası korunur
 * (Array.sort kararlıdır — generated JSON zaten insurerSlug/id'ye göre sıralı).
 * @param {Array} list
 * @returns {Array}
 */
export function sortByStart(list) {
  return [...list].sort((a, b) => {
    const at = a.startDate ? new Date(a.startDate).getTime() : -Infinity
    const bt = b.startDate ? new Date(b.startDate).getTime() : -Infinity
    return bt - at
  })
}

/**
 * Metin aramasıyla filtreler (şirket/ad/başlık/ürün/ödül/özet üzerinde).
 * @param {Array} list
 * @param {string} query
 * @returns {Array}
 */
export function searchCampaigns(list, query) {
  const q = searchKey(query).trim()
  if (!q) return [...list]
  return list.filter((c) => {
    const hay = searchKey(
      [c.insurer, c.name, c.title, c.product, c.reward, c.summary].filter(Boolean).join(' '),
    )
    return hay.includes(q)
  })
}

/**
 * Listedeki benzersiz şirketleri sayımıyla döndürür (ada göre sıralı).
 * @param {Array} list
 * @returns {Array<{insurer:string, slug:string, count:number}>}
 */
export function insurersOf(list) {
  const map = new Map()
  for (const c of list) {
    const prev = map.get(c.insurer)
    map.set(c.insurer, {
      insurer: c.insurer,
      slug: c.insurerSlug,
      count: (prev?.count ?? 0) + 1,
    })
  }
  return [...map.values()].sort((a, b) =>
    a.insurer.localeCompare(b.insurer, 'tr'),
  )
}

/**
 * Şirkete göre filtreler. 'all'/boş tümünü döndürür.
 * @param {Array} list
 * @param {string} insurer
 * @returns {Array}
 */
export function filterByInsurer(list, insurer) {
  if (!insurer || insurer === 'all') return [...list]
  return list.filter((c) => c.insurer === insurer)
}

/**
 * Listedeki kullanılan kampanya türlerini sayımıyla döndürür.
 * 'diger' ve boş tür hariç; TYPE_LABELS anahtar sırasına göre sıralı (deterministik).
 * @param {Array} list
 * @returns {Array<{id:string, label:string, count:number}>}
 */
export function typesOf(list) {
  const counts = new Map()
  for (const c of list) {
    if (!c.type || c.type === 'diger') continue
    counts.set(c.type, (counts.get(c.type) ?? 0) + 1)
  }
  return Object.keys(TYPE_LABELS)
    .filter((id) => id !== 'diger' && counts.has(id))
    .map((id) => ({ id, label: TYPE_LABELS[id], count: counts.get(id) }))
}

/**
 * Kampanyaları türe göre filtreler. 'all'/boş tümünü döndürür.
 * @param {Array} list
 * @param {string} type
 * @returns {Array}
 */
export function filterByType(list, type) {
  if (!type || type === 'all') return [...list]
  return list.filter((c) => c.type === type)
}

/**
 * En sık görülen kampanya türü ('diger'/boş hariç) veya null.
 * @param {Array} list
 * @returns {{id:string, label:string, count:number}|null}
 */
export function topType(list) {
  const types = typesOf(list)
  if (types.length === 0) return null
  return types.reduce((top, t) => (t.count > top.count ? t : top), types[0])
}

/**
 * Bitişine `days` günden az kalan AKTİF kampanya sayısı.
 * @param {Array} list
 * @param {number} [days]
 * @param {Date} [now]
 * @returns {number}
 */
export function endingSoonCount(list, days = 14, now = new Date()) {
  return list.filter(
    (c) => c.endDate && isCurrent(c, now) && daysLeft(c, now) <= days,
  ).length
}

/**
 * Bir kampanyanın geçen/kalan süresini GERÇEK tarihlerinden türetir.
 * Her iki tarih de yoksa (veya süre <=0) null. Uydurma yok — yalnız
 * startDate/endDate; daysLeft semantiğini yeniden kullanır.
 * @param {{startDate?: string, endDate?: string}} campaign
 * @param {Date} [now]
 * @returns {{pct:number, remainingDays:number}|null}
 */
export function durationProgress(campaign, now = new Date()) {
  if (!campaign.startDate || !campaign.endDate) return null
  const start = trDayStartMs(campaign.startDate)
  const total = trDayEndMs(campaign.endDate) - start
  if (!(total > 0)) return null
  const elapsed = Math.min(Math.max(now.getTime() - start, 0), total)
  return {
    pct: Math.round((elapsed / total) * 100),
    remainingDays: daysLeft(campaign, now),
  }
}

/**
 * Kampanya yeni mi? Ölçüt: kampanyanın `startDate`'i SON `days` gün içinde mi
 * (yani son 1 hafta içinde BAŞLADI mı). Radarın kampanyayı ne zaman gördüğü
 * (`firstSeen`) ARTIK rozeti etkilemez — yalnız RSS sıralamasında kullanılır.
 * startDate yoksa "yeni" değildir; henüz başlamamış (gelecek tarihli) kampanya
 * da "yeni" değildir (`diffDays >= 0`).
 * @param {{startDate?: string}} campaign
 * @param {number} [days]
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isNew(campaign, days = 7, now = new Date()) {
  if (!campaign.startDate) return false
  // TR takvim-günü farkı → saat diliminden/günün saatinden bağımsız, kararlı
  // pencere: tam `days` gün önce başlayan da "yeni" sayılır.
  const diffDays = trDayIndex(now) - trDayIndex(campaign.startDate)
  return diffDays >= 0 && diffDays <= days
}

// Biçimleyici UTC'de çalışır; girdi önce TR takvim gününe kaydırılır → çıktı
// izleyicinin saat diliminden bağımsız olarak TR günüdür (31 Tem → "31 Tem",
// New York'taki ziyaretçide de).
const DATE_FMT = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/**
 * ISO tarihi (gün ya da tam zaman damgası) Türkçe okunur TR günü biçimine
 * çevirir (ör. "01 Tem 2026"). Geçersiz girdide boş metin (RangeError yok).
 * @param {string} isoDate
 * @returns {string}
 */
export function formatDate(isoDate) {
  const idx = trDayIndex(isoDate)
  if (Number.isNaN(idx)) return ''
  return DATE_FMT.format(new Date(idx * DAY_MS))
}

const TR_FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' }
// Kesme işareti türevleri (’ ‘ ʼ ′ ´ ` ＇) → ASCII "'". Veride ikisi karışık
// ("BES'e" / "Dialog’tan"); iOS akıllı noktalama da yazılan ' işaretini ’ yapar.
const APOSTROPHES = /[‘’‛ʼ′´`＇]/g

/**
 * Arama için katlama: Türkçe küçük harf + aksan/ı katlaması + kesme işareti
 * tekleştirme + boşluk daraltma. Hem sorgu hem metin katlanır → "turkiye",
 * "TURKIYE", "Türkiye", "TÜRKİYE" hepsi eşleşir; "Bankası’na" ile "bankası'na"
 * aynı metne katlanır. Kesme işareti SİLİNMEZ ("'") — partner desenleri
 * (`\bacev\b` → "AÇEV'den") sözcük sınırına dayanır; kesmesiz sorgu için
 * `searchCampaigns` ayrıca kesmeleri yok sayar.
 * @param {string|null|undefined} s
 * @returns {string}
 */
export function foldForSearch(s) {
  return String(s ?? '')
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâîû]/g, (ch) => TR_FOLD[ch])
    // NFKD'den ÖNCE: ´ (U+00B4) NFKD'de boşluk + birleşik aksana ayrışır.
    .replace(APOSTROPHES, "'")
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
}

/** Arama karşılaştırma anahtarı: katlanmış metin, kesme işaretleri yok sayılır
 *  ("is bankasina" sorgusu "İş Bankası’na" metnini bulur). */
const searchKey = (s) => foldForSearch(s).replace(/'/g, '')

const RELATIVE_FMT = new Intl.RelativeTimeFormat('tr-TR', { numeric: 'auto' })

/**
 * ISO tarihi göreli Türkçe metne çevirir (ör. "2 saat önce", "dün").
 * @param {string} isoDate
 * @param {Date} [now]
 * @returns {string}
 */
export function formatRelative(isoDate, now = new Date()) {
  const mins = Math.round((new Date(isoDate).getTime() - now.getTime()) / 60000)
  if (Math.abs(mins) < 60) return RELATIVE_FMT.format(mins, 'minute')
  const hours = Math.round(mins / 60)
  if (Math.abs(hours) < 24) return RELATIVE_FMT.format(hours, 'hour')
  const days = Math.round(hours / 24)
  if (Math.abs(days) < 30) return RELATIVE_FMT.format(days, 'day')
  return RELATIVE_FMT.format(Math.round(days / 30), 'month')
}

/**
 * Kampanyanın `reward` metnindeki en yüksek TL ödül tutarını döndürür (yoksa 0).
 * Kurallar ve tek kaynak: `reward-core.js` (boru hattının topReward'ı da aynı
 * fonksiyonu kullanır). Uydurma yok — yalnız gerçek reward metninden.
 * @param {{reward?: string}} campaign
 * @returns {number}
 */
export function rewardAmount(campaign) {
  return rewardAmountFromText(campaign?.reward)
}

const TRY_FMT = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 })
const TRY_FMT_KURUS = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * TL tutarını "₺10.000" biçimine çevirir. Kuruşlu tutar YUVARLANMAZ — kaynaktaki
 * gibi iki haneyle gösterilir ("1.250,50 TL" → "₺1.250,50"; eskiden "₺1.251"
 * kaynakta olmayan, üstelik kaynaktan BÜYÜK bir rakam gösteriyordu).
 * @param {number} amount
 * @returns {string}
 */
export function formatTRY(amount) {
  const fmt = Number.isFinite(amount) && !Number.isInteger(amount) ? TRY_FMT_KURUS : TRY_FMT
  return `₺${fmt.format(amount)}`
}
