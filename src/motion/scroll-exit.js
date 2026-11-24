/* ============================================================
   Hero "sinematik çıkış" — kaydırmaya bağlı ilerleme (scrub).
   Birincil yol SAF CSS: scroll-driven animation (Masthead.css,
   animation-timeline + view-timeline) — compositor'da koşar, JS/rAF yok,
   gsap/ScrollTrigger yok. Bu modül yalnız desteklemeyen tarayıcılar
   (Firefox, eski Safari) için geri düşüştür: ilerleme JS'te hesaplanıp
   kökteki `--mh-exit` (0..1) değişkenine yazılır, CSS geri kalanı yapar.
   Sürekli döngü YOK: scroll/resize dinleyicisi yalnız hero görünür
   alandayken bağlıdır ve olay başına en çok TEK rAF ister (boşta 0 rAF/s).
   ============================================================ */

/** Masthead.css'in okuduğu ilerleme değişkeni (0 = başlangıç, 1 = tam çıkış). */
export const EXIT_VAR = '--mh-exit'

/** CSS @supports koşuluyla birebir aynı sorgu (Masthead.css). */
const TIMELINE_CONDITION = 'animation-timeline: view()'

/**
 * Tarayıcı CSS scroll-driven animation (view timeline) destekliyor mu?
 * @param {{ supports?: (cond: string) => boolean }} [css] varsayılan global CSS
 * @returns {boolean}
 */
export function supportsScrollTimeline(css = globalThis.CSS) {
  return typeof css?.supports === 'function' && css.supports(TIMELINE_CONDITION)
}

/**
 * Çıkış animasyonunun sürücüsü: 'timeline' (saf CSS) | 'js' (bu modülün geri düşüşü).
 * @param {{ supports?: (cond: string) => boolean }} [css]
 * @returns {'timeline'|'js'}
 */
export function scrollExitMode(css) {
  return supportsScrollTimeline(css) ? 'timeline' : 'js'
}

/**
 * Eski ScrollTrigger aralığı ('top top' → 'bottom top'): bölümün üst kenarı
 * görünümün üstüne değdiğinde 0, alt kenarı değdiğinde 1; arası doğrusal.
 * CSS'teki `animation-range: exit-crossing 0% exit-crossing 100%` ile aynı.
 * @param {number} top bölümün görünüme göre üst kenarı (getBoundingClientRect().top)
 * @param {number} height bölüm yüksekliği
 * @returns {number} 0..1
 */
export function exitProgress(top, height) {
  if (!Number.isFinite(top) || !(height > 0)) return 0
  return Math.min(1, Math.max(0, -top / height))
}

/** İlerleme yazımında hassasiyet (stil yeniden hesabı yalnız gerçek değişimde). */
const PROGRESS_DIGITS = 4
const LISTEN_OPTS = { passive: true }

/**
 * JS geri düşüşü: hero görünür alandayken scroll/resize'da (kare başına tek
 * rAF) ilerlemeyi `--mh-exit`e yazar; görünümden çıkınca dinleyiciyi söker
 * (çıkarken son bir yazım yapılır → uç durum 0 ya da 1 doğru kalır).
 * IntersectionObserver yoksa dinleyici hep bağlı kalır (yine olay-güdümlü).
 * @param {HTMLElement} el hero kökü (değişken buraya yazılır, çocuklar miras alır)
 * @param {{
 *   win?: Window,
 *   raf?: (cb: FrameRequestCallback) => number,
 *   caf?: (id: number) => void,
 *   IO?: typeof IntersectionObserver,
 * }} [deps] test için enjekte edilebilir
 * @returns {() => void} temizlik (değişkeni de kaldırır → doğal stil)
 */
export function bindScrollExit(el, deps = {}) {
  const win = deps.win ?? window
  const raf = deps.raf ?? ((cb) => win.requestAnimationFrame(cb))
  const caf = deps.caf ?? ((id) => win.cancelAnimationFrame(id))
  const IO = 'IO' in deps ? deps.IO : win.IntersectionObserver
  let frameId = 0
  let written = ''
  let listening = false

  const write = () => {
    frameId = 0
    const { top, height } = el.getBoundingClientRect()
    const value = exitProgress(top, height).toFixed(PROGRESS_DIGITS)
    if (value === written) return
    written = value
    el.style.setProperty(EXIT_VAR, value)
  }
  const schedule = () => {
    if (!frameId) frameId = raf(write)
  }
  const listen = (on) => {
    if (on === listening) return
    listening = on
    const method = on ? 'addEventListener' : 'removeEventListener'
    win[method]('scroll', schedule, LISTEN_OPTS)
    win[method]('resize', schedule, LISTEN_OPTS)
  }
  const onVisibility = (visible) => {
    listen(visible)
    schedule() // giriş: güncel konum; çıkış: son konum (uç değer 0 ya da 1)
  }

  let io = null
  if (typeof IO === 'function') {
    io = new IO((entries) => {
      const last = entries[entries.length - 1]
      if (last) onVisibility(last.isIntersecting)
    })
    io.observe(el)
  } else {
    listen(true)
  }
  schedule() // ilk yazım (sayfa kaydırılmış açılabilir: hash, geri yükleme)

  return () => {
    io?.disconnect()
    listen(false)
    if (frameId) caf(frameId)
    frameId = 0
    el.style.removeProperty(EXIT_VAR)
  }
}
