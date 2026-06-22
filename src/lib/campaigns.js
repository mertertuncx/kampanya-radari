/**
 * Kampanya verisi üzerinde saf (immutable) yardımcı fonksiyonlar.
 * Hiçbir fonksiyon girdiyi değiştirmez; her zaman yeni dizi/değer döndürür.
 */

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

/** Filtre seçenekleri — UI sırasını da belirler. */
export const FILTERS = [
  { id: 'all', label: 'Tümü' },
  { id: 'bes', label: 'BES' },
  { id: 'hayat', label: 'Hayat Sigortası' },
  { id: 'marka', label: 'Ayrıcalık' },
]

/**
 * Bir kampanyanın verilen tarihte aktif olup olmadığını döndürür.
 * @param {{startDate: string, endDate: string}} campaign
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isActive(campaign, now = new Date()) {
  const start = new Date(campaign.startDate)
  const end = new Date(campaign.endDate)
  // Bitiş gününün sonuna kadar aktif kabul et.
  end.setHours(23, 59, 59, 999)
  return now >= start && now <= end
}

/**
 * Kampanyanın bitişine kalan gün sayısı (negatifse süresi dolmuş).
 * @param {{endDate: string}} campaign
 * @param {Date} [now]
 * @returns {number}
 */
export function daysLeft(campaign, now = new Date()) {
  const end = new Date(campaign.endDate)
  end.setHours(23, 59, 59, 999)
  const ms = end.getTime() - now.getTime()
  return Math.ceil(ms / (1000 * 60 * 60 * 24))
}

/**
 * Kampanya güncel mi? Tarih yoksa (liste düzeyi veri) güncel sayılır.
 * @param {{startDate?: string, endDate?: string}} campaign
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isCurrent(campaign, now = new Date()) {
  if (!campaign.startDate || !campaign.endDate) return true
  return isActive(campaign, now)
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
 * Aktif kampanyaları bitişe en yakın olan önce gelecek şekilde sıralar;
 * süresi dolmuşları sona atar. Girdiyi değiştirmez.
 * @param {Array} list
 * @param {Date} [now]
 * @returns {Array}
 */
export function sortByUrgency(list, now = new Date()) {
  return [...list].sort((a, b) => {
    const aCurrent = isCurrent(a, now)
    const bCurrent = isCurrent(b, now)
    if (aCurrent !== bCurrent) return aCurrent ? -1 : 1
    // Bitiş tarihi olanlar (yakında bitenler önce); tarihsizler en sona.
    const ad = a.endDate ? daysLeft(a, now) : Infinity
    const bd = b.endDate ? daysLeft(b, now) : Infinity
    return ad - bd
  })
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

/** Sıralama seçenekleri — UI sırasını da belirler. Varsayılan: başlangıç tarihi. */
export const SORTS = [
  { id: 'start', label: 'Başlangıç tarihi' },
  { id: 'urgency', label: 'Aciliyet' },
  { id: 'insurer', label: 'Şirket' },
  { id: 'ending', label: 'Bitişe yakın' },
]

/**
 * Metin aramasıyla filtreler (şirket/ad/başlık/ürün/ödül/özet üzerinde).
 * @param {Array} list
 * @param {string} query
 * @returns {Array}
 */
export function searchCampaigns(list, query) {
  const q = (query || '').trim().toLocaleLowerCase('tr')
  if (!q) return [...list]
  return list.filter((c) => {
    const hay = [c.insurer, c.name, c.title, c.product, c.reward, c.summary]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('tr')
    return hay.includes(q)
  })
}

/**
 * Verilen moda göre sıralar (immutable). 'start' | 'urgency' | 'insurer' | 'ending'.
 * @param {Array} list
 * @param {string} mode
 * @param {Date} [now]
 * @returns {Array}
 */
export function sortCampaigns(list, mode, now = new Date()) {
  if (mode === 'start') {
    return sortByStart(list)
  }
  if (mode === 'insurer') {
    return [...list].sort((a, b) => a.insurer.localeCompare(b.insurer, 'tr'))
  }
  if (mode === 'ending') {
    return [...list].sort((a, b) => {
      const ad = a.endDate ? daysLeft(a, now) : Infinity
      const bd = b.endDate ? daysLeft(b, now) : Infinity
      return ad - bd
    })
  }
  return sortByUrgency(list, now)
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
    (c) => c.endDate && isActive(c, now) && daysLeft(c, now) <= days,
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
  const start = new Date(campaign.startDate).getTime()
  const end = new Date(campaign.endDate)
  end.setHours(23, 59, 59, 999)
  const total = end.getTime() - start
  if (total <= 0) return null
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
  const ref = campaign.startDate
  if (!ref) return false
  const startMs = Date.parse(`${ref}T00:00:00Z`)
  if (Number.isNaN(startMs)) return false
  // Takvim-günü farkı (UTC gün başına indirilir) → saat-diliminden/öğlen kaymasından
  // bağımsız, kararlı pencere: tam `days` gün önce başlayan da "yeni" sayılır.
  const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const diffDays = (todayMs - startMs) / 86_400_000
  return diffDays >= 0 && diffDays <= days
}

const DATE_FMT = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

/**
 * ISO tarihi Türkçe okunur biçime çevirir (ör. "01 Tem 2026").
 * @param {string} isoDate
 * @returns {string}
 */
export function formatDate(isoDate) {
  return DATE_FMT.format(new Date(isoDate))
}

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
 * Yalnız ₺/TL/lira işaretine bağlı sayılar okunur (yüzde/mil/puan/çekiliş ödülleri
 * 0 sayılır — kıyaslamaya girmez). **teminat** (sigorta kapsamı) ve **prim**
 * (maliyet) tutarları ödül DEĞİLDİR, elenir. Türkçe biçim: binlik '.', ondalık ','.
 * Uydurma yok — yalnız gerçek reward metninden.
 * @param {{reward?: string}} campaign
 * @returns {number}
 */
export function rewardAmount(campaign) {
  const text = campaign?.reward
  if (!text) return 0
  const re =
    /(?:₺\s*(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?))|((?:\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?))\s*(?:tl|₺|lira)\b/gi
  let max = 0
  let m
  while ((m = re.exec(text)) !== null) {
    const ctx = text.slice(m.index, m.index + m[0].length + 22)
    if (/teminat|prim/i.test(ctx)) continue
    const raw = m[1] ?? m[2]
    const n = parseFloat(String(raw).replace(/\./g, '').replace(',', '.'))
    if (Number.isFinite(n) && n > max) max = n
  }
  return max
}

const TRY_FMT = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 })

/**
 * Tam sayı TL tutarını "₺10.000" biçimine çevirir.
 * @param {number} amount
 * @returns {string}
 */
export function formatTRY(amount) {
  return `₺${TRY_FMT.format(amount)}`
}
