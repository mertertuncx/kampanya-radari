import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

// Soğuk derin bağlantı (/#resmi, /#nabiz, /#kampanyalar) + web fontu GEÇ iner (yavaş ağ).
// Eskiden çapa hizası 10 sakin kare sonra bırakılıyor, "fontlar geç inerse" diye
// document.fonts.ready bekleniyordu — ama ready, script-ekli stil sayfası (src/lib/fonts.js)
// henüz yokken çözülüyordu. Ölçüm (Pixel 7, font CSS'i 600 ms gecikmeli): ready 174 ms, CSS
// 636, yüzler 732 ms → takas metni yeniden kırıp #resmi'yi 233'e itiyordu (183 olmalı);
// gerçek ağda 158 (yapışık araç çubuğunun 9 px ALTINDA), 212. Diğer specler font isteğini
// reddeder; bu spec GERÇEK yüz dosyaları sunar ve sunumu testin kendisi serbest bırakır:
// önce ilk hiza oturur, sonra CSS, sonra yüz dosyaları → takas kesinlikle hizadan SONRA gelir.

test.describe.configure({ timeout: 90_000 })

const require = createRequire(import.meta.url)
/** Gerçek TrueType yüzler (pdfjs-dist, pdf-parse bağımlılığı): ağdan bağımsız, repoda kurulu. */
const FONT_DIR = path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts')
const FACES = {
  'regular.ttf': readFileSync(path.join(FONT_DIR, 'LiberationSans-Regular.ttf')),
  'bold.ttf': readFileSync(path.join(FONT_DIR, 'LiberationSans-Bold.ttf')),
}
// size-adjust: takas yedek yığınla aynı ölçüde olsa bile metin KESİN yeniden kırılsın.
const FONT_CSS = `
@font-face{font-family:'Bricolage Grotesque';font-weight:500 800;font-display:swap;size-adjust:118%;src:url(https://fonts.gstatic.com/e2e/bold.ttf) format('truetype')}
@font-face{font-family:'Inter';font-weight:400 700;font-display:swap;size-adjust:112%;src:url(https://fonts.gstatic.com/e2e/regular.ttf) format('truetype')}
@font-face{font-family:'JetBrains Mono';font-weight:400 700;font-display:swap;size-adjust:110%;src:url(https://fonts.gstatic.com/e2e/regular.ttf) format('truetype')}
`
const CORS = { 'access-control-allow-origin': '*' }
/** Yapışkan krom ile hedef arasındaki nefes (motion/sticky-chrome.js FOCUS_GAP_PX). */
const FOCUS_GAP_PX = 16
const ROUNDING_PX = 2
/** Takas yerleşimi bu kadar px'ten fazla oynatmalı — yoksa test geç takası sınamamıştır. */
const MIN_REFLOW_PX = 20
/** "Oturdu": hedefin görünüm üstü bu kadar kare VE ms değişmedi. */
const STABLE_FRAMES = 10
const STABLE_MS = 600
const LAYOUT_TIMEOUT_MS = 30_000

/** Testin serbest bıraktığı kapı: `open()`e dek bekleyen yanıtlar asılı kalır. */
function gate() {
  let open = () => {}
  const opened = new Promise((resolve) => {
    open = resolve
  })
  return { opened, open }
}

/** Font CSS'i ve yüz dosyaları ayrı kapılardan geçer (ikisi de gerçek yanıt). */
async function routeLateFonts(page) {
  const css = gate()
  const files = gate()
  await page.route(/^https:\/\/fonts\.googleapis\.com\//, async (route) => {
    await css.opened
    await route.fulfill({ status: 200, contentType: 'text/css', body: FONT_CSS, headers: CORS }).catch(() => {})
  })
  await page.route(/^https:\/\/fonts\.gstatic\.com\//, async (route) => {
    const name = route.request().url().split('/').pop()
    if (!FACES[name]) return route.abort()
    await files.opened
    return route.fulfill({ status: 200, contentType: 'font/ttf', body: FACES[name], headers: CORS }).catch(() => {})
  })
  return { releaseCss: css.open, releaseFiles: files.open }
}

/**
 * Sayfa içi: hedefin görünüm üstü + örtülmemiş bandın kromu (bağımsız ölçüm — ürünün
 * chromeBandTop'u değil). Araç çubuğu yalnız ONDAN SONRAKİ (aynı kapsayıcıdaki) hedefi örter.
 */
function measure(id) {
  const el = document.getElementById(id)
  const header = document.querySelector('.site-header').getBoundingClientRect()
  const bar = document.getElementById('filtreler')
  const covered =
    Boolean(bar.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && bar.parentElement.contains(el)
  const chrome = covered ? Math.max(header.bottom, bar.getBoundingClientRect().bottom) : header.bottom
  const top = el.getBoundingClientRect().top
  return {
    top: Math.round(top),
    chrome: Math.round(chrome),
    docTop: Math.round(top + window.scrollY),
    docH: document.documentElement.scrollHeight,
    y: Math.round(window.scrollY),
    // Sunulan CSS'in yüzleri kümede mi (stil sayfası uygulandı mı)? Ürün iç durumuna bakılmaz.
    cssApplied: [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Bricolage Grotesque'),
    faces: [...document.fonts].map((f) => `${f.family.replace(/["']/g, '')}:${f.status}`).join(' '),
  }
}

/** Sayfa içi: hedefin görünüm üstü `frames` kare VE `ms` boyunca aynı kalınca çözülür;
 *  `timeoutMs` içinde oturmazsa son değerlerle reddedilir. */
function topStable({ id, frames, ms, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const startedAt = performance.now()
    let last = null
    let same = 0
    let since = startedAt
    const tick = () => {
      const top = Math.round(document.getElementById(id).getBoundingClientRect().top)
      if (top !== last) {
        same = 0
        since = performance.now()
      } else {
        same += 1
      }
      last = top
      if (same >= frames && performance.now() - since >= ms) resolve(top)
      else if (performance.now() - startedAt > timeoutMs) reject(new Error(`#${id} oturmadı: top=${top}, ${same} sakin kare`))
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

const waitStable = (page, id) =>
  page.evaluate(topStable, { id, frames: STABLE_FRAMES, ms: STABLE_MS, timeoutMs: LAYOUT_TIMEOUT_MS })

function expectFlush(m, label) {
  const detail = `${label}: ${JSON.stringify(m)}`
  expect(m.top, `hedef kromun altında — ${detail}`).toBeGreaterThanOrEqual(m.chrome - ROUNDING_PX)
  expect(m.top, `hedef kromun hemen altında (≤ nefes payı) — ${detail}`).toBeLessThanOrEqual(m.chrome + FOCUS_GAP_PX + ROUNDING_PX)
}

const CASES = [
  ['resmi', 'no-preference'],
  ['nabiz', 'no-preference'],
  ['kampanyalar', 'no-preference'],
  ['resmi', 'reduce'],
]

for (const [id, motion] of CASES) {
  test(`/#${id} soğuk derin bağlantı (${motion === 'reduce' ? 'azaltılmış hareket' : 'hareket açık'}): web fontu hizadan SONRA inse de hedef bandın hemen altında kalır`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: motion })
    const { releaseCss, releaseFiles } = await routeLateFonts(page)
    // load olayı asılı font CSS'ini bekler → 'domcontentloaded'.
    await page.goto(`/#${id}`, { waitUntil: 'domcontentloaded' })
    await waitStable(page, id)
    const before = await page.evaluate(measure, id)
    expect(before.cssApplied, 'ön koşul: font stil sayfası henüz uygulanmadı').toBe(false)
    expectFlush(before, 'ilk hiza (yedek yazı)')

    releaseCss()
    // Stil sayfası uygulandı, yüzler İNİYOR (dosyalar kapıda) — ready'nin bilmediği an.
    await expect
      .poll(() => page.evaluate(() => [...document.fonts].some((f) => f.status === 'loading')), {
        timeout: LAYOUT_TIMEOUT_MS,
        message: 'yüzler inmeye başladı',
      })
      .toBe(true)
    releaseFiles()
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const faces = [...document.fonts]
            return !faces.some((f) => f.status === 'loading') && faces.some((f) => f.family.includes('Inter') && f.status === 'loaded')
          }),
        { timeout: LAYOUT_TIMEOUT_MS, message: 'web fontları indi' },
      )
      .toBe(true)
    await waitStable(page, id)
    const after = await page.evaluate(measure, id)
    const detail = `önce ${JSON.stringify(before)} sonra ${JSON.stringify(after)}`
    expect(after.cssApplied, 'font stil sayfası uygulandı').toBe(true)
    // Ön koşul: takas yerleşimi GERÇEKTEN oynattı (belge boyu ya da hedefin belge konumu).
    expect(
      Math.max(Math.abs(after.docH - before.docH), Math.abs(after.docTop - before.docTop)),
      `takas yerleşimi kaydırdı — ${detail}`,
    ).toBeGreaterThan(MIN_REFLOW_PX)
    expectFlush(after, 'takastan sonra')
    // Krom da takasla boy değiştirebilir (araç çubuğu metni): korunan şey hedefin BANDA uzaklığı.
    const gapBefore = before.top - before.chrome
    const gapAfter = after.top - after.chrome
    test.info().annotations.push({ type: 'hiza', description: `banda uzaklık ${gapBefore} → ${gapAfter} px` })
    expect(Math.abs(gapAfter - gapBefore), `takastan sonra hedefin banda uzaklığı aynı — ${detail}`).toBeLessThanOrEqual(ROUNDING_PX)
  })
}
