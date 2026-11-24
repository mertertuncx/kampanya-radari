import { test, expect } from '@playwright/test'
import { forceGLTier, trackGLFrames, glFrames, glFramesDuring } from './gl-tier.js'

// README "Teknoloji" sözleşmesi canlı build'de: ayrı animasyon kütüphanesi yok
// (gsap/Motion 2026-11'de kaldırıldı), three.js ve Lenis giriş HTML'inde değil
// (lazy chunk), Lenis dokunmatikte ve reduced-motion'da hiç inmez, RM'de hero
// aurora kurulmaz ve 3D evren boşta kare çizmez. 3B sahneler sürekli döngüyü
// yalnız donanım GPU'da çalıştırır; yazılım rasterleştiricide (bu ortamın
// SwiftShader'ı dahil) ilk kareyi çizip park eder — döngü yolu gl-tier.js
// init-script opt-in'iyle test edilir. Belge-kod kayması
// tests/readme-stack.test.js'te, davranış burada korunur.

const ANIM_LIB = /gsap|ScrollTrigger|framer-motion|motion-dom/
const CHUNK = (name) => new RegExp(`/assets/${name}-[\\w-]+\\.js$`)
/** Boşta ölçüm penceresi: bu sürede kaç rAF / 3B kare istendi. */
const IDLE_WINDOW_MS = 1000
/** Geç inen TEK karenin (yavaş CPU'da derleme sonrası) sessiz pencereye dek bekleme
 *  tavanı. Gerçek boşta döngü hiç sessizleşmez → bu sürede zaman aşımına düşer. */
const SETTLE_TIMEOUT_MS = 20_000
/** Döngü yolunda (opt-in) her tuvalin art arda kazanması gereken kare sayısı. */
const LOOP_FRAMES = 4
/** Yükte (SwiftShader, 6 işçi) döngü ~0.7 kare/s'e iniyor → LOOP_FRAMES'in tavanı. */
const LOOP_TIMEOUT_MS = 30_000

/** Sayfanın kendi origin'inden istenen .js yolları (kayıt goto'dan önce başlar). */
function recordScripts(page, baseURL) {
  const origin = new URL(baseURL).origin
  const paths = []
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.origin === origin && url.pathname.endsWith('.js')) paths.push(url.pathname)
  })
  return paths
}

/** Sayfanın kendi origin'inden İNEN .js gövdeleri (yol → metin sözü). Yeniden
 *  istek atılmaz: yükte önizleme sunucusu ek istekleri ECONNRESET'le kesebiliyor.
 *  `stop()` kaydı keser: taramadan SONRA inen bir chunk'ın okunmamış gövde sözü
 *  test bitince "response.text: Test ended" ile reddedilip testi düşürüyordu. */
function recordScriptBodies(page, baseURL) {
  const origin = new URL(baseURL).origin
  const bodies = new Map()
  const onResponse = (res) => {
    const url = new URL(res.url())
    if (url.origin !== origin || !url.pathname.endsWith('.js') || bodies.has(url.pathname)) return
    const body = res.text()
    // Yalnız yan dal: kaydedilen her söz taramada await edilir, hata orada yüzer.
    body.catch(() => {})
    bodies.set(url.pathname, body)
  }
  page.on('response', onResponse)
  return {
    stop: () => {
      page.off('response', onResponse)
      return [...bodies]
    },
  }
}

/** @returns {Promise<import('@playwright/test').Response|null>} giriş HTML yanıtı */
async function openSettled(page) {
  const response = await page.goto('/')
  await expect(page.locator('article.card').first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  return response
}

test.describe('Hareket yığını — README sözleşmesi', () => {
  // Yükte (SwiftShader, 6 işçi + paralel koşular) yükleme + networkidle + chunk
  // taraması tek başına 30 s'yi aşabiliyor (bekleme tavanı; sabit uyku değil).
  test.describe.configure({ timeout: 60_000 })

  test('giriş HTML yalnız uygulama + vendor yükler; three/Lenis lazy, hiçbir chunk animasyon kütüphanesi taşımaz', async ({
    page,
    baseURL,
  }) => {
    const recorder = recordScriptBodies(page, baseURL)
    const response = await openSettled(page)
    const scripts = recorder.stop() // yerleşik sayfanın inen chunk'ları (geç inen hiçbiri yarım kalmaz)

    const html = await response.text()
    const entry = [...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => m[1])
    expect(entry.some((p) => CHUNK('index').test(p))).toBe(true)
    expect(entry.filter((p) => CHUNK('three').test(p) || CHUNK('lenis').test(p))).toEqual([])

    expect(scripts.length).toBeGreaterThan(0)
    for (const [path, body] of scripts) {
      expect(ANIM_LIB.test(await body), `${path} animasyon kütüphanesi içeriyor`).toBe(false)
    }
  })

  test('Lenis yalnız ince işaretçide iner (dokunmatikte hiç istenmez)', async ({
    page,
    baseURL,
    isMobile,
  }) => {
    const scripts = recordScripts(page, baseURL)
    await openSettled(page)

    if (isMobile) {
      expect(scripts.filter((p) => CHUNK('lenis').test(p))).toEqual([])
      await expect(page.locator('html')).not.toHaveClass(/\blenis\b/)
      return
    }
    // Lenis dinamik chunk: yükte iniş varsayılan 5 s'yi aşabiliyor (scroll-to-results ile aynı tavan).
    await expect(page.locator('html')).toHaveClass(/\blenis\b/, { timeout: SETTLE_TIMEOUT_MS })
    expect(scripts.some((p) => CHUNK('lenis').test(p))).toBe(true)
  })

  test.describe('reduced-motion', () => {
    // Not: `test.use({ reducedMotion })` Playwright'ta fixture DEĞİL (sessizce yok
    // sayılır) → emulateMedia goto'dan önce, ilk render RM görsün.
    test('Lenis inmez, hero aurora kurulmaz, 3D evren boşta kare çizmez', async ({ page, baseURL }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(() => {
        const native = window.requestAnimationFrame.bind(window)
        window.__rafCalls = 0
        window.requestAnimationFrame = (cb) => {
          window.__rafCalls += 1
          return native(cb)
        }
      })
      const scripts = recordScripts(page, baseURL)
      await openSettled(page)

      expect(scripts.filter((p) => CHUNK('lenis').test(p))).toEqual([])
      await expect(page.locator('html')).not.toHaveClass(/\blenis\b/)
      await expect(page.locator('.aurora-mount canvas')).toHaveCount(0)
      await expect(page.locator('.masthead')).not.toHaveAttribute('data-exit')

      // Gerçek koşul: ekrandaki 3B sahne TEK karesini çizdi (yavaş CPU'da derleme
      // sonrası networkidle'dan geç inebiliyor). Sonra iki ardışık boşta pencere:
      // ilk sessiz pencereye dek bekle (geç tek kare buraya düşer), İKİNCİSİ 0 olmalı.
      await expect
        .poll(() => page.evaluate(sceneDrawnOrAway), {
          timeout: SETTLE_TIMEOUT_MS,
          message: 'RM: ekrandaki 3B evren tek karesini çizmedi (data-ready yok)',
        })
        .toBe(true)
      await expect
        .poll(() => rafCallsDuring(page, IDLE_WINDOW_MS), {
          timeout: SETTLE_TIMEOUT_MS,
          intervals: [0],
          message: `RM: ${IDLE_WINDOW_MS} ms'lik hiçbir pencere rAF'sız değil — boşta döngü var`,
        })
        .toBe(0)
      expect(await rafCallsDuring(page, IDLE_WINDOW_MS), 'RM: sessizlikten sonra yeniden rAF').toBe(0)
    })
  })

  test.describe('3B performans kademesi (WebGL)', () => {
    // Hareket açık; kademe init-script ile ZORLANIR (gl-tier.js) → makinenin
    // gerçek GPU'sundan bağımsız, deterministik.
    test.use({ contextOptions: { reducedMotion: 'no-preference' } })
    // Birkaç ardışık, her biri sınırlı bekleme (sahne girişi, intro, park, boyut).
    test.describe.configure({ timeout: 90_000 })

    test('yazılım rasterleştirici: aurora + evren ilk kareyi çizip park eder, boyut değişiminde yeniden çizer', async ({
      page,
      isMobile,
    }) => {
      await forceGLTier(page, 'software')
      await trackGLFrames(page)
      await openSettled(page)
      if (!isMobile) await auroraInView(page) // hero aurora yalnız >480 px ekranda kurulur
      const cosmos = await cosmosInView(page)
      await expectParked(page, 'yazılım yolu')
      const drawn = await glFrames(page)
      expect(drawn.cosmos, 'evren en az ilk karesini çizdi').toBeGreaterThan(0)
      if (!isMobile) expect(drawn.aurora, 'aurora ilk karesini çizdi').toBeGreaterThan(0)

      // Talep üzerine yeniden çizim: kap boyutu değişir → tek (ya da birkaç) kare, sonra park.
      const vp = page.viewportSize()
      await page.setViewportSize({ width: vp.width - 40, height: vp.height })
      await expect
        .poll(async () => (await glFrames(page)).cosmos, {
          timeout: SETTLE_TIMEOUT_MS,
          message: 'yazılım yolu: boyut değişince evren yeniden çizmedi',
        })
        .toBeGreaterThan(drawn.cosmos)
      await expect(cosmos).toHaveAttribute('data-ready', '1')
      await expectParked(page, 'yazılım yolu (boyut sonrası)')
    })

    test('donanım GPU (opt-in): aurora ve evren sürekli kare çizer', async ({ page, isMobile }) => {
      await forceGLTier(page, 'hardware')
      await trackGLFrames(page)
      await openSettled(page)

      if (!isMobile) {
        await auroraInView(page)
        await expectLooping(page, 'aurora')
      }
      await cosmosInView(page)
      await expectLooping(page, 'cosmos')
    })
  })
})

/** RM: ekranda 3B tuval varsa tek karesini çizdi mi (yoksa/ekran dışıysa beklenecek kare yok). */
function sceneDrawnOrAway() {
  if (document.querySelector('.cosmos--poster[data-state="static"]')) return true // WebGL yok
  const wrap = document.querySelector('.cosmos:not(.cosmos--poster)')
  if (!wrap?.querySelector('canvas')) return false // 3B chunk / sahne henüz kurulmadı
  const r = wrap.getBoundingClientRect()
  const onScreen = r.top < innerHeight && r.bottom > 0
  return !onScreen || wrap.dataset.ready === '1'
}

/** `ms` boyunca (sayfa saatiyle) istenen rAF sayısı. */
const rafCallsDuring = (page, ms) =>
  page.evaluate(async (w) => {
    const start = window.__rafCalls
    await new Promise((r) => setTimeout(r, w))
    return window.__rafCalls - start
  }, ms)

/** Hero aurora alanını görünür alana al (evrenin altında), ilk gerçek karesini bekle. */
async function auroraInView(page) {
  const area = page.locator('.masthead__aurora')
  await expect(async () => {
    await area.scrollIntoViewIfNeeded({ timeout: 2000 })
    await expect(page.locator('.aurora-mount canvas.is-in')).toBeAttached({ timeout: 2000 })
  }).toPass({ timeout: SETTLE_TIMEOUT_MS })
}

/** Evren sahnesini görünür alana al, ilk gerçek karesini bekle. */
async function cosmosInView(page) {
  const cosmos = page.locator('.cosmos:not(.cosmos--poster)')
  await expect(async () => {
    await cosmos.scrollIntoViewIfNeeded({ timeout: 2000 })
    await expect(cosmos).toHaveAttribute('data-ready', '1', { timeout: 2000 })
  }).toPass({ timeout: SETTLE_TIMEOUT_MS })
  return cosmos
}

/** Statik yol: 3B kareleri susana dek bekle (intro sınırlı), sonraki pencere 0 olmalı. */
async function expectParked(page, label) {
  const quiet = async () => {
    const { aurora, cosmos } = await glFramesDuring(page, IDLE_WINDOW_MS)
    return { aurora, cosmos } // zaman aşımında son pencerenin tuval başına karesi görünür
  }
  await expect
    .poll(quiet, {
      timeout: SETTLE_TIMEOUT_MS,
      intervals: [0],
      message: `${label}: 3B kareleri hiç susmadı — sürekli döngü var`,
    })
    .toEqual({ aurora: 0, cosmos: 0 })
  expect(await glFramesDuring(page, IDLE_WINDOW_MS), `${label}: park sonrası kare`).toMatchObject({
    aurora: 0,
    cosmos: 0,
  })
}

/** Döngü yolu: tuval, sabit bir pencerede değil, art arda LOOP_FRAMES kare daha çizer. */
async function expectLooping(page, key) {
  const start = (await glFrames(page))[key]
  await expect
    .poll(async () => (await glFrames(page))[key] - start, {
      timeout: LOOP_TIMEOUT_MS,
      message: `donanım yolu: ${key} sürekli kare çizmiyor (park etmiş)`,
    })
    .toBeGreaterThanOrEqual(LOOP_FRAMES)
}
