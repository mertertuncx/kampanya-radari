/**
 * İlk ekranın iki sorusu — "en yeni hangileri?" ve "en büyük ödül hangisi?" —
 * için saf seçiciler. Girdiyi değiştirmez; yalnız canlı (süresi dolmamış) küme
 * verilmelidir (App → model.live).
 */
import { isUpcoming, sortByStart } from './campaigns.js'
import { shiftTrDate, toTrDate } from './tr-date.js'

/** "Yeni" sayılacak en eski başlangıç: bugünden bu kadar gün önce. */
export const NEWEST_WINDOW_DAYS = 60

/**
 * En yeni başlayan kampanyalar: başlangıcı bilinen, BAŞLAMIŞ ve son
 * NEWEST_WINDOW_DAYS gün içinde başlamış olanlar, yeniden eskiye. Henüz
 * başlamamış (yakında) ve aylar önce başlamış olanlar hariç.
 * @param {Array} live
 * @param {number} [limit]
 * @param {Date} [now]
 * @param {number} [windowDays]
 */
export function newestCampaigns(live, limit = 6, now = new Date(), windowDays = NEWEST_WINDOW_DAYS) {
  const today = toTrDate(now)
  const cutoff = shiftTrDate(today, -windowDays)
  const started = (live ?? []).filter(
    (c) => c?.startDate && !isUpcoming(c, now) && c.startDate >= cutoff,
  )
  return sortByStart(started).slice(0, limit)
}

/**
 * `facts.topReward` (ad + şirket + ödül metni taşır) → canlı kümedeki asıl kayıt
 * (kaynak bağlantısı ve bitiş tarihi için). Ödül metni de eşleşmeli: aynı şirketin
 * aynı adlı iki kaydı (BES/hayat ikizi) yanlış bağlantı vermesin. Bulunamazsa null.
 * @param {Array} live
 * @param {{insurer?:string, name?:string}|null} topReward
 */
export function findTopRewardCampaign(live, topReward) {
  if (!topReward) return null
  return (
    (live ?? []).find(
      (c) =>
        (c?.insurer || '') === (topReward.insurer || '') &&
        (c.name || c.title) === topReward.name &&
        (topReward.reward == null || c.reward === topReward.reward),
    ) ?? null
  )
}
