/* ============================================================
   WebGL yetenek yoklaması — TEK kaynak (hero aurora + Kampanya Evreni +
   App'in "three.js'i hiç indirme" kararı). three.js İÇERMEZ → eager
   import güvenli. Sonuç oturum boyunca bellekte; deneme bağlamları
   WEBGL_lose_context ile ANINDA bırakılır (tarayıcının ~16 aktif bağlam
   sınırını boşa harcamaz).

   Kademe (tier):
     'none'     — bağlam açılamıyor → statik poster (three.js hiç inmez).
     'software' — bağlam var ama kareleri CPU rasterleştirir: SwiftShader
                  (Chrome'un GPU'suz geri düşüşü), WARP "Microsoft Basic Render
                  Driver" (VM/RDP), Mesa llvmpipe/softpipe — ya da tarayıcı
                  "ciddi performans kaybı" diyor (failIfMajorPerformanceCaveat).
                  Ölçüm (SwiftShader, 1280×800 sayfa tepesi): sürekli döngüde
                  hero + evren 10.6 kare/s'te ~10 CPU çekirdeği yakıyordu; altı
                  paralel sayfa 1 kare/s'nin altına iniyordu. Bu kademede 3D
                  sahneler reduced-motion'ın ucuz yolunu kullanır (animates3D).
     'hardware' — GPU → davranış DEĞİŞMEZ (sürekli döngü).
   Kare-maliyeti ölçümüyle kademe düşürme YOK (bilerek): donanım GPU'da
   davranış hiçbir koşulda değişmesin. Ürün bayrağı/URL anahtarı da yok —
   E2E döngü yolunu init-script ile seçer (tests/e2e/gl-tier.js: yoklamanın
   okuduğu RENDERER adını + failIfMajorPerformanceCaveat'ı taklit eder).
   ============================================================ */

/** CPU rasterleştirici imzaları (UNMASKED_RENDERER / RENDERER metni). */
export const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|softpipe|basic render|software|swrast/i
/** Maskelenmiş, bilgi taşımayan genel ad (Chrome/Safari RENDERER). */
const GENERIC_RENDERER_RE = /^(webkit webgl|webkit|mozilla)$/i
const GL_RENDERER = 0x1f01

/**
 * Bağlamın gerçek rasterleştirici adı. RENDERER zaten bilgiliyse (Firefox)
 * ona güvenilir — eskimiş WEBGL_debug_renderer_info eklentisine (Firefox'ta
 * konsol uyarısı) yalnız ad maskeliyken başvurulur.
 * @param {{ getParameter: (p: number) => unknown, getExtension: (n: string) => any }} gl
 * @returns {string} bilinmiyorsa ''
 */
export function rendererName(gl) {
  const basic = String(gl.getParameter(GL_RENDERER) ?? '').trim()
  if (basic && !GENERIC_RENDERER_RE.test(basic)) return basic
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? '') : basic
}

/** Yeni tuvalde WebGL2, olmazsa WebGL1 bağlamı (öznitelikli ya da özniteliksiz). */
function openContext(createCanvas, attrs) {
  const canvas = createCanvas()
  const get = (kind) => (attrs ? canvas.getContext(kind, attrs) : canvas.getContext(kind))
  return get('webgl2') || get('webgl')
}

const release = (gl) => gl.getExtension('WEBGL_lose_context')?.loseContext()

/**
 * Tek seferlik kademe tespiti. Ad yazılımı ele vermiyorsa (maskeli/bilinmez)
 * tarayıcının kendi yargısı sorulur: yazılım yoluna düşecekse
 * failIfMajorPerformanceCaveat bağlamı vermez.
 * @returns {'none'|'software'|'hardware'}
 */
function detectTier(createCanvas) {
  const gl = openContext(createCanvas)
  if (!gl) return 'none'
  const name = rendererName(gl)
  release(gl)
  if (SOFTWARE_RENDERER_RE.test(name)) return 'software'
  const fast = openContext(createCanvas, { failIfMajorPerformanceCaveat: true })
  if (!fast) return 'software'
  release(fast)
  return 'hardware'
}

/**
 * Bellekli kademe yoklayıcısı üretir. Fabrika enjekte edilebilir → DOM'suz birim test.
 * @param {() => { getContext: (kind: string, attrs?: object) => any }} createCanvas
 * @returns {() => 'none'|'software'|'hardware'}
 */
export function createWebGLProbe(createCanvas) {
  let cached = null
  return function probe() {
    if (cached !== null) return cached
    try {
      cached = detectTier(createCanvas)
    } catch {
      cached = 'none' // yoklama hatası = WebGL yok → statik görünüm
    }
    return cached
  }
}

/**
 * 3D sahne sürekli döngüde mi canlanır? Yalnız hareket serbest + donanım GPU.
 * Aksi hâlde reduced-motion'ın ucuz yolu: TEK kare çizip park eder, yalnız
 * etkileşim/boyut/veri değişiminde yeniden çizer (görünüm ve etkileşim aynı).
 * @param {{ reduced: boolean, tier: 'none'|'software'|'hardware' }} env
 * @returns {boolean}
 */
export function animates3D({ reduced, tier }) {
  return !reduced && tier === 'hardware'
}

/** Oturumun WebGL kademesi. Bellekli; SSR'de 'none'. */
export const webglTier = createWebGLProbe(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('no DOM')
  }
  if (!window.WebGLRenderingContext) throw new Error('no WebGL API')
  return document.createElement('canvas')
})

/** Tarayıcı WebGL (2 ya da 1) bağlamı açabiliyor mu (yazılım dahil)? */
export const webglSupported = () => webglTier() !== 'none'
