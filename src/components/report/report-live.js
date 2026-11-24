/**
 * PDF raporunun kampanya modeli — BASKI anına göre (saf, test edilebilir).
 *
 * Rapor yalnız yazdırırken bağlanır ve kapağa "Rapor tarihi" olarak BASKI anını
 * yazar. App'in `now`'ı ise mount anında donar: sekme gece yarısını geçip açık
 * kalırsa, mount anının canlı kümesiyle kurulan rapor yeni tarihli kapağın
 * altında DÜN biten kampanyaları "aktif / (0g)" diye listeliyordu. Bu yüzden
 * canlı ayrım, olgular ve AI paragrafı kararı rapor tarihiyle AYNI anla yeniden
 * kurulur. Süre ayrımı tek yönlüdür (biten kampanya geri gelmez) → App'in
 * canlı kümesi de tam liste de girdi olarak güvenlidir.
 */
import { buildLiveModel, freshnessOf } from '../../lib/live-model.js'
import {
  CATEGORY_LABELS,
  daysLeft,
  formatDate,
  isCurrent,
  isUpcoming,
  typesOf,
} from '../../lib/campaigns.js'

export const CAT_ORDER = ['bes', 'hayat', 'marka']
export const ENDING_SOON_DAYS = 14
const ENDING_SOON_SHOWN = 6

/**
 * @param {Array} live  süresi dolmamış küme (yakında dahil)
 * @param {Date} now
 */
export function campaignModel(live, now) {
  const active = live.filter((c) => isCurrent(c, now))
  const upcoming = live.filter((c) => isUpcoming(c, now))
  const catCounts = CAT_ORDER.map((id) => ({
    id,
    label: CATEGORY_LABELS[id] || id,
    count: live.filter((c) => c.category === id).length,
  })).filter((r) => r.count > 0)
  const endingSoon = active
    .filter((c) => c.endDate && daysLeft(c, now) >= 0 && daysLeft(c, now) <= ENDING_SOON_DAYS)
    .sort((a, b) => daysLeft(a, now) - daysLeft(b, now))
    .slice(0, ENDING_SOON_SHOWN)
  return { active, upcoming, catCounts, typeRows: typesOf(live), endingSoon }
}

/**
 * Raporun kampanya kısmının tamamı, tek `printedAt` ile.
 * @param {{campaigns: Array, generatedAt: string|null, overview: string|null}} data
 * @param {Date} printedAt  kapağa basılan "Rapor tarihi" ile AYNI an
 */
export function reportCampaignModel({ campaigns, generatedAt, overview }, printedAt) {
  const { live, facts } = buildLiveModel({ campaigns }, printedAt)
  const freshness = freshnessOf(generatedAt, printedAt)
  return {
    live,
    facts,
    freshness,
    overview: freshness.canShowAiOverview ? overview : null,
    ...campaignModel(live, printedAt),
  }
}

/**
 * Yönetici özetinin tazelik notu — ekrandaki bayat-veri notuyla AYNI iddia:
 * SAYILAR rapor tarihine göre (süresi dolanlar çıkarılarak) yeniden hesaplanır,
 * kampanya KOŞULLARI ise son taramadaki haliyledir ve taramadan sonra başlayan
 * kampanyalar veride yoktur. "Her şey rapor tarihine göre güncel" izlenimi
 * vermez. Veri tazeyse ya da derleme anı bilinmiyorsa (örnek veri) null.
 * @param {{ generatedAt: string|null, freshness: {isStale:boolean, canShowAiOverview:boolean},
 *   hadOverview: boolean }} input  hadOverview: payload'da AI paragrafı var mıydı
 * @returns {string|null}
 */
export function reportStalenessNote({ generatedAt, freshness, hadOverview }) {
  if (!generatedAt || !freshness?.isStale) return null
  const scan = formatDate(generatedAt)
  const ai =
    hadOverview && !freshness.canShowAiOverview
      ? `Yapay zekâ özeti ${scan} tarihli veriye dayandığı için bu raporda yer almıyor. `
      : ''
  return (
    `${ai}Kampanya koşulları (ödül, tarih, katılım şartı) son taramadaki (${scan}) ` +
    'haliyle aktarıldı; sonradan değişmiş olabilir. Aktif kampanya, bitişe yakın ve firma ' +
    'sayıları bu taramadaki kampanyalardan, süresi rapor tarihi itibarıyla dolanlar ' +
    'çıkarılarak hesaplandı; taramadan sonra başlayan kampanyalar bu veride yok.'
  )
}
