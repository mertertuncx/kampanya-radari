// E2E yardımcısı (spec DEĞİL — Playwright yalnız *.spec.js toplar): ölçümden önce
// web fontu takasının bitmesini bekler.
//
// Neden: src/lib/fonts.js Google Fonts stil sayfasını betikle ekler; yüzler kullanılınca
// iner ve `font-display: swap` takası metni yeniden kırar. Pixel 7'de araç çubuğunun
// ÜSTÜNDEKİ bölümler takasla boy değiştirir (ölçüm: kozmos bandı −24 px, kapsam ağı
// +18, Sosyal Nabız +31…+63) → çubuğun yapışma noktası ~50 px kayar. Bu ortamda font
// isteği 0.3–1.8 s'de iner ya da SSL hatasıyla düşer; takas testin ölçümünden SONRA
// gelirse ölçülen konum bayatlar (bkz. app.spec.js settleAtToolbar).

export const FONT_CSS = 'link[rel="stylesheet"][href*="fonts.googleapis.com"]'

/**
 * Sayfa betiklerinden ÖNCE kurulur (`page.addInitScript`): font stil sayfasının
 * yüklendiğini ya da düştüğünü `window.__fontCss`e işaretler. Link olayları
 * kabarmaz → yakalama evresinde dinlenir.
 */
export function trackFontCss() {
  window.__fontCssTracked = true
  const mark = (e) => {
    const t = e.target
    if (t instanceof HTMLLinkElement && t.rel === 'stylesheet' && t.href.includes('fonts.googleapis.com')) {
      window.__fontCss = e.type // 'load' | 'error'
    }
  }
  document.addEventListener('load', mark, true)
  document.addEventListener('error', mark, true)
}

/**
 * Sayfa içi yüklem: stil sayfası sonuçlandı ve kullanılan hiçbir yüz inmiyor.
 * `offsetHeight` stili/yerleşimi uygulatır → gereken yüzlerin indirmesi başlar;
 * en az biri sonuçlanmadan "hazır" sayılmaz. Yüz durumuna bakılır,
 * `document.fonts.status`a DEĞİL: WebKit'te yüzlerin bir kısmı 'error' ile bitince
 * küme durumu sonsuza dek 'loading' kalıyor.
 * @param {string} selector font stil sayfası linki
 */
export function fontsSettled(selector) {
  // İzleyici yoksa olay çoktan kaçmıştır → sonsuza dek beklemek yerine hemen düş.
  if (!window.__fontCssTracked) throw new Error('trackFontCss kurulmamış: goto öncesi page.addInitScript(trackFontCss)')
  if (document.querySelector(selector) && !window.__fontCss) return false
  void document.body.offsetHeight
  const faces = [...document.fonts]
  if (faces.some((f) => f.status === 'loading')) return false
  return window.__fontCss !== 'load' || faces.some((f) => f.status === 'loaded' || f.status === 'error')
}

/**
 * Web fontu takası bitene (ya da font isteği düşene) dek bekler. Önce sayfa bir kez
 * gezilmiş olmalı: yalnız yerleşime girmiş metnin yüzleri iner.
 * Gerektirir: `page.addInitScript(trackFontCss)` (goto'dan önce).
 * @param {import('@playwright/test').Page} page
 */
export async function waitForFontsSettled(page, { timeout = 20_000 } = {}) {
  await page.waitForFunction(fontsSettled, FONT_CSS, { timeout })
}

/**
 * Sayfa içi: `id`'li öğenin belgedeki üst kenarı (kaydırmadan bağımsız) art arda
 * `frames` kare aynı kalınca çözülür — font takası dışında geç bir kayma da yok.
 * @param {{ id: string, frames: number }} o
 * @returns {Promise<number>} oturmuş belge konumu (px)
 */
export function docTopStable({ id, frames }) {
  return new Promise((resolve) => {
    let last = null
    let same = 0
    const tick = () => {
      const top = document.getElementById(id).getBoundingClientRect().top + window.scrollY
      same = top === last ? same + 1 : 0
      last = top
      if (same >= frames) resolve(top)
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

/**
 * Sayfa içi: `scrollY` art arda `frames` kare değişmeyince çözülür (yumuşak iniş
 * bitti; Lenis'in lerp kuyruğu dahil).
 * @param {number} frames
 */
export function scrollAtRest(frames) {
  return new Promise((resolve) => {
    let last = null
    let same = 0
    const tick = () => {
      const y = window.scrollY
      same = y === last ? same + 1 : 0
      last = y
      if (same >= frames) resolve(y)
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}
