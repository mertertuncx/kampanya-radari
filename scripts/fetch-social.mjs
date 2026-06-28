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
 */
import { writeFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { SOCIAL_ACCOUNTS } from '../src/data/social-accounts.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import { loadEnv, llmEnabled, analyzeSocialPost } from './llm.mjs'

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
const LIMIT = Number(flagVal('--limit', DEFAULT_LIMIT))
const CDP_URL = flagVal('--cdp', '') // boş = Playwright kendi headless Chromium'u (anonim)
const ONLY = flagVal('--only', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const jitter = (min, max) => min + Math.floor(Math.random() * (max - min))

/** Eşzamanlılık-sınırlı async map (LLM analizini havuzla koşturur). */
async function mapPool(items, concurrency, fn) {
  let i = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++
      await fn(items[idx], idx)
    }
  })
  await Promise.all(workers)
}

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

  // Takipçi + doğrulama: web_profile_info hâlâ meta'yı veriyor (gönderileri değil).
  let followers = null
  let isVerified = false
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
  } catch {
    // meta opsiyonel — asıl veri gönderilerdir
  }

  return {
    followers,
    isVerified,
    posts: edges.slice(0, LIMIT).map((e) => nodeToPost(e.node)),
  }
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

async function main() {
  const { chromium } = await import('@playwright/test')
  let browser
  let viaCdp = false
  if (CDP_URL) {
    // OPSİYONEL login yolu: kullanıcının debug Chrome'undaki canlı oturuma bağlan.
    try {
      browser = await chromium.connectOverCDP(CDP_URL)
      viaCdp = true
    } catch {
      console.error(
        `[social] CDP'ye bağlanılamadı (${CDP_URL}). Debug Chrome açık mı? (node scripts/social-chrome.mjs)`,
      )
      process.exit(1)
    }
  } else {
    // VARSAYILAN: Playwright kendi headless Chromium'u — altyapı-bağımsız, anonim.
    browser = await chromium.launch()
  }

  const context = viaCdp
    ? browser.contexts()[0] ?? (await browser.newContext({ locale: 'tr-TR', userAgent: UA }))
    : await browser.newContext({ locale: 'tr-TR', userAgent: UA })
  const page = await context.newPage()

  try {
    await assertLoggedIn(page)

    // qnb-emeklilik & qnb-sigorta aynı handle → handle bazında bir kez çek.
    const targets = SOCIAL_ACCOUNTS.filter(
      (a) => a.instagram && (ONLY.length === 0 || ONLY.includes(a.slug)),
    )
    const uniqueHandles = [...new Set(targets.map((a) => a.instagram))]
    const byHandle = new Map()
    const errors = []

    for (const handle of uniqueHandles) {
      console.error(`[social] çekiliyor: @${handle}`)
      // Anonim web_profile_info oran-sınırına (401/429) takılabilir → 3 deneme,
      // başarısızlıkta daha uzun (insansı) backoff. Login'li oturumda nadirdir.
      let done = false
      for (let attempt = 1; attempt <= 3 && !done; attempt++) {
        try {
          byHandle.set(handle, await fetchProfile(page, handle))
          done = true
        } catch (e) {
          if (attempt === 3) {
            console.error(`[social] HATA @${handle}: ${e.message} (3 deneme tükendi)`)
            errors.push({ handle, error: e.message })
          } else {
            console.error(`[social] @${handle} ${e.message} → yeniden denenecek (${attempt}/3)`)
            await sleep(jitter(9000, 16000))
          }
        }
      }
      await sleep(jitter(4000, 10000)) // insansı pacing
    }

    // Stage 2: caption + görsel analizi (görsel URL'leri TAZE iken — fbcdn
    // bağlantıları süreli). byHandle gönderileri slug'lar arası paylaşıldığından
    // (qnb) handle düzeyinde TEK kez analiz edilir; eşzamanlılık havuzla sınırlı.
    const willAnalyze = !DRY && !NO_LLM && llmEnabled()
    if (willAnalyze) {
      const nameByHandle = new Map(
        targets.map((a) => [a.instagram, NAME_BY_SLUG.get(a.slug) || a.slug]),
      )
      const allPosts = []
      for (const [handle, data] of byHandle) {
        for (const post of data.posts) allPosts.push({ handle, post })
      }
      console.error(`[social] ${allPosts.length} gönderi analiz ediliyor (LLM)...`)
      await mapPool(allPosts, ANALYZE_CONCURRENCY, async ({ handle, post }) => {
        post.analysis = await analyzeSocialPost({
          insurer: nameByHandle.get(handle),
          caption: post.caption,
          imageUrl: post.thumbnailUrl || post.mediaUrl,
        })
      })
    } else if (!DRY && !NO_LLM) {
      console.error('[social] LLM kapalı (anahtar yok) — analiz atlandı.')
    }

    // Ortak handle TEKİLLEŞTİR: qnb-emeklilik, qnb-sigorta ile AYNI @qnb_sigorta
    // hesabını paylaşır → aynı gönderiler iki slug altında çift çıkmasın. İlk
    // slug (qnb-sigorta) hesabı taşır; sonraki paylaşan slug elenir.
    const seenHandle = new Set()
    const accounts = targets
      .filter((a) => {
        if (seenHandle.has(a.instagram)) return false
        seenHandle.add(a.instagram)
        return true
      })
      .map((a) => {
        const data = byHandle.get(a.instagram)
        return {
          slug: a.slug,
          instagram: a.instagram,
          profileUrl: a.url,
          verified: data?.isVerified ?? a.verified,
          followers: data?.followers ?? null,
          posts: data?.posts ?? [],
        }
      })

    const allOut = accounts.flatMap((a) => a.posts)
    const payload = {
      generatedAt: new Date().toISOString(),
      analyzed: willAnalyze,
      accountCount: accounts.length,
      postCount: allOut.length,
      campaignPostCount: allOut.filter((p) => p.analysis?.isCampaign).length,
      accounts,
      errors,
    }

    console.error(
      `[social] ${payload.accountCount} hesap, ${payload.postCount} gönderi` +
        `${willAnalyze ? `, ${payload.campaignPostCount} kampanya gönderisi` : ''}` +
        `, ${errors.length} hata`,
    )
    if (DRY) {
      console.error('[social] --dry: dosya yazılmadı.')
      console.error(
        accounts
          .map((a) => `  ${a.slug} (@${a.instagram}): ${a.posts.length} gönderi`)
          .join('\n'),
      )
    } else {
      // SAĞLIK KAPISI — şüpheli/eksik çekim eski veriyi EZMESİN (auto-deploy kalkanı).
      // Kampanya boru hattıyla aynı mantık: 0 gönderi veya öncekine göre >%50 düşüş
      // → yazma; --strict ise exit 1 (sarmalayıcı deploy'u iptal eder).
      let prevCount = 0
      try {
        prevCount = JSON.parse(readFileSync(OUT_FILE, 'utf8')).postCount ?? 0
      } catch {
        prevCount = 0
      }
      const healthy =
        payload.postCount > 0 &&
        payload.accountCount > 0 &&
        (prevCount === 0 || payload.postCount >= prevCount * 0.5)
      if (!healthy) {
        console.error(
          `[social] SAĞLIK KAPISI: şüpheli çekim (şimdi ${payload.postCount} gönderi, önce ${prevCount}) — eski veri KORUNDU, yazılmadı.`,
        )
        if (STRICT) process.exit(1)
        return
      }
      writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2) + '\n')
      console.error(`[social] yazıldı → ${OUT_FILE}`)
    }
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
