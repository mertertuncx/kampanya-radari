import { useEffect } from 'react'
import { prefersReducedMotionNow } from '../../hooks/usePrefersReducedMotion.js'
import { onWebFontsChange } from '../../lib/fonts.js'

/**
 * Sayfa düzeyi kaydırma — yalnız tarayıcının KENDİ kaydırması (smooth-scroll
 * kütüphanesi yok). Yapışkan krom payı CSS'tedir: base.css odaklanabilir öğelere
 * ve kaydırma hedeflerine `scroll-margin-top` verir; değerleri buradaki
 * useStickyChromeVars canlı ölçer. Hash çapaları ve geri/ileri konum geri
 * yüklemesi tarayıcıya bırakılır.
 */

const HEADER_SELECTOR = '.site-header'
const TOOLBAR_ID = 'filtreler'
const HEADER_FALLBACK_PX = 60
const CHROME_VARS = ['--sticky-header-h', '--sticky-toolbar-h']

const heightOf = (el) => (el ? el.getBoundingClientRect().height : 0)
const isSticky = (el) => Boolean(el) && getComputedStyle(el).position === 'sticky'

/**
 * html'e satır içi: --sticky-header-h, --sticky-toolbar-h (yapışkan değilse 0).
 * Senkron ölçer — kaydırmadan hemen önce de çağrılır
 * (filtre değişimi çubuğu büyütebilir; ResizeObserver bunu ancak sonra görür).
 */
function writeStickyChromeVars() {
  const root = document.documentElement
  const header = document.querySelector(HEADER_SELECTOR)
  const toolbar = document.getElementById(TOOLBAR_ID)
  const headerH = Math.round(header ? heightOf(header) : HEADER_FALLBACK_PX)
  const toolbarH = Math.round(isSticky(toolbar) ? heightOf(toolbar) : 0)
  root.style.setProperty('--sticky-header-h', `${headerH}px`)
  root.style.setProperty('--sticky-toolbar-h', `${toolbarH}px`)
}

/** Yapışkan krom değişkenlerini canlı tutar (panel aç/kapa, kırılım, token şeridi). */
export function useStickyChromeVars() {
  useEffect(() => {
    writeStickyChromeVars()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(writeStickyChromeVars)
    for (const el of [document.querySelector(HEADER_SELECTOR), document.getElementById(TOOLBAR_ID)]) {
      if (el) ro.observe(el)
    }
    // Kırılımda sticky ↔ statik değişebilir (boyut aynı kalsa da) → yeniden yaz.
    window.addEventListener('resize', writeStickyChromeVars)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', writeStickyChromeVars)
      const root = document.documentElement
      for (const name of CHROME_VARS) root.style.removeProperty(name)
    }
  }, [])
}

/**
 * `id`li öğeye kaydırır (payı CSS scroll-margin-top verir). Hareket azaltılmışsa
 * anında, değilse tarayıcının yumuşak kaydırması.
 * @param {string} id
 * @returns {HTMLElement|null} hedef (yoksa null)
 */
export function scrollToId(id) {
  const el = document.getElementById(id)
  if (!el) return null
  writeStickyChromeVars()
  el.scrollIntoView({ block: 'start', behavior: prefersReducedMotionNow() ? 'auto' : 'smooth' })
  return el
}

/**
 * Sonuca kaydırır ve klavye odağını hedef başlığa taşır (preventScroll: kaydırmayı
 * yukarıdaki çağrı yönetir). Tab sıradaki odağı güncel konumdan seçer.
 * @param {string} targetId kaydırma hedefi
 * @param {string} focusId odaklanacak öğe (tabIndex=-1 olmalı)
 */
export function revealAndFocus(targetId, focusId) {
  scrollToId(targetId)
  document.getElementById(focusId)?.focus({ preventScroll: true })
}

/** Tarayıcının kaydırma konumunu GERİ YÜKLEDİĞİ gezinme mi (yenileme / geri-ileri)?
 *  Izgara bu gezinmelerde ertelenmeden çizilir ki geri yüklenen konum tutsun. */
export function isRestoredNavigation() {
  const [nav] = performance.getEntriesByType?.('navigation') ?? []
  return nav?.type === 'reload' || nav?.type === 'back_forward'
}

const HASH_ID = /^[A-Za-z][\w-]*$/

/**
 * Soğuk yüklemede `/#resmi` gibi çapaya iner. Tarayıcının kendi çapa kaydırması
 * SPA'da hedef henüz çizilmeden koşar; burada çizimden sonra bir kez, sonra
 * `load`'da ve her web fontu stylesheet/yüz durumu değişiminde (font takası
 * yerleşimi kaydırır; document.fonts.ready stylesheet'ten ÖNCE çözülebilir) yeniden hizalanır. Kullanıcı
 * bu arada kendisi kaydırırsa (tekerlek/dokunuş/tuş) yeniden hizalama yapılmaz.
 * Yenileme / geri-ileri gezinmede tarayıcının konum geri yüklemesine dokunulmaz.
 */
export function useInitialHashScroll() {
  useEffect(() => {
    // Çözme yok: HASH_ID yalnız ASCII kimlik kabul eder; bozuk %-dizisi URIError atmasın.
    const id = window.location.hash.slice(1)
    if (!HASH_ID.test(id) || isRestoredNavigation()) return undefined
    let userMoved = false
    const onUser = () => {
      userMoved = true
    }
    const align = () => {
      if (!userMoved) document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
    const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown']
    for (const type of inputs) window.addEventListener(type, onUser, { passive: true, once: true })
    align()
    if (document.readyState !== 'complete') window.addEventListener('load', align, { once: true })
    const stopFonts = onWebFontsChange(align)
    return () => {
      userMoved = true
      stopFonts()
      window.removeEventListener('load', align)
      for (const type of inputs) window.removeEventListener(type, onUser)
    }
  }, [])
}
