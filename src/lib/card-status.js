/**
 * Kampanya kartı durum etiketi — saf yardımcı (test edilebilir).
 */
import { daysLeft, formatDate, isExpired, isUpcoming } from './campaigns.js'

/** Bu kadar gün (ve altı) kalan kampanya "N gün kaldı" uyarısı alır. */
export const ENDING_SOON_DAYS = 14

/** "19 Eki 2026" → "19 Eki" (durum çipinde yıl gürültüsü olmasın). */
const shortDate = (iso) => formatDate(iso).replace(/\s\d{4}$/, '')

/**
 * Kart durumu — tek `now` ile (App mount anı) ve TR takvim günüyle:
 * süresi doldu → yakında (başlangıç günüyle) → son gün → N gün kaldı → aktif;
 * bitişi bilinmeyen (tarihsiz ya da yalnız başlangıçlı) geçerli kampanya "Güncel".
 * Yalnız bitişi bilinen kampanya da aynı daysLeft mantığını izler.
 */
export function getStatus(campaign, now = new Date()) {
  if (isExpired(campaign, now)) return { label: 'Süresi doldu', tone: 'expired' }
  if (isUpcoming(campaign, now)) {
    return { label: `Yakında · ${shortDate(campaign.startDate)}`, tone: 'upcoming' }
  }
  if (!campaign.endDate) return { label: 'Güncel', tone: 'neutral' }
  const remaining = daysLeft(campaign, now)
  if (remaining === 0) return { label: 'Son gün', tone: 'soon' }
  if (remaining <= ENDING_SOON_DAYS) return { label: `${remaining} gün kaldı`, tone: 'soon' }
  return { label: 'Aktif', tone: 'active' }
}

