/**
 * Türkiye takvim günü yardımcıları — TEK KAYNAK (ön yüz + boru hattı).
 *
 * Kampanya tarihleri sigortacının ilan ettiği TÜRKİYE takvim günüdür
 * ("31.07.2026'ya kadar" = 31 Temmuz 23:59 İstanbul). Eskiden:
 * - `new Date('2026-07-31')` UTC gece yarısı olarak çözülüp `setHours` YEREL
 *   saatle uygulanıyordu → UTC-eksi bir ziyaretçide kampanya bir gün erken
 *   bitiyor, TR'de ise başlangıç günü 03:00'e kadar "başlamamış" görünüyordu;
 * - boru hattı "bugün"ü `toISOString()` (UTC) ile alıyordu → TR'de 00:00–03:00
 *   arası dün sanılıyordu.
 * Europe/Istanbul 2016'dan beri sabit UTC+3'tür (yaz saati yok); sabit ofset
 * ICU/saat dilimi veritabanına bağımlılık olmadan deterministik sonuç verir.
 * Saf, bağımlılıksız.
 */

export const TR_OFFSET_MS = 3 * 60 * 60 * 1000
export const DAY_MS = 86_400_000
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/** Bir anın Türkiye takvim günü: 'YYYY-MM-DD'. */
export function trDateString(date = new Date()) {
  const ms = date instanceof Date ? date.getTime() : Number(date)
  return new Date(ms + TR_OFFSET_MS).toISOString().slice(0, 10)
}

/**
 * ISO gün ('YYYY-MM-DD') ya da tam zaman damgası → o TR gününün indeksi
 * (1970-01-01'den gün sayısı). Geçersizse NaN.
 */
export function trDayIndex(iso) {
  if (iso instanceof Date) return Math.floor((iso.getTime() + TR_OFFSET_MS) / DAY_MS)
  const m = DATE_ONLY.exec(String(iso ?? ''))
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS
  const t = Date.parse(iso)
  return Number.isNaN(t) ? NaN : Math.floor((t + TR_OFFSET_MS) / DAY_MS)
}

/** O TR gününün başlangıç anı (00:00 İstanbul) — ms. */
export const trDayStartMs = (iso) => trDayIndex(iso) * DAY_MS - TR_OFFSET_MS

/** O TR gününün son anı (23:59:59.999 İstanbul) — ms. */
export const trDayEndMs = (iso) => trDayStartMs(iso) + DAY_MS - 1

/**
 * "Bugün" referansını TR takvim gününe çevirir. Kabul: Date, 'YYYY-MM-DD'
 * (olduğu gibi — zaten bir TR günüdür) ya da tam zaman damgası metni (ör. payload
 * `generatedAt` '2026-07-31T22:30:00.000Z' → '2026-08-01': UTC tarihi DEĞİL, o
 * anın İstanbul günü). Geçersiz/takvimde olmayan girdide null.
 * @param {Date|string|number} value
 * @returns {string|null}
 */
export function toTrDate(value) {
  if (value instanceof Date || typeof value === 'number') {
    const ms = Number(value instanceof Date ? value.getTime() : value)
    return Number.isFinite(ms) ? trDateString(ms) : null
  }
  const s = String(value ?? '')
  if (DATE_ONLY.test(s)) return shiftTrDate(s, 0) === s ? s : null
  const t = Date.parse(s)
  return Number.isNaN(t) ? null : trDateString(t)
}

/** 'YYYY-MM-DD' gününe `days` gün ekler (TR takvimi; saf). */
export function shiftTrDate(iso, days) {
  return new Date((trDayIndex(iso) + days) * DAY_MS).toISOString().slice(0, 10)
}
