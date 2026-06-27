/**
 * Sosyal Nabız — Instagram gönderi çekme (Stage 1).
 *
 * Yöntem: KENDİ scraping'imiz (Apify gibi paralı servis YOK). İki yol:
 *  • VARSAYILAN — Playwright'ın kendi headless Chromium'u, ANONİM. Altyapı-
 *    bağımsız ve sağlam; IG `web_profile_info` ucu çoğu hesapta login'siz çalışır.
 *  • OPSİYONEL (--cdp <url>) — kullanıcının debug Chrome'undaki CANLI login'li
 *    oturuma bağlan (oran-sınırına karşı en sağlam). Chrome 136+ varsayılan
 *    profilde remote-debugging'i engeller → `scripts/social-chrome.mjs` ayrı
 *    kalıcı profille debug Chrome'u açar; oraya bir kez IG login yapılır.
 *
 * Çıkarım: DOM kazımak yerine IG'nin kendi `web_profile_info` uç noktası sayfa
 * bağlamından (oturum çerezleriyle) çağrılır → ilk ~12 gönderi JSON olarak gelir;
 * bu, DOM seçicilerinden çok daha dayanıklı.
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

/** Tek bir web_profile_info düğümünü kanonik gönderi şekline indirger. */
function nodeToPost(node) {
  const caption = node?.edge_media_to_caption?.edges?.[0]?.node?.text ?? ''
  const likeCount =
    node?.edge_liked_by?.count ?? node?.edge_media_preview_like?.count ?? null
  const type =
    node?.__typename === 'GraphSidecar'
      ? 'carousel'
      : node?.is_video || node?.__typename === 'GraphVideo'
        ? 'video'
        : 'image'
  return {
    shortcode: node?.shortcode ?? null,
    permalink: node?.shortcode
      ? `https://www.instagram.com/p/${node.shortcode}/`
      : null,
    caption,
    mediaUrl: node?.display_url ?? null,
    thumbnailUrl: node?.thumbnail_src ?? node?.display_url ?? null,
    timestamp: node?.taken_at_timestamp
      ? new Date(node.taken_at_timestamp * 1000).toISOString()
      : null,
    type,
    isVideo: Boolean(node?.is_video),
    likeCount,
    commentCount: node?.edge_media_to_comment?.count ?? null,
  }
}

/** Sayfa bağlamından (oturum çerezleriyle) web_profile_info çağırır. */
async function fetchProfile(page, handle) {
  const res = await page.evaluate(
    async ({ handle, appId }) => {
      const url = `/api/v1/users/web_profile_info/?username=${encodeURIComponent(handle)}`
      const r = await fetch(url, {
        headers: { 'x-ig-app-id': appId, 'x-requested-with': 'XMLHttpRequest' },
        credentials: 'include',
      })
      if (!r.ok) return { ok: false, status: r.status }
      const json = await r.json()
      return { ok: true, json }
    },
    { handle, appId: IG_APP_ID },
  )
  if (!res.ok) throw new Error(`web_profile_info HTTP ${res.status}`)
  const user = res.json?.data?.user
  if (!user) throw new Error('boş profil yanıtı (oturum/oran sınırı?)')
  const edges = user?.edge_owner_to_timeline_media?.edges ?? []
  return {
    followers: user?.edge_followed_by?.count ?? null,
    isVerified: Boolean(user?.is_verified),
    posts: edges.slice(0, LIMIT).map((e) => nodeToPost(e.node)),
  }
}

/** instagram.com'a gidip oturum gerçekten açık mı kontrol eder. */
async function assertLoggedIn(page) {
  await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded' })
  await sleep(1500)
  const url = page.url()
  if (/\/accounts\/login/.test(url)) {
    throw new Error(
      'Instagram oturumu KAPALI. Debug Chrome penceresinde giriş yapıp tekrar çalıştır.',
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
