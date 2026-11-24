/**
 * Sosyal Nabız veri kaynağı (Instagram).
 *
 * `scripts/fetch-social.mjs` çalıştığında üretilen `src/data/social.generated.json`
 * varsa onu kullanır; yoksa boş döner (build KIRILMAZ — bölüm kendini gizler).
 * Üretilen dosya repoda VERSİYONLANIR (data-as-code), kampanya verisiyle aynı desen.
 *
 * Hesap şeması:
 * @typedef {Object} SocialAccount
 * @property {string}  slug        insurers.js TRACKED_INSURERS slug'ı ile eşleşir
 * @property {string}  instagram   '@' olmadan handle
 * @property {string}  profileUrl  IG profil URL'i
 * @property {boolean} verified    canlı doğrulama rozeti
 * @property {number|null} followers takipçi sayısı
 * @property {SocialPost[]} posts   son gönderiler (yeni → eski sırada değil; UI sıralar)
 *
 * Gönderi şeması:
 * @typedef {Object} SocialPost
 * @property {string} shortcode
 * @property {string} permalink
 * @property {string} caption
 * @property {string|null} mediaUrl     tam görsel (null olabilir; dış fbcdn adresi
 *   CSP'ce engellenir ve süresi dolar → UI istemez, yer tutucu çizer — mediaSrcOf)
 * @property {string|null} thumbnailUrl küçük görsel (aynı kural)
 * @property {string|null} timestamp    ISO 8601
 * @property {'image'|'carousel'|'video'} type
 * @property {boolean} isVideo
 * @property {number|null} likeCount
 * @property {number|null} commentCount
 * @property {Object} [analysis]        LLM (caption+görsel) — boş olabilir
 * @property {string|null} analysis.topic
 * @property {boolean} analysis.isCampaign
 * @property {string|null} analysis.campaignSummary
 * @property {string|null} analysis.tone
 * @property {string[]} analysis.themes
 * @property {boolean} analysis.hasOffer
 * @property {string|null} analysis.offerDetail
 * @property {string|null} analysis.cta
 */

// Üretilen dosya yoksa glob boş döner — build kırılmaz.
const generatedModules = import.meta.glob('./social.generated.json', {
  eager: true,
})
const generated = Object.values(generatedModules)[0]?.default ?? null

/** Sosyal hesaplar (her biri posts[] + analiz). Veri yoksa boş dizi. */
export const socialAccounts = generated?.accounts ?? []

/** Sosyal verinin derlenme anı (ISO) — yoksa null. Sosyal pencerenin referans
 *  anıdır (socialAnchorMs): Sosyal Nabız, PDF, kozmos ve aurora aynı anı kullanır. */
export const socialGeneratedAt = generated?.generatedAt ?? null

/** Sosyal veri (en az bir hesap) var mı? */
export const hasSocialData = socialAccounts.length > 0

/** Gönderiler LLM ile analiz edildi mi? */
export const socialAnalyzed = Boolean(generated?.analyzed)

/** Toplam çekilen gönderi sayısı. */
export const socialPostCount = generated?.postCount ?? 0

/** Kampanya olarak işaretlenen gönderi sayısı. */
export const socialCampaignPostCount = generated?.campaignPostCount ?? 0

/** Bölüme tek nesne olarak geçilen üst-veri (campaigns.js generatedAt kardeşi). */
export const socialMeta = {
  generatedAt: socialGeneratedAt,
  analyzed: socialAnalyzed,
  accountCount: generated?.accountCount ?? socialAccounts.length,
  postCount: socialPostCount,
  campaignPostCount: socialCampaignPostCount,
}

export default socialAccounts
