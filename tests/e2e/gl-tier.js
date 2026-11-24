/* ============================================================
   E2E opt-in — WebGL performans kademesi (src/components/cosmos/webgl-support.js).
   Uygulama sürekli 3B döngüyü (hero aurora + Kampanya Evreni) YALNIZ donanım
   GPU'da çalıştırır; yazılım rasterleştiricide (SwiftShader — bu ortamdaki
   headless Chromium, WARP, llvmpipe) reduced-motion'ın ucuz yolu: ilk kare
   (+ evrenin sınırlı intro'su) çizilir, döngü park eder, etkileşim/boyut
   değişiminde yeniden çizer. Bu yüzden VARSAYILAN E2E yolu statiktir; döngüyü
   test eden spec'ler kademeyi init-script ile seçer — ürün kodunda bayrak/URL
   anahtarı YOK:
     forceGLTier(page, 'hardware') → yoklama bir GPU adı görür ve
       failIfMajorPerformanceCaveat yok sayılır → animasyonlu döngü yolu.
     forceGLTier(page, 'software') → SwiftShader adı → statik yol (gerçek GPU'lu
       makinede de deterministik).
   Kareler yine tarayıcının gerçek rasterleştiricisinde çizilir; yalnız KARAR
   değişir. Uygulama betiklerinden ÖNCE kurulmalı (goto'dan önce çağır).
   trackGLFrames + glFrames: tuval başına çizilen kare sayısı (rAF zaman
   damgası başına bir kare; aurora = .aurora-canvas, evren = .cosmos__canvas).
   ============================================================ */

const NAMES = {
  hardware: 'ANGLE (E2E opt-in, Hardware GPU)',
  software: 'Google SwiftShader (E2E opt-in)',
}

/** Sayfada çalışır: yoklamanın okuduğu adı + performans-uyarısı davranışını taklit eder. */
function spoofRenderer({ name, ignoreCaveat }) {
  const RENDERER = 0x1f01
  const UNMASKED_RENDERER = 0x9246
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue
    const native = C.prototype.getParameter
    C.prototype.getParameter = function getParameter(p) {
      return p === RENDERER || p === UNMASKED_RENDERER ? name : native.call(this, p)
    }
  }
  if (!ignoreCaveat) return
  const nativeGet = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function getContext(kind, attrs) {
    const a = attrs?.failIfMajorPerformanceCaveat ? { ...attrs, failIfMajorPerformanceCaveat: false } : attrs
    return a === undefined ? nativeGet.call(this, kind) : nativeGet.call(this, kind, a)
  }
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {'hardware'|'software'} tier
 */
export async function forceGLTier(page, tier) {
  await page.addInitScript(spoofRenderer, { name: NAMES[tier], ignoreCaveat: tier === 'hardware' })
}

/** Sayfada çalışır: WebGL çizim çağrılarını tuval sınıfına göre kare olarak sayar. */
function countFrames() {
  const frames = { aurora: 0, cosmos: 0, other: 0 }
  const lastTs = {}
  window.__glFrames = frames
  const nativeRaf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) =>
    nativeRaf((ts) => {
      window.__glTs = ts
      cb(ts)
    })
  const keyOf = (canvas) => {
    const cl = canvas?.classList
    if (cl?.contains('aurora-canvas')) return 'aurora'
    if (cl?.contains('cosmos__canvas')) return 'cosmos'
    return 'other'
  }
  const DRAWS = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue
    for (const m of DRAWS) {
      const orig = C.prototype[m]
      if (!orig) continue
      C.prototype[m] = function draw(...args) {
        const key = keyOf(this.canvas)
        const ts = window.__glTs ?? -1
        if (lastTs[key] !== ts) {
          lastTs[key] = ts
          frames[key] += 1
        }
        return orig.apply(this, args)
      }
    }
  }
}

/** @param {import('@playwright/test').Page} page */
export async function trackGLFrames(page) {
  await page.addInitScript(countFrames)
}

/** @returns {Promise<{aurora:number, cosmos:number, other:number}>} */
export const glFrames = (page) => page.evaluate(() => ({ ...window.__glFrames }))

/** `ms` boyunca (sayfa saatiyle) tuval başına çizilen yeni kare sayısı. */
export const glFramesDuring = (page, ms) =>
  page.evaluate(async (w) => {
    const a = { ...window.__glFrames }
    await new Promise((r) => setTimeout(r, w))
    const b = window.__glFrames
    return { aurora: b.aurora - a.aurora, cosmos: b.cosmos - a.cosmos, other: b.other - a.other }
  }, ms)
