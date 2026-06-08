/**
 * Kampanya verisi üzerinde saf (immutable) yardımcı fonksiyonlar.
 * Hiçbir fonksiyon girdiyi değiştirmez; her zaman yeni dizi/değer döndürür.
 */

/** Kategori etiketleri (UI'da gösterim için). */
export const CATEGORY_LABELS = {
  bes: 'BES',
  hayat: 'Hayat Sigortası',
}

/** Kampanya türü etiketleri (UI'da çip olarak; 'diger' gösterilmez). */
export const TYPE_LABELS = {
  cekilis: 'Çekiliş',
  'ek-katki': 'Ek katkı payı',
  indirim: 'İndirim',
  bonus: 'Bonus / Chip-para',
  hediye: 'Hediye',
  diger: 'Diğer',
}

/** Filtre seçenekleri — UI sırasını da belirler. */
export const FILTERS = [
  { id: 'all', label: 'Tümü' },
  { id: 'bes', label: 'BES' },
  { id: 'hayat', label: 'Hayat Sigortası' },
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

/** Sıralama seçenekleri — UI sırasını da belirler. */
export const SORTS = [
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
 * Verilen moda göre sıralar (immutable). 'urgency' | 'insurer' | 'ending'.
 * @param {Array} list
 * @param {string} mode
 * @param {Date} [now]
 * @returns {Array}
 */
export function sortCampaigns(list, mode, now = new Date()) {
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
