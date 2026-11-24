import { test, expect } from '@playwright/test'

// Dipteki Resmî gövde (.resmi__body) ilk yükte content-visibility ile ertelenir (base.css).
// Eskiden tahmin 1000 px'ti, gerçek boy ~2.0k (masaüstü) / ~2.3k (mobil): End'den sonra gövde
// görünüme girip gerçek boyuyla açılınca altbilgi kullanıcının 1.0–1.4k px ALTINA itiliyordu
// (görünür sıçrama; programatik dibe inişte CLS 0.18–0.40). İki düzeltme, iki sözleşme:
//  1) Tahmin kırılım başına gerçeğe yakın (bilerek biraz küçük) → boşta-kalmadan ÖNCE End'de
//     belge en çok birkaç on px uzar.
//  2) İlk boşta (yenileme/geri-ileride hemen) gövde gerçek boyuyla çizilir → End'de hiç uzamaz.

/** Ölçülen en büyük açık (Chromium, kayıtlı veri, yedek font): 320 px'te 82 px. */
const MAX_ESTIMATE_GAP_PX = 150
/** Önceden çizilmiş gövdede dibe inişten sonra belge değişmez (alt-piksel yuvarlama). */
const ROUNDING_PX = 2
const WIDTHS = [320, 390, 768, 1024, 1280, 1440]
const PRERENDER_TIMEOUT_MS = 20_000
/** Gövdenin gerçekten çizildiği (ertelenmiş değil) karede belge boyu bu kadar kare sabit. */
const STABLE_FRAMES = 3
const STABLE_TIMEOUT_MS = 10_000

/** requestIdleCallback'i tutar: boşta önceden çizim test açana dek (hiç) gelmez. */
async function holdIdle(page) {
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 0
    window.cancelIdleCallback = () => {}
  })
}

async function open(page) {
  // Harici font isteği bu ortamda TLS'te asılı kalıp load'u bekletiyordu; geç font takası
  // ölçüm SIRASINDA yerleşimi oynatırdı → reddedilir (ürün yedek yığınla çizer).
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort())
  await page.goto('/')
  await expect(page.locator('article.card').first()).toBeAttached()
}

/**
 * Sayfa içi: anında dibe iner; gövdenin son öğesi GERÇEKTEN çizilene (content-visibility
 * atlamıyor) ve belge boyu STABLE_FRAMES kare sabit kalana dek bekler. Uzamayı, altbilginin
 * itilmesini ve altbilginin görünümde olup olmadığını döner.
 */
function endAndSettle([stableFrames, maxMs]) {
  return new Promise((resolve, reject) => {
    const root = document.documentElement
    const footer = document.querySelector('main ~ footer')
    const last = document.querySelector('.resmi__foot')
    const h0 = root.scrollHeight
    window.scrollTo({ top: h0, behavior: 'instant' })
    const f0 = footer.getBoundingClientRect().top
    const t0 = performance.now()
    let lastH = -1
    let same = 0
    const tick = () => {
      const h = root.scrollHeight
      same = h === lastH ? same + 1 : 0
      lastH = h
      const drawn = last.checkVisibility({ contentVisibilityAuto: true })
      if (drawn && same >= stableFrames) {
        const fr = footer.getBoundingClientRect()
        resolve({
          grow: h - h0,
          pushed: Math.round(fr.top - f0),
          footerVisible: fr.top < window.innerHeight,
          belowUser: Math.round(h - window.innerHeight - window.scrollY),
        })
        return
      }
      if (performance.now() - t0 > maxMs) {
        reject(new Error(`dipte gövde ${maxMs} ms'de oturmadı (çizildi=${drawn}, h=${h})`))
        return
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

test.describe('Resmî gövde — ertelenmiş çizim End sonrası altbilgiyi itmez', () => {
  // Altı genişlik × tam sayfa yüklemesi; yükte (SwiftShader, 6 işçi) 30 s'yi aşabilir.
  test.slow()

  test('boşta-kalmadan ÖNCE End: tahmin gerçek boya yakın (her kırılımda)', async ({ page, isMobile }) => {
    await holdIdle(page)
    const results = []
    for (const width of isMobile ? [null] : WIDTHS) {
      if (width) await page.setViewportSize({ width, height: 850 })
      await open(page)
      await expect(page.locator('.resmi__body')).not.toHaveAttribute('data-prerendered')
      const r = await page.evaluate(endAndSettle, [STABLE_FRAMES, STABLE_TIMEOUT_MS])
      results.push({ width: width ?? 'cihaz', ...r })
    }
    const off = results.filter((r) => Math.abs(r.grow) > MAX_ESTIMATE_GAP_PX || !r.footerVisible)
    expect(off, JSON.stringify(results)).toEqual([])
  })

  test('ilk boşta gerçek boyuyla çizilir: End sonrası belge uzamaz, altbilgi görünümde', async ({ page }) => {
    await open(page)
    await expect(page.locator('.resmi__body')).toHaveAttribute('data-prerendered', 'true', {
      timeout: PRERENDER_TIMEOUT_MS,
    })
    const r = await page.evaluate(endAndSettle, [STABLE_FRAMES, STABLE_TIMEOUT_MS])
    expect(Math.abs(r.grow), JSON.stringify(r)).toBeLessThanOrEqual(ROUNDING_PX)
    expect(r.belowUser, JSON.stringify(r)).toBeLessThanOrEqual(ROUNDING_PX)
    expect(r.footerVisible, JSON.stringify(r)).toBe(true)
  })

  test('yenilemede boşta-kalma beklenmeden ilk çizimden gerçek boyuyla çizilir', async ({ page }) => {
    await holdIdle(page)
    await open(page)
    await expect(page.locator('.resmi__body')).not.toHaveAttribute('data-prerendered')
    await page.reload()
    await expect(page.locator('.resmi__body')).toHaveAttribute('data-prerendered', 'true')
  })
})
