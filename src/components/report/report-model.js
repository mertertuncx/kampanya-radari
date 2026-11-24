/**
 * PrintReport modeli — saf türetmeler (render'dan ayrı, test edilebilir).
 * Kampanya kısmı BASKI anına göre kurulur (report-live.js); sosyal kısım Sosyal
 * Nabız ile AYNI pencereyi (derleme anına sabitli) kullanır; resmî/fon kısmı
 * zamandan bağımsızdır (modül düzeyinde bir kez hesaplanır).
 */
import { socialAccounts, socialMeta } from '../../data/social.js'
import { companyStats } from '../../data/official.js'
import { fundsByInsurer, fundsTotals } from '../../data/funds.js'
import { allFunds } from '../../data/funds-table.js'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import {
  allCampaignPosts,
  countPostsBySlug,
  insurerMapFrom,
  rankPosts,
  socialAnchorMs,
  themeFrequency,
  toneDistribution,
  windowPosts,
} from '../../lib/social.js'
import {
  bestFundReturn,
  medianReturn,
  mergeCompanyRows,
  sortFundsByReturn,
} from '../../lib/official.js'
import { freshnessOf } from '../../lib/live-model.js'
import { carriedSummary, isCarried, isCompanyBestCarried } from './fund-carry.js'

export { CAT_ORDER, ENDING_SOON_DAYS, campaignModel } from './report-live.js'
export const TOP_POSTS = 12
export const TOP_FUNDS = 10

/**
 * "Firma başına sosyal varlık" satırları: gönderi sayısı başlıktaki toplamla
 * AYNI pencereli kümeden (eskiden hesabın tüm çekilen gönderileri sayılıyordu:
 * sütun toplamı 112, başlık 105). Gönderisi çekilmiş her hesap listelenir;
 * penceresinde gönderisi yoksa 0 yazılır (takipçi bilgisi kaybolmaz).
 * @param {ReadonlyArray<object>} accounts
 * @param {ReadonlyArray<{slug:string}>} posts  windowPosts çıktısı
 */
export function accountRows(accounts, posts) {
  const counts = countPostsBySlug(posts)
  return accounts
    .filter((a) => a.posts?.length)
    .map((a) => ({ ...a, windowPostCount: counts.get(a.slug) ?? 0 }))
    .sort((a, b) => (b.followers ?? 0) - (a.followers ?? 0))
}

/** Şansa bağlı teklif işaretleri (küçük harf, TR). Yarışma önce: "yarışmaya katıl,
 *  … kazanma şansı" bir yarışmadır, çekiliş değil. */
const CHANCE_KINDS = [
  { label: 'Yarışma', pattern: /yarışma/ },
  { label: 'Çekiliş', pattern: /çekiliş|kura ile|kazanma şansı/ },
]

/**
 * Gönderideki teklif şansa bağlıysa türü ("Çekiliş" | "Yarışma"), değilse null.
 * Teklif alanı çoğu zaman yalnız ödülü yazar ("50.000 TL Pazarama hediye çeki");
 * çekilişle kazanılabildiğini özet/konu söyler.
 * @param {{campaignSummary?:string|null, offerDetail?:string|null, topic?:string|null}|null|undefined} analysis
 * @returns {'Çekiliş'|'Yarışma'|null}
 */
export function offerChanceKind(analysis) {
  const text = [analysis?.campaignSummary, analysis?.offerDetail, analysis?.topic]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('tr')
  return CHANCE_KINDS.find((k) => k.pattern.test(text))?.label ?? null
}

/**
 * PDF "Teklif" hücresi: şansa bağlı ödül garantili kazanç gibi okunmasın diye türü
 * öne yazılır ("Çekiliş: 50.000 TL Pazarama hediye çeki"); metin zaten söylüyorsa
 * tekrarlanmaz. Teklif yoksa null.
 * @param {Parameters<typeof offerChanceKind>[0]} analysis
 * @returns {string|null}
 */
export function offerCell(analysis) {
  const offer = analysis?.offerDetail
  if (!offer) return null
  const kind = offerChanceKind(analysis)
  if (!kind || offer.toLocaleLowerCase('tr').includes(kind.toLocaleLowerCase('tr'))) return offer
  return `${kind}: ${offer}`
}

/**
 * Sosyal anlık görüntü rapor tarihine göre bayatsa (ekrandaki Sosyal Nabız ile AYNI
 * eşik: freshnessOf) uyarı verisi; tazeyse/tarihsizse null. Gönderilerde duyurulan
 * kampanyalar bitiş tarihine göre süzülmez → bayat görüntüde süresi dolmuş olabilir.
 * @param {string|null|undefined} generatedAt
 * @param {Date} now  rapor (baskı) anı
 * @returns {{ageDays:number, asOf:string}|null}
 */
export function socialStaleness(generatedAt, now) {
  if (!generatedAt) return null
  const { ageDays, isStale } = freshnessOf(generatedAt, now)
  return isStale ? { ageDays, asOf: generatedAt } : null
}

/** @param {Date} now */
export function socialModel(now) {
  const anchorMs = socialAnchorMs(socialMeta?.generatedAt, now.getTime())
  const posts = windowPosts(socialAccounts, insurerMapFrom(TRACKED_INSURERS), anchorMs)
  const campaignPosts = allCampaignPosts(posts)
  return {
    hasData: posts.length > 0,
    posts,
    campaignPostCount: campaignPosts.length,
    themeRows: themeFrequency(posts, 8),
    toneRows: toneDistribution(posts),
    topPosts: rankPosts(campaignPosts, anchorMs).slice(0, TOP_POSTS),
    byFollowers: accountRows(socialAccounts, posts),
    accountCount: socialMeta?.accountCount ?? socialAccounts.length,
    generatedAt: socialMeta?.generatedAt ?? null,
    stale: socialStaleness(socialMeta?.generatedAt, now),
  }
}

const fundStat = (period) => ({
  best: bestFundReturn(allFunds, period),
  median: medianReturn(allFunds, period),
})

const companyRows = mergeCompanyRows(
  companyStats,
  fundsByInsurer,
  TRACKED_INSURERS,
  fundsTotals?.fundSize ?? null,
)
  .filter((r) => r.participants != null || r.voluntaryFund != null || r.fundSize != null)
  .map((r) => ({ ...r, bestR1yCarried: isCompanyBestCarried(allFunds, r.slug, r.bestR1y) }))

/** Resmî/fon özeti — veri statik, bir kez hesaplanır. Taşınan (önceki gün)
 *  getiriler satır düzeyinde işaretlenir; `carriedReturns` dipnotu besler. */
export const OFFICIAL_MODEL = {
  companyRows,
  topFunds: sortFundsByReturn(allFunds, 'r1y')
    .slice(0, TOP_FUNDS)
    .map((f) => ({ ...f, returnsCarried: isCarried(f, 'returns') })),
  stats: { r1y: fundStat('r1y'), r3y: fundStat('r3y'), r5y: fundStat('r5y') },
  carriedReturns: carriedSummary(allFunds, 'returns'),
}
