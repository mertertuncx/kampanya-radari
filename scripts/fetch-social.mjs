/**
 * Sosyal Nabız — Instagram gönderi çekme (Stage 1).
 *
 * Yöntem: KENDİ scraping'imiz (Apify gibi paralı servis YOK). GİRİŞ ŞART:
 *  IG 2026-06'da `web_profile_info`'dan gönderi listesini KALDIRDI → gönderiler
 *  artık profil sayfasının `graphql/query` isteğinden gelir ve YALNIZ login'li
 *  oturumda dolu döner. Bu yüzden `--cdp <url>` ile kullanıcının debug Chrome'undaki
 *  CANLI login'li oturuma bağlanılır. Chrome 136+ varsayılan profilde remote-
 *  debugging'i engeller → `scripts/social-chrome.mjs` ayrı kalıcı profille debug
 *  Chrome'u açar; oraya bir kez IG login yapılır. (--cdp'siz anonim mod artık
 *  gönderi döndürmez; oturum kontrolünde durur.)
 *
 * Çıkarım: profil sayfasına gidilir, IG frontend'inin gönderileri yüklediği
 *  `graphql/query` YANITI yakalanır (doc_id/header'ları IG kendi yönetir → sabit
 *  query_hash'ten ve DOM kazımaktan çok daha dayanıklı). Takipçi/doğrulama hâlâ
 *  `web_profile_info`'dan gelir (meta'yı hâlâ veriyor, gönderileri değil).
 *
 * Kullanım:
 *   node scripts/fetch-social.mjs            # tüm hesaplar → src/data/social.generated.json
 *   node scripts/fetch-social.mjs --dry      # yaz(MA), sadece say/raporla
 *   node scripts/fetch-social.mjs --only agesa,allianz
 *   node scripts/fetch-social.mjs --limit 6  # hesap başına gönderi sayısı (vars. 8)
 *   node scripts/fetch-social.mjs --cdp http://localhost:9222
 *   node scripts/fetch-social.mjs --cdp ... --strict  # sağlık kapısı: şüpheli çekimde exit 1, eski veri korunur
 *   node scripts/fetch-social.mjs --cdp ... --allow-downgrade  # analizli yayını analizsizle ezmeye BİLİNÇLİ izin
 */
import { writeFileSync, renameSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { SOCIAL_ACCOUNTS } from '../src/data/social-accounts.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import { loadEnv, llmEnabled, llmStats, analyzeSocialPost } from './llm.mjs'
import { sleep, mapPool, readJsonOr } from './core.mjs'
import { buildSocialPayload, socialGateVerdict, socialGateInputs, selectTargets } from './social-merge.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const OUT_FILE = join(ROOT, 'src', 'data', 'social.generated.json')
const IG_APP_ID = '936619743392459' // IG web istemci app id (genel)
const DEFAULT_LIMIT = 8
const ANALYZE_CONCURRENCY = 5
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

// .env'i (OPENROUTER_API_KEY, OPENROUTER_MODEL) erken yükle — kampanya boru
// hattıyla aynı desen (fetch-campaigns.mjs).
loadEnv(ROOT)

const NAME_BY_SLUG = new Map(TRACKED_INSURERS.map((i) => [i.slug, i.name]))

const args = process.argv.slice(2)
const hasFlag = (f) => args.includes(f)
const flagVal = (f, def) => {
  const i = args.indexOf(f)
  return i >= 0 && args[i + 1] ? args[i + 1] : def
}
const DRY = hasFlag('--dry')
const STRICT = hasFlag('--strict') // sağlık kapısı başarısızsa exit 1 (otomasyon/auto-deploy için)
const NO_LLM = hasFlag('--no-llm')
const ALLOW_DOWNGRADE = hasFlag('--allow-downgrade')
const LIMIT = Number.parseInt(flagVal('--limit', DEFAULT_LIMIT), 10)
if (!Number.isInteger(LIMIT) || LIMIT < 1) {
  console.error('[social] --limit pozitif tam sayı olmalı')
  process.exit(1)
}
const CDP_URL = flagVal('--cdp', '') // boş = Playwright kendi headless Chromium'u (anonim)
const ONLY = flagVal('--only', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
// Ortak handle (qnb) kanonik slug'a çözülür; yazım hatası "0 taze" ile dosyayı
// yeniden yazmasın diye bilinmeyen slug'da tarayıcı açılmadan durulur.
const { targets: TARGETS, invalid: INVALID_ONLY } = selectTargets(SOCIAL_ACCOUNTS, ONLY)
if (INVALID_ONLY.length) {
  console.error(`[social] --only: bilinmeyen ya da Instagram hesabı olmayan slug: ${INVALID_ONLY.join(', ')}`)
  process.exit(1)
}

const jitter = (min, max) => min + Math.floor(Math.random() * (max - min))

/**
 * Önceki yayın (taşıma/birleştirme/analiz-kapısı tabanı). Yoksa null; bozuksa
 * (merge-conflict işareti, yarım yazım) FIRLATIR — eskiden sessizce null'dı:
 * analiz kapısı ve stale taşıma kapanıp bozuk dosya eksik veriyle eziliyordu.
 */
const readPrev = () => readJsonOr(OUT_FILE)

/** Tek bir XDT timeline düğümünü (graphql/query) kanonik gönderi şekline indirger.
 *  Yeni mobil-API/XDT şekli: code (shortcode), caption.text, taken_at (saniye),
 *  media_type (1=foto,2=video,8=albüm), image_versions2.candidates[].url, like_count. */
function nodeToPost(node) {
  const caption = node?.caption?.text ?? ''
  const mt = node?.media_type
  const type =
    mt === 8 || Array.isArray(node?.carousel_media)
      ? 'carousel'
      : mt === 2
        ? 'video'
        : 'image'
  const media =
    node?.image_versions2?.candidates?.[0]?.url ??
    node?.carousel_media?.[0]?.image_versions2?.candidates?.[0]?.url ??
    null
  return {
    shortcode: node?.code ?? null,
    permalink: node?.code ? `https://www.instagram.com/p/${node.code}/` : null,
    caption,
    mediaUrl: media,
    thumbnailUrl: media,
    timestamp: node?.taken_at ? new Date(node.taken_at * 1000).toISOString() : null,
    type,
    isVideo: mt === 2,
    likeCount: typeof node?.like_count === 'number' ? node.like_count : null,
    commentCount: typeof node?.comment_count === 'number' ? node.comment_count : null,
  }
}

/**
 * Profil sayfasına gider ve IG frontend'inin gönderileri yüklediği graphql/query
 * YANITINI yakalar (doc_id/header'ları IG kendi yönetir → dayanıklı). Takipçi/
 * doğrulama hâlâ web_profile_info'dan (gönderi vermiyor ama meta'yı veriyor).
 */
async function fetchProfile(page, handle) {
  const edges = await captureTimeline(page, handle)
  const { followers, isVerified } = await fetchProfileMeta(page, handle)
  return {
    followers,
    isVerified,
    posts: edges.slice(0, LIMIT).map((e) => nodeToPost(e.node)),
  }
}

/** Profil sayfasının graphql/query timeline yanıtındaki edge'ler; yakalanamazsa throw. */
async function captureTimeline(page, handle) {
  let edges = null
  const onResp = async (r) => {
    if (edges || !/graphql\/query/.test(r.url())) return
    let body
    try {
      body = await r.json()
    } catch {
      return
    }
    const e = body?.data?.xdt_api__v1__feed__user_timeline_graphql_connection?.edges
    if (Array.isArray(e) && e.length) edges = e
  }
  page.on('response', onResp)
  try {
    await page.goto(`https://www.instagram.com/${encodeURIComponent(handle)}/`, {
      waitUntil: 'domcontentloaded',
    })
    const deadline = Date.now() + 12000
    while (!edges && Date.now() < deadline) await sleep(400)
  } finally {
    page.off('response', onResp)
  }
  if (!edges) {
    throw new Error('timeline yakalanamadı (graphql/query boş — oturum kapalı / oran sınırı?)')
  }
  return edges
}

/** Takipçi + doğrulama: web_profile_info hâlâ meta'yı veriyor (gönderileri değil).
 *  Alınamazsa ikisi de null = BİLİNMİYOR (false varsayılmaz). */
async function fetchProfileMeta(page, handle) {
  let followers = null
  let isVerified = null
  try {
    const meta = await page.evaluate(
      async ({ h, appId }) => {
        const r = await fetch(
          `/api/v1/users/web_profile_info/?username=${encodeURIComponent(h)}`,
          {
            headers: { 'x-ig-app-id': appId, 'x-requested-with': 'XMLHttpRequest' },
            credentials: 'include',
          },
        )
        if (!r.ok) return null
        const j = await r.json()
        const u = j?.data?.user
        return u
          ? { followers: u.edge_followed_by?.count ?? null, isVerified: !!u.is_verified }
          : null
      },
      { h: handle, appId: IG_APP_ID },
    )
    if (meta) {
      followers = meta.followers
      isVerified = meta.isVerified
    }
  } catch (err) {
    // meta opsiyonel — asıl veri gönderilerdir; ama sessiz yutma yok
    console.error(`[social] @${handle} profil meta alınamadı: ${err?.message || err}`)
  }
  return { followers, isVerified }
}

/** Oturum gerçekten açık mı — ds_user_id/sessionid çerez kontrolü (IG logged-out
 *  homepage'i /accounts/login'e YÖNLENDİRMEDİĞİ için URL kontrolü güvenilmez). */
async function assertLoggedIn(page) {
  await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded' })
  await sleep(1200)
  const cookies = await page.context().cookies('https://www.instagram.com')
  const names = new Set(cookies.map((c) => c.name))
  if (!names.has('ds_user_id') || !names.has('sessionid')) {
    throw new Error(
      'Instagram oturumu KAPALI (ds_user_id/sessionid çerezi yok). Debug Chrome ' +
        'penceresinde giriş yapıp tekrar çalıştır (npm run social:chrome).',
    )
  }
}

/** Tarayıcı + sayfa: --cdp verilmişse kullanıcının debug Chrome'u, yoksa kendi headless'ımız. */
async function openBrowser() {
  const { chromium } = await import('@playwright/test')
  if (!CDP_URL) {
    // VARSAYILAN: Playwright kendi headless Chromium'u — altyapı-bağımsız, anonim.
    const browser = await chromium.launch()
    const context = await browser.newContext({ locale: 'tr-TR', userAgent: UA })
    return { browser, viaCdp: false, page: await context.newPage() }
  }
  let browser
  try {
    // OPSİYONEL login yolu: kullanıcının debug Chrome'undaki canlı oturuma bağlan.
    browser = await chromium.connectOverCDP(CDP_URL)
  } catch {
    console.error(`[social] CDP'ye bağlanılamadı (${CDP_URL}). Debug Chrome açık mı? (node scripts/social-chrome.mjs)`)
    process.exit(1)
  }
  const context = browser.contexts()[0] ?? (await browser.newContext({ locale: 'tr-TR', userAgent: UA }))
  return { browser, viaCdp: true, page: await context.newPage() }
}

/** Bir handle'ı 3 denemeyle çeker; başarısızlıkta `{ error }` (sessiz yutma yok). */
async function fetchWithRetry(page, handle) {
  // Oran sınırına (401/429) takılabilir → 3 deneme, başarısızlıkta daha uzun (insansı) backoff.
  for (let attempt = 1; ; attempt++) {
    try {
      return { data: await fetchProfile(page, handle) }
    } catch (e) {
      if (attempt === 3) {
        console.error(`[social] HATA @${handle}: ${e.message} (3 deneme tükendi)`)
        return { error: e.message }
      }
      console.error(`[social] @${handle} ${e.message} → yeniden denenecek (${attempt}/3)`)
      await sleep(jitter(9000, 16000))
    }
  }
}

/** Handle'ları sırayla (insansı pacing) çeker. */
async function fetchAllProfiles(page, handles) {
  const byHandle = new Map()
  const errors = []
  for (const handle of handles) {
    console.error(`[social] çekiliyor: @${handle}`)
    const r = await fetchWithRetry(page, handle)
    if (r.data) byHandle.set(handle, r.data)
    else errors.push({ handle, error: r.error })
    await sleep(jitter(4000, 10000)) // insansı pacing
  }
  return { byHandle, errors }
}

/**
 * Stage 2: caption + görsel analizi (görsel URL'leri TAZE iken — fbcdn bağlantıları
 * süreli). Gönderiler handle düzeyinde TEK kez analiz edilir (qnb ortak handle);
 * eşzamanlılık havuzla sınırlı. Girdi DEĞİŞMEZ — analizli YENİ harita döner.
 * Başarısız çağrı `{}` bırakır; buildSocialPayload önceki analizi taşır.
 */
async function analyzeAll(byHandle, targets) {
  const nameByHandle = new Map(targets.map((a) => [a.instagram, NAME_BY_SLUG.get(a.slug) || a.slug]))
  const jobs = [...byHandle].flatMap(([handle, data]) => data.posts.map((post) => ({ handle, post })))
  console.error(`[social] ${jobs.length} gönderi analiz ediliyor (LLM)...`)
  const analyses = await mapPool(jobs, ANALYZE_CONCURRENCY, ({ handle, post }) =>
    analyzeSocialPost({
      insurer: nameByHandle.get(handle),
      caption: post.caption,
      imageUrl: post.thumbnailUrl || post.mediaUrl,
    }),
  )
  const s = llmStats()
  console.error(
    `[social] LLM: ${s.ok}/${s.calls} çağrı başarılı` +
      (s.dead ? ' — ANAHTAR REDDEDİLDİ (401/402/403); boş kalanlara önceki analiz taşınır' : ''),
  )
  let i = 0
  return new Map(
    [...byHandle].map(([handle, data]) => [
      handle,
      { ...data, posts: data.posts.map((post) => ({ ...post, analysis: analyses[i++] })) },
    ]),
  )
}

/** Sağlık kapısından geçerse atomik yazar; geçmezse eski veri korunur. */
function gateAndWrite(payload, { handleCount, byHandle, prev }) {
  // Önceki yayın AI-analizliyse analizsiz çıktı onu ezmesin (ölü anahtar/kredi bitti).
  const verdict = socialGateVerdict(
    socialGateInputs({
      payload,
      freshHandles: new Set(byHandle.keys()),
      targetHandles: handleCount,
      prev,
      allowDowngrade: ALLOW_DOWNGRADE,
      dry: DRY,
    }),
  )
  if (DRY) {
    console.error(`[social] --dry: dosya yazılmadı (sağlık kapısı: ${verdict?.reason ?? 'geçer'}; analiz kapısı --dry'da uygulanmaz).`)
    console.error(payload.accounts.map((a) => `  ${a.slug} (@${a.instagram}): ${a.posts.length} gönderi`).join('\n'))
    return
  }
  // SAĞLIK KAPISI — şüpheli/eksik çekim eski veriyi EZMESİN (auto-deploy kalkanı).
  if (verdict) {
    console.error(`[social] SAĞLIK KAPISI: ${verdict.reason} — eski veri KORUNDU, yazılmadı.`)
    if (STRICT) process.exitCode = verdict.exitCode // refresh-social doğru ipucunu versin
    return
  }
  writeFileSync(`${OUT_FILE}.tmp`, JSON.stringify(payload, null, 2) + '\n')
  renameSync(`${OUT_FILE}.tmp`, OUT_FILE)
  console.error(`[social] yazıldı → ${OUT_FILE}`)
}

async function main() {
  // Önceki yayın ÇEKİMDEN ÖNCE okunur: bozuksa IG'ye boşa istek atmadan durulur.
  const prev = await readPrev()
  const { browser, viaCdp, page } = await openBrowser()
  try {
    await assertLoggedIn(page)
    // qnb-emeklilik & qnb-sigorta aynı handle → handle bazında bir kez çek.
    const uniqueHandles = [...new Set(TARGETS.map((a) => a.instagram))]
    const fetched = await fetchAllProfiles(page, uniqueHandles)
    const willAnalyze = !DRY && !NO_LLM && llmEnabled()
    if (!willAnalyze && !DRY && !NO_LLM) console.error('[social] LLM kapalı (anahtar yok) — analiz atlandı.')
    const byHandle = willAnalyze ? await analyzeAll(fetched.byHandle, TARGETS) : fetched.byHandle

    const payload = buildSocialPayload({
      targets: TARGETS,
      byHandle,
      prev,
      errors: fetched.errors,
      generatedAt: new Date().toISOString(),
      partial: ONLY.length > 0,
    })
    const stale = payload.accounts.filter((a) => a.stale).length
    console.error(
      `[social] ${payload.accountCount} hesap (${byHandle.size} taze${stale ? `, ${stale} önceki veriden` : ''}), ` +
        `${payload.postCount} gönderi, ${payload.campaignPostCount} kampanya gönderisi, ${fetched.errors.length} hata`,
    )
    gateAndWrite(payload, { handleCount: uniqueHandles.length, byHandle, prev })
  } finally {
    // CDP'de browser.close() bazı sürümlerde gerçek Chrome'u kapatır → yalnız
    // page kapat (kullanıcının debug Chrome'u açık kalır). Kendi launch'ımızda
    // tarayıcıyı tamamen kapat.
    await page.close().catch(() => {})
    if (!viaCdp) await browser.close().catch(() => {})
  }
}

main().catch((e) => {
  console.error('[social] beklenmeyen hata:', e)
  process.exit(1)
})

