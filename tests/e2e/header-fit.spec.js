import { test, expect } from '@playwright/test'
import { FONT_CSS, fontsSettled, trackFontCss } from './layout-settle.js'

// Başlık satırı her genişlikte TEK satıra sığmalı: öğe geri geldiğinde yer yoksa
// flex açığı wordmark'tan kesiyordu ("Kampanya Rad…" 401–412 px / 601–656 px;
// Pixel 7 = 412). Bayat veri çipi ("Veri: <tarih> · N gün önce") en geniş durumdur.
// Fontlar (Big Shoulders Display + JetBrains Mono) yüklenemezse yedek fontla da sığmalı.
const WIDTHS = [353, 360, 375, 390, 400, 401, 406, 412, 414, 424, 425, 430, 560, 576, 577, 600, 601, 640, 656, 688, 689, 768, 1024, 1280]

/** Font CSS'i sonuçlanana (load / error) ve kullanılan yüzler inene dek beklenir
 *  (layout-settle.js fontsSettled) — font CSS'i script-eklidir, `document.fonts.ready`
 *  ondan ÖNCE çözülür ve ölçüm dar yedek fontla yapılırdı (hata o zaman görünmüyordu).
 *  Eskiden display fontu için sabit 10 s beklenirdi: bu ortamda font isteği sık sık TLS
 *  hatasıyla düşüyor → her düşüşte 10 s yanıyor, yükte 30 s bütçe aşılıyordu. Düşerse
 *  yedek fontla ölçülür ve not düşülür. Gerektirir: goto öncesi addInitScript(trackFontCss). */
async function settleFonts(page) {
  await page.waitForFunction(fontsSettled, FONT_CSS, { timeout: 20_000 })
  const loaded = await page.evaluate(
    () =>
      [...document.fonts].some((f) => /Big Shoulders/.test(f.family)) &&
      document.fonts.check('900 16px "Big Shoulders Display"', 'KAMPANYA RADARI') &&
      document.fonts.check('500 12px "JetBrains Mono"', 'Veri: 07 Tem 2026 · 127 gün önce'),
  )
  if (!loaded) test.info().annotations.push({ type: 'font', description: 'web fontu yüklenemedi — yedek fontla ölçüldü' })
  await page.evaluate(() => document.fonts.ready)
}

async function headerMetrics(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const txt = q('.wordmark__text')
    const chip = q('.site-header__status')
    const inner = q('.site-header__inner')
    const nav = q('.site-nav')
    const visible = (el) => getComputedStyle(el).display !== 'none'
    const innerBox = inner.getBoundingClientRect()
    const padR = parseFloat(getComputedStyle(inner).paddingRight)
    return {
      wordmarkHidden: getComputedStyle(txt).position === 'absolute',
      wordmarkClipped: txt.scrollWidth > txt.clientWidth,
      chipOverflow: chip.scrollWidth > chip.clientWidth,
      chipPastEdge: chip.getBoundingClientRect().right > innerBox.right - padR + 0.5,
      chipHeight: chip.getBoundingClientRect().height,
      navClipped: visible(nav) && nav.scrollWidth > nav.clientWidth,
      headerHeight: q('.site-header').getBoundingClientRect().height,
      pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }
  })
}

/** Tarama gruplara bölünür (her grup ayrı test, ayrı bütçe, paralel işçide): her genişlik
 *  uzun sayfayı yeniden yerleştirir ve WebGL tuvallerini yeniden çizer. Tek testte 24 genişlik
 *  yükte (SwiftShader, 6 işçi) 30 s'yi 20/20 aştı; 3× bütçeyle bile 50–96 s sürüp 2/12 düştü. */
const WIDTH_GROUP_SIZE = 6
const WIDTH_GROUPS = Array.from({ length: Math.ceil(WIDTHS.length / WIDTH_GROUP_SIZE) }, (_, i) =>
  WIDTHS.slice(i * WIDTH_GROUP_SIZE, (i + 1) * WIDTH_GROUP_SIZE),
)
/** Genişlik değişiminden sonra yerleşimin (wordmark kırpılması) oturma üst sınırı. */
const RELAYOUT_TIMEOUT_MS = 15_000

test.describe('başlık satırı sığması', () => {
  for (const [index, group] of WIDTH_GROUPS.entries()) {
    test(`wordmark hiçbir genişlikte "…" ile kırpılmaz; çip taşmaz; tek satır (${group[0]}–${group.at(-1)} px)`, async ({
      page,
      isMobile,
    }) => {
      // Mobil projede yalnız kendi genişliği (Pixel 7 = 412) — bir kez (ilk grupta).
      test.skip(isMobile && index > 0, 'mobil: cihaz genişliği ilk grupta ölçülür')
      // Yükte goto + font oturması + 6 yeniden yerleşim: bütçe 3×.
      test.slow()
      await page.addInitScript(trackFontCss)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/')
      await settleFonts(page)
      const own = page.viewportSize()
      const widths = isMobile ? [own.width] : group
      for (const width of widths) {
        await page.setViewportSize({ width, height: own.height })
        await expect
          .poll(async () => (await headerMetrics(page)).wordmarkClipped, { message: `${width}px`, timeout: RELAYOUT_TIMEOUT_MS })
          .toBe(false)
        const m = await headerMetrics(page)
        expect(m.wordmarkHidden, `${width}px: marka ≥353px'te görünür`).toBe(false)
        expect(m.chipOverflow || m.chipPastEdge, `${width}px: çip taşıyor`).toBe(false)
        expect(m.chipHeight, `${width}px: çip tek satır`).toBeLessThan(32)
        expect(m.navClipped, `${width}px: bölüm gezinmesi kırpık`).toBe(false)
        expect(m.headerHeight, `${width}px: başlık tek satır`).toBeLessThan(64)
        expect(m.pageOverflow, `${width}px: sayfa yana kayıyor`).toBe(false)
      }
    })
  }

  test('≤352px bilinçli olarak yalnız monogram (erişilebilir ad korunur)', async ({ page }) => {
    await page.setViewportSize({ width: 340, height: 800 })
    await page.goto('/')
    const m = await headerMetrics(page)
    expect(m.wordmarkHidden).toBe(true)
    expect(m.pageOverflow).toBe(false)
    await expect(page.getByRole('link', { name: /^Kampanya Radarı/ })).toBeVisible()
  })
})
