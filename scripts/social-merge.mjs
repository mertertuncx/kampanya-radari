/**
 * Sosyal Nabız yayın birleştirme — saf, birim-test edilebilir. fetch-social.mjs'ten
 * ayrıldı.
 *
 * Kurallar:
 * - Bu koşuda çekilemeyen hesap SİLİNMEZ: önceki yayındaki hali `stale: true`
 *   ile taşınır (eskiden `posts: []` yazılıyor, oran sınırına takılan 7 hesap
 *   sağlık kapısından geçip siliniyordu). `staleSince` = verinin GERÇEKTEN
 *   çekildiği an (hesap başına `fetchedAt`), son yayının anı değil.
 * - `--only` ile kısmi çekim önceki yayına BİRLEŞTİRİLİR (diğer hesaplar korunur);
 *   ortak handle iki slug'la çift yazılmaz (`selectTargets` kanonik slug'ı seçer).
 * - LLM analizi bu koşuda boş kaldıysa (ölü anahtar, zaman aşımı, --no-llm) AYNI
 *   gönderinin (shortcode) önceki analizi taşınır — kampanya/tema bilgisi bir
 *   LLM kesintisinde sessizce silinmez. `analyzed` = yayında analiz VAR mı.
 * - Doğrulama bilgisi alınamadıysa önceki/kayıt değeri korunur (false varsayılmaz).
 * - İmzalı Instagram CDN URL'leri (fbcdn/cdninstagram, `oe=` son kullanma)
 *   YAYINA YAZILMAZ: birkaç günde ölürler, CSP onları zaten engeller ve ziyaretçi
 *   IP'sini Meta'ya sızdırırlar. Gönderi kalıcı `permalink` ile gösterilir.
 */

const SIGNED_MEDIA_HOST = /(^|\.)(fbcdn\.net|cdninstagram\.com)$/i
/** Taze çekilen hesap oranı bunun altındaysa yayın şüphelidir. */
export const MIN_FRESH_RATIO = 0.5
/** Taze gönderilerin bundan fazlası analizsizse (taşımadan sonra) AI-zengin veri düşer. */
export const MAX_UNANALYZED_RATIO = 0.5

/** İmzalı, süreli Instagram CDN URL'si mi? */
export function isSignedMediaUrl(url) {
  if (!url) return false
  try {
    const u = new URL(url)
    return SIGNED_MEDIA_HOST.test(u.hostname) || u.searchParams.has('oe')
  } catch {
    return false
  }
}

/** Yayına yazılacak gönderi: imzalı medya URL'leri ayıklanır. Saf. */
export function toPublicPost(post) {
  const out = { ...post }
  for (const k of ['mediaUrl', 'thumbnailUrl']) {
    if (isSignedMediaUrl(out[k])) out[k] = null
  }
  return out
}

/** Gönderinin anlamlı LLM analizi var mı? (`{}` = LLM kapalı/başarısız → YOK) */
export function hasAnalysis(post) {
  const a = post?.analysis
  return Boolean(a) && typeof a === 'object' && Object.keys(a).length > 0
}

/** Yayının en az bir gönderisinde analiz var mı? (null/boş → false) */
export function payloadHasAnalysis(payload) {
  return (payload?.accounts ?? []).some((a) => (a.posts ?? []).some(hasAnalysis))
}

/**
 * `--only` slug listesini hedef hesaplara çevirir. Saf.
 * Bilinmeyen (veya Instagram'ı olmayan) slug `invalid`'e düşer — çağıran reddeder
 * (yazım hatası "0 taze" ile dosyayı yeniden yazmasın). Ortak handle'ın TÜM
 * slug'ları kayıt sırasıyla döner → handle dedupe'u her koşuda AYNI (ilk) slug'ı
 * taşır (`--only qnb-emeklilik` → kanonik `qnb-sigorta`).
 * @returns {{targets: Array, invalid: string[]}}
 */
export function selectTargets(accounts, only = []) {
  const withIg = accounts.filter((a) => a.instagram)
  if (!only.length) return { targets: withIg, invalid: [] }
  const igSlugs = new Set(withIg.map((a) => a.slug))
  const invalid = only.filter((s) => !igSlugs.has(s))
  const handles = new Set(withIg.filter((a) => only.includes(a.slug)).map((a) => a.instagram))
  return { targets: withIg.filter((a) => handles.has(a.instagram)), invalid }
}

/** Önceki yayındaki analizler: shortcode → analysis (yalnız boş olmayanlar). */
function prevAnalysisIndex(prev) {
  const out = new Map()
  for (const a of prev?.accounts ?? []) {
    for (const p of a.posts ?? []) {
      if (p?.shortcode && hasAnalysis(p)) out.set(p.shortcode, p.analysis)
    }
  }
  return out
}

/** Bu koşunun analizi boşsa aynı gönderinin önceki analizi taşınır. Saf. */
function withCarriedAnalysis(post, prevAnalysis) {
  if (hasAnalysis(post)) return post
  const old = post?.shortcode ? prevAnalysis.get(post.shortcode) : undefined
  return old ? { ...post, analysis: old } : post
}

/** Çekilemeyen hedef hesap: önceki hali (stale) ya da boş yer tutucu. */
function carriedAccount(a, old, prev) {
  if (!old) {
    return { slug: a.slug, instagram: a.instagram, profileUrl: a.url, verified: a.verified, followers: null, posts: [] }
  }
  // Eski yayınlarda hesap başına fetchedAt yoktu → son çare olarak yayın anı.
  return { ...old, stale: true, staleSince: old.staleSince ?? old.fetchedAt ?? prev?.generatedAt ?? null }
}

/** Ortak handle (qnb-emeklilik/qnb-sigorta) çift sayılmasın — ilk slug taşır. */
function uniqueByHandle(targets) {
  const seen = new Set()
  return targets.filter((a) => {
    if (seen.has(a.instagram)) return false
    seen.add(a.instagram)
    return true
  })
}

/**
 * @param {object} args
 * @param {Array<{slug,instagram,url,verified}>} args.targets  bu koşuda hedeflenen hesaplar
 * @param {Map<string,{followers,isVerified,posts}>} args.byHandle  başarıyla çekilenler
 * @param {object|null} args.prev  önceki payload
 * @param {Array} args.errors
 * @param {string} args.generatedAt
 * @param {boolean} [args.partial]  --only kısmi çekim mi
 */
export function buildSocialPayload({ targets, byHandle, prev, errors, generatedAt, partial = false }) {
  const prevBySlug = new Map((prev?.accounts ?? []).map((a) => [a.slug, a]))
  const prevAnalysis = prevAnalysisIndex(prev)
  const fresh = uniqueByHandle(targets).map((a) => {
    const data = byHandle.get(a.instagram)
    const old = prevBySlug.get(a.slug)
    if (!data) return carriedAccount(a, old, prev)
    return {
      slug: a.slug,
      instagram: a.instagram,
      profileUrl: a.url,
      verified: data.isVerified ?? old?.verified ?? a.verified,
      followers: data.followers ?? old?.followers ?? null,
      fetchedAt: generatedAt,
      posts: data.posts.map((p) => withCarriedAnalysis(p, prevAnalysis)),
    }
  })
  const freshSlugs = new Set(fresh.map((a) => a.slug))
  const freshHandles = new Set(fresh.map((a) => a.instagram))
  const kept = partial
    ? (prev?.accounts ?? []).filter((a) => !freshSlugs.has(a.slug) && !freshHandles.has(a.instagram))
    : []
  const accounts = [...fresh, ...kept].map((a) => ({ ...a, posts: (a.posts ?? []).map(toPublicPost) }))
  const allOut = accounts.flatMap((a) => a.posts)
  return {
    generatedAt,
    analyzed: allOut.some(hasAnalysis),
    accountCount: accounts.length,
    postCount: allOut.length,
    campaignPostCount: allOut.filter((p) => p.analysis?.isCampaign).length,
    freshAccountCount: byHandle.size,
    accounts,
    errors,
  }
}

/**
 * Bu koşuda TAZE çekilen hesapların gönderilerinde (önceki analiz taşındıktan
 * sonra) analizi boş kalan sayısı. Saf.
 * @param {Array} accounts  payload.accounts
 * @param {Set<string>} freshHandles  bu koşuda çekilebilen handle'lar
 */
export function analysisGap(accounts, freshHandles) {
  const posts = accounts
    .filter((a) => !a.stale && freshHandles.has(a.instagram))
    .flatMap((a) => a.posts ?? [])
  return { fresh: posts.length, unanalyzed: posts.filter((p) => !hasAnalysis(p)).length }
}

/** fetch-social --strict çıkış kodları: çekim/oturum kapısı vs. LLM analiz kapısı
 *  (refresh-social doğru ipucunu verir: IG oturumu ≠ LLM anahtarı). */
export const EXIT_GATE = 1
export const EXIT_ANALYSIS_GATE = 3

/** Çekim kapısı: hedef hesap, gönderi ve taze hesap oranı. */
function fetchGateReason({ targetHandles, freshHandles, postCount }) {
  if (!targetHandles) return 'hedef hesap yok (--only yazım hatası?)'
  if (postCount === 0) return 'hiç gönderi yok'
  if (freshHandles / targetHandles < MIN_FRESH_RATIO) {
    return `yalnız ${freshHandles}/${targetHandles} hesap taze çekilebildi`
  }
  return null
}

/** Analiz kapısı: önceki yayın AI-analizliyse taze gönderilerin çoğu analizsiz kalmamalı. */
function analysisGateReason(analysis) {
  if (!analysis?.expected || !(analysis.fresh > 0)) return null
  if (analysis.unanalyzed / analysis.fresh <= MAX_UNANALYZED_RATIO) return null
  return (
    `taze gönderilerin ${analysis.unanalyzed}/${analysis.fresh}'i analizsiz (LLM başarısız/kapalı?) — ` +
    'AI-analizli yayın düşürülmez (bilinçli istek: --allow-downgrade)'
  )
}

/**
 * Sağlık kapısı kararı: hedef hesap olmalı, en az bir gönderi olmalı, hedeflenen
 * hesapların en az yarısı TAZE çekilmeli; önceki yayın AI-analizliyse taze
 * gönderilerin çoğu analizsiz kalmamalı (ölü/kredisi bitmiş LLM anahtarı
 * kampanya/tema verisini sessizce silip production'a gitmesin). Saf.
 * @param {{targetHandles:number, freshHandles:number, postCount:number,
 *   analysis?: {expected:boolean, fresh:number, unanalyzed:number}|null}} args
 * @returns {{reason:string, exitCode:number}|null} red; sağlıklıysa null
 */
export function socialGateVerdict(args) {
  const fetchReason = fetchGateReason(args)
  if (fetchReason) return { reason: fetchReason, exitCode: EXIT_GATE }
  const analysisReason = analysisGateReason(args.analysis)
  return analysisReason ? { reason: analysisReason, exitCode: EXIT_ANALYSIS_GATE } : null
}

/** {@link socialGateVerdict}'in yalnız red nedeni (string|null). */
export function socialGate(args) {
  return socialGateVerdict(args)?.reason ?? null
}

/**
 * fetch-social main'indeki kapı girdileri — bağlama saf ve test edilebilir.
 * Analiz yalnız önceki yayın analizliyse BEKLENİR; `--allow-downgrade` (bilinçli)
 * ve `--dry` (tasarım gereği analiz yapmaz) beklentiyi kaldırır.
 * @param {{payload:object, freshHandles:Set<string>, targetHandles:number,
 *   prev:object|null, allowDowngrade?:boolean, dry?:boolean}} args
 */
export function socialGateInputs({ payload, freshHandles, targetHandles, prev, allowDowngrade = false, dry = false }) {
  return {
    targetHandles,
    freshHandles: freshHandles.size,
    postCount: payload.postCount,
    analysis: {
      expected: !allowDowngrade && !dry && payloadHasAnalysis(prev),
      ...analysisGap(payload.accounts, freshHandles),
    },
  }
}
