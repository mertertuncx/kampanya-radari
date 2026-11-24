import { test, expect } from '@playwright/test'

// Görünümün ÜSTÜNDEKİ ertelenmiş (content-visibility) kampanya ızgarası gerçek
// boyuna açılınca (~750 → ~2.1k px) görünen içerik yerinde kalmalı, klavye odağı
// ekranda kalmalı. Kök nedenler ve düzeltmeleri:
//  1) Resmî bölüm sarmalayıcısının giriş animasyonu transform'u TUTUYORDU (fill:
//     both) / koşarken değiştiriyordu → Chrome bölüm içinde scroll anchoring'i
//     kapatıyordu. Sarmalayıcı artık yalnız opacity (resmi.css reveal notu).
//  2) Lenis yumuşak kaydırırken tarayıcının anchoring ötelemesini sonraki karede
//     geri yazıyordu (smooth-scroll.js followExternalScroll).
//  3) Izgara artık ilk boşta önceden çizilir (CampaignGrid → useIdleFlag); ertelenmiş
//     yol yalnız boşta-kalma gelmeden önce yaşanır → testler onu `holdIdle` ile tutar.
//  + güvenlik ağı: odak taşındıktan sonra yerleşim oturana dek yeniden banda alınır.

const VIEWPORT = { width: 1280, height: 850 }
const JUMP_PX = 569
const WHEEL_PX = 200
/** Ölçüm toleransı: alt-piksel + tekerlek animasyonunun bitiş yuvarlaması. */
const TOLERANCE_PX = 40
/** Izgaranın ertelenmiş tahmini (base.css) + "gerçekten açıldı" payı. */
const DEFERRED_ESTIMATE_PX = 750
const MIN_GROWTH_PX = 300
const SHIFT_TAB_STEPS = 14
/** Tekerlek animasyonu (Lenis lerp 0.1) oturdu: bu kadar ms VE bu kadar kare kıpırtısız.
 *  Eskiden sabit 1200 ms beklenirdi: yükte (SwiftShader, 6 işçi) kareler 0.25–0.9 s sürüyor,
 *  ölçüm iniş bitmeden yapılıyordu (ızgara henüz açılmamış: 748 px; kayma 44.5 px). */
const WHEEL_REST_MS = 400
const REST_FRAMES = 5
/** Odak durağı oturdu: odaklı öğenin konumu bu kadar kare aynı (ve en az FOCUS_REST_MIN_MS). */
const FOCUS_REST_FRAMES = 3
const FOCUS_REST_MIN_MS = 250
/** Bekleme yoklamalarının üst sınırı (yükte seyrek kareler). */
const REST_TIMEOUT_MS = 15_000
/** Resmî giriş animasyonu bu oranda yavaşlatılır (340 ms → 3.4 s): yükte bir kare animasyonun
 *  tamamından uzun sürebiliyor → "hâlâ koşuyor" ön koşulu hiç görülmüyordu (2/20). Senaryo aynı
 *  (sarmalayıcı animasyonu koşarken ızgara açılır), yalnız koşma penceresi uzar. */
const REVEAL_SLOWDOWN = 0.1

const gridHeight = (page) =>
  page.evaluate(() => document.querySelector('.campaign-grid__cells').getBoundingClientRect().height)
const anchorTop = (page) =>
  page.evaluate(() => document.querySelector('.co-breakdown').getBoundingClientRect().top)

/** requestIdleCallback'i tutar: ızgaranın boşta önceden çizimi test açana dek bekler. */
async function holdIdle(page) {
  await page.addInitScript(() => {
    const queue = []
    window.requestIdleCallback = (cb) => queue.push(cb)
    window.cancelIdleCallback = () => {}
    window.__runIdle = () => queue.splice(0).forEach((cb) => cb({ didTimeout: false, timeRemaining: () => 50 }))
  })
}

/** Masaüstünde ölçüm görünümü sabit (1280×850); mobil projede cihazın kendi görünümü.
 *  Harici font isteği reddedilir: bu ortamda TLS hatası load'u / networkidle'ı saniyelerce
 *  bekletiyordu (yükte 30 s'yi aştı) ve geç font takası ölçüm SIRASINDA yerleşimi oynatırdı. */
async function open(page, { isMobile, lenis = !isMobile }) {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort())
  if (!isMobile) await page.setViewportSize(VIEWPORT)
  await page.goto('/')
  await expect(page.locator('article.card').first()).toBeAttached()
  // Lenis dinamik chunk'tır: yükte 5 s'lik varsayılan beklemeyi aşabiliyor.
  if (lenis) await expect(page.locator('html')).toHaveClass(/\blenis\b/, { timeout: 20_000 })
  await page.waitForLoadState('networkidle')
}

/** Kaydırma (Lenis tekerleği dahil) durdu: Lenis kaydırmıyor, scrollY ≥ `ms` VE ≥ `frames` kare sabit. */
async function scrollRests(page) {
  await page.evaluate(
    ([ms, frames, maxMs]) =>
      new Promise((resolve, reject) => {
        const t0 = performance.now()
        let last = window.scrollY
        let movedAt = t0
        let still = 0
        const tick = () => {
          const now = performance.now()
          const busy = document.documentElement.classList.contains('lenis-scrolling')
          const moved = busy || Math.abs(window.scrollY - last) >= 0.5
          if (moved) movedAt = now
          still = moved ? 0 : still + 1
          last = window.scrollY
          if (still >= frames && now - movedAt >= ms) return resolve()
          if (now - t0 > maxMs) return reject(new Error(`kaydırma ${maxMs} ms'de durmadı (y=${window.scrollY})`))
          return requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
    [WHEEL_REST_MS, REST_FRAMES, REST_TIMEOUT_MS],
  )
}

/** Chromium content-visibility:auto yakınlık payı: görünümün 1.5 katı (ölçüldü: ızgaranın altı
 *  görünüm üstünün 1.49·vh yukarısındayken çizilir, 1.51·vh'de ertelenir). */
const CV_PROXIMITY_VIEWPORTS = 1.5

/**
 * Anlık olarak ızgaranın çizim eşiğinin `step`/2 ALTINA iner (ızgaradan geçmeden): ızgara yer
 * tutucu boyunda kalır, `step` kadar yukarı kaydırma onu görünümün ÜSTÜNDE açar. Eskiden dibe
 * inilirdi: dipteki Resmî gövdenin 1000 px tahmini End'den sonra ~1.0k px açılıp kullanıcıyı
 * ızgaraya yaklaştırıyordu (tek adım yetiyordu); tahmin artık gerçeğe yakın → dip ızgaradan
 * ~2.6k px uzakta. Resmî bölüm bu konumda görünümde: giriş animasyonu varışta başlar.
 */
async function jumpBelowGrid(page, step, waitMs = 700) {
  await page.evaluate(
    ([stepPx, viewports]) => {
      const grid = document.querySelector('.campaign-grid__cells')
      const gridBottom = grid.getBoundingClientRect().bottom + window.scrollY
      const top = gridBottom + window.innerHeight * viewports + stepPx / 2
      window.scrollTo({ top, behavior: 'instant' })
    },
    [step, CV_PROXIMITY_VIEWPORTS],
  )
  await page.waitForTimeout(waitMs)
  expect(await gridDeferred(page), 'ön koşul: ızgara henüz ertelenmiş (yer tutucu)').toBe(true)
}

const gridDeferred = (page) =>
  page.evaluate(
    () => !document.querySelector('.campaign-grid__cells').firstElementChild.checkVisibility({ contentVisibilityAuto: true }),
  )

/** İki kare + kısa bekleme: c-v uygunluğu → gerçek boy → anchoring. */
const settle = (page, ms = 400) =>
  page.evaluate(
    (wait) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, wait)))),
    ms,
  )

test.describe('Izgara ilk boşta gerçek boyuyla çizilir', () => {
  test('kaydırmadan: data-prerendered + yer tutucudan büyük gerçek boy', async ({ page, isMobile }) => {
    await open(page, { isMobile })
    const cells = page.locator('.campaign-grid__cells')
    await expect(cells).toHaveAttribute('data-prerendered', 'true')
    expect(await gridHeight(page)).toBeGreaterThan(DEFERRED_ESTIMATE_PX + MIN_GROWTH_PX)
  })
})

test.describe('Scroll anchoring — aşağıdan yukarı, ızgara görünümün üstünde açılırken', () => {
  // Yükte (SwiftShader, 6 işçi) Lenis yüklenmesi + dibe iniş + oturma 30 s'yi aşabiliyordu.
  test.slow()
  test.beforeEach(async ({ page }) => holdIdle(page))

  test('programatik yukarı kaydırma: görünen içerik yerinde kalır (yalnız kaydırma kadar iner)', async ({
    page,
    isMobile,
  }) => {
    await open(page, { isMobile })
    await jumpBelowGrid(page, JUMP_PX)
    const g0 = await gridHeight(page)
    const t0 = await anchorTop(page)
    await page.evaluate((dy) => window.scrollTo({ top: window.scrollY - dy, behavior: 'instant' }), JUMP_PX)
    await settle(page)
    expect(await gridHeight(page)).toBeGreaterThan(g0 + MIN_GROWTH_PX)
    const shift = (await anchorTop(page)) - t0
    expect(Math.abs(shift - JUMP_PX)).toBeLessThanOrEqual(TOLERANCE_PX)
  })

  // 700 ms: oturmuş konum (Lenis'in anchoring'i ezmesi). 0 ms: varır varmaz tekerlek — Resmî
  // giriş animasyonu hâlâ koşarken (sarmalayıcıda koşan transform anchoring'i keserdi).
  for (const dwellMs of [700, 0]) {
    test(`Lenis tekerleği (eşik altında ${dwellMs} ms sonra): bir tık yukarı ~200 px kayar, ~1.4k px sıçramaz`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, 'Lenis yalnız ince işaretçide kurulur')
      await open(page, { isMobile })
      await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2)
      await jumpBelowGrid(page, WHEEL_PX, dwellMs)
      const t0 = await anchorTop(page)
      const g0 = await gridHeight(page)
      const y0 = await page.evaluate(() => Math.round(window.scrollY))
      await page.mouse.wheel(0, -WHEEL_PX)
      // Tekerlek animasyonu (lerp 0.1) oturur — süreyle değil: kaydırma başladı, sonra Lenis
      // durup sayfa kıpırtısız kaldı (yön bakılmaz: anchoring scrollY'yi yukarı da öteleyebilir).
      await expect
        .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: REST_TIMEOUT_MS })
        .not.toBe(y0)
      await scrollRests(page)
      expect(await gridHeight(page)).toBeGreaterThan(g0 + MIN_GROWTH_PX)
      const shift = (await anchorTop(page)) - t0
      expect(Math.abs(shift - WHEEL_PX)).toBeLessThanOrEqual(TOLERANCE_PX)
    })
  }

  test('dipteyken ızgara boşta açılır — Resmî giriş animasyonu sürerken bile görünüm kımıldamaz', async ({
    page,
    isMobile,
  }) => {
    await open(page, { isMobile })
    // Tek evaluate (gidiş-dönüş gecikmesi yok): dibe in, giriş animasyonu başlasın,
    // TAM o sırada boşta-kalma gelsin (dipte yenileme / End sonrası ilk kareler).
    const r = await page.evaluate(async ([slowdown, maxWaitMs]) => {
      const frame = () => new Promise((res) => requestAnimationFrame(res))
      const grid = document.querySelector('.campaign-grid__cells')
      const anchor = document.querySelector('.co-breakdown')
      const inner = document.querySelector('.resmi__inner')
      const isRunning = () => inner.getAnimations().some((a) => a.playState === 'running')
      // Giriş animasyonu başladığı karede yavaşlatılır (olay rAF'tan ÖNCE gelir): yükte bir
      // kare 340 ms'lik animasyonun tamamından uzun sürebiliyordu.
      document.addEventListener(
        'animationstart',
        (e) => {
          if (!e.target.closest?.('.resmi')) return
          for (const a of e.target.getAnimations()) a.playbackRate = slowdown
        },
        true,
      )
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
      const startedAt = performance.now()
      while (!isRunning() && performance.now() - startedAt < maxWaitMs) await frame()
      const running = isRunning()
      const g0 = grid.getBoundingClientRect().height
      const t0 = anchor.getBoundingClientRect().top
      window.__runIdle()
      await frame()
      await frame()
      await new Promise((res) => setTimeout(res, 400))
      return { running, g0, g1: grid.getBoundingClientRect().height, shift: anchor.getBoundingClientRect().top - t0 }
    }, [REVEAL_SLOWDOWN, REST_TIMEOUT_MS])
    expect(r.running, 'senaryo: Resmî giriş animasyonu hâlâ koşuyor').toBe(true)
    expect(r.g1).toBeGreaterThan(r.g0 + MIN_GROWTH_PX)
    expect(Math.abs(r.shift)).toBeLessThanOrEqual(TOLERANCE_PX)
  })
})

/**
 * Sayfa içi: odak durağı OTURANA dek bekler — odaklı öğenin konumu `frames` kare aynı ve en az
 * `minMs` geçti (üst sınır `maxMs`). Oturmuş konumu + oturana dek ekran dışında görülen kare
 * sayısını döner. Eskiden sabit 250 ms beklenirdi: yükte bir kare 0.25–0.9 s sürebiliyor, ölçüm
 * ızgaranın açıldığı (odağı iten) kare ile güvenlik ağının düzelttiği SONRAKİ kare arasına
 * düşüyordu ('AgeSA — kampanyalarını listele @ 1897px'). Ağ vazgeçerse odak ekran dışında OTURUR
 * ve yine yakalanır.
 */
function focusRest([frames, minMs, maxMs]) {
  return new Promise((resolve) => {
    const t0 = performance.now()
    let last = ''
    let same = 0
    let offFrames = 0
    const tick = () => {
      const el = document.activeElement
      const rect = el.getBoundingClientRect()
      const top = Math.round(rect.top)
      const bottom = Math.round(rect.bottom)
      const off = top < 0 || bottom > window.innerHeight
      if (off) offFrames += 1
      same = `${top}|${bottom}` === last ? same + 1 : 0
      last = `${top}|${bottom}`
      const elapsed = performance.now() - t0
      if ((same >= frames && elapsed >= minMs) || elapsed >= maxMs) {
        const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)
        resolve({ label, top, off, offFrames, settled: same >= frames })
        return
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

/**
 * BOYANAN kareleri izler (sayfa başından): her karenin ilk rAF'ı, o andaki odaklı öğeyle bir
 * görev postalar; görev karenin yerleşim + boyamasından SONRA koşar → ölçülen konum o karede
 * ekrana çizilendir. rAF anında örneklemek (focusRest) yerleşimden ÖNCEKİ hâli görür: ızgara
 * o karenin rAF'ından sonra açılıp odağı ittiğinde (749 → 2116 px; odak 486 → 1853 px) itilmiş
 * kare ancak bir sonraki rAF'ta, düzeltmeyle aynı anda görülüyordu. Arada odak değiştiyse (tuş
 * olayı) örnek belirsizdir, sayılmaz. `window.__paint.on` ile açılır.
 */
async function tracePaintedFocus(page) {
  await page.addInitScript(() => {
    const paint = { on: false, frames: 0, off: [] }
    window.__paint = paint
    let focusSeq = 0
    document.addEventListener('focusin', () => (focusSeq += 1), true)
    const channel = new MessageChannel()
    let sample = null
    channel.port1.onmessage = () => {
      const s = sample
      sample = null
      if (!s || s.seq !== focusSeq || document.activeElement !== s.el) return
      const r = s.el.getBoundingClientRect()
      paint.frames += 1
      if (r.top >= 0 && r.bottom <= window.innerHeight) return
      const label = (s.el.getAttribute('aria-label') || s.el.textContent || '').trim().slice(0, 40)
      paint.off.push(`${label} @ ${Math.round(r.top)}px`)
    }
    const tick = () => {
      const el = document.activeElement
      if (paint.on && el && el !== document.body) {
        sample = { el, seq: focusSeq }
        channel.port2.postMessage(0)
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

/** Shift+Tab ile Resmî şirket listesinde yukarı yürür; oturmuş konumu ekran dışı olan durakları döner.
 *  Geçici (düzeltilmiş) ekran dışı kareler not olarak eklenir. Boyanan-kare izi (varsa) ilk
 *  duraktan önce açılır. */
async function walkFocusUp(page) {
  await page.locator('.resmi__table-toggle').focus()
  await page.evaluate(focusRest, [FOCUS_REST_FRAMES, FOCUS_REST_MIN_MS, REST_TIMEOUT_MS])
  await page.evaluate(() => {
    if (window.__paint) window.__paint.on = true
  })
  const offscreen = []
  const transient = []
  for (let i = 0; i < SHIFT_TAB_STEPS; i++) {
    await page.keyboard.press('Shift+Tab')
    const r = await page.evaluate(focusRest, [FOCUS_REST_FRAMES, FOCUS_REST_MIN_MS, REST_TIMEOUT_MS])
    if (r.off || !r.settled) offscreen.push(`${r.label} @ ${r.top}px${r.settled ? '' : ' (oturmadı)'}`)
    else if (r.offFrames > 0) transient.push(`${r.label}: ${r.offFrames} kare`)
  }
  if (transient.length) test.info().annotations.push({ type: 'geçici ekran dışı (düzeltildi)', description: transient.join('; ') })
  return offscreen
}

test.describe('Klavye odağı — ızgara görünümün üstünde açılırken ekranda kalır (WCAG 2.4.11)', () => {
  // 14 durak × oturma beklemesi; yükte (SwiftShader, 6 işçi) 30 s aşılıyordu (keyboard.press'te).
  test.slow()
  test.beforeEach(async ({ page }) => {
    await holdIdle(page)
    await tracePaintedFocus(page)
  })

  /** Hiçbir BOYANAN karede odak ekran dışında değil (izin gerçekten kare gördüğü de denetlenir). */
  async function expectNoPaintedOffscreen(page) {
    const paint = await page.evaluate(() => ({ frames: window.__paint.frames, off: window.__paint.off }))
    expect(paint.frames, 'boyanan-kare izi örnek aldı').toBeGreaterThan(SHIFT_TAB_STEPS)
    expect(paint.off, 'odağın ekran dışında boyandığı kareler').toEqual([])
  }

  test('Shift+Tab Resmî şirket listesinde: her odak durağı görünümde', async ({ page, isMobile }) => {
    await open(page, { isMobile })
    const g0 = await gridHeight(page)
    expect(await walkFocusUp(page)).toEqual([])
    expect(await gridHeight(page)).toBeGreaterThan(g0 + MIN_GROWTH_PX)
    await expectNoPaintedOffscreen(page)
  })

  // Güvenlik ağı düzeltmeyi büyüme KARESİNDE (ResizeObserver: yerleşimden sonra, boyamadan
  // önce) yapar; eskiden bir sonraki karenin rAF'ında yapıyordu → odak bir kare ekran dışında
  // boyanıyordu ('AgeSA — kampanyalarını listele @ 1853px').
  test('scroll anchoring KAPALIYKEN bile (güvenlik ağı): odak yerleşim oturana dek banda alınır', async ({
    page,
    isMobile,
  }) => {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style')
        style.textContent = 'html, body { overflow-anchor: none !important; }'
        document.head.append(style)
      })
    })
    await open(page, { isMobile })
    const g0 = await gridHeight(page)
    expect(await walkFocusUp(page)).toEqual([])
    expect(await gridHeight(page)).toBeGreaterThan(g0 + MIN_GROWTH_PX)
    await expectNoPaintedOffscreen(page)
  })
})
