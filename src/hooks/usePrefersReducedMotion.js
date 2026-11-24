import { useSyncExternalStore } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

/**
 * Sayfa-içi hareket duraklatma sözleşmesi (WCAG 2.2.2): <html data-motion="off">.
 * Bir "Hareketi durdur" denetimi bu özniteliği koyar/kaldırır (setMotionPaused);
 * CSS `:root[data-motion='off']` ile, JS döngüleri (Lenis rAF sürücüsü, WebGL
 * render döngüleri, mikro-etkileşimler) bu hook üzerinden aynı anda durur.
 */
export const MOTION_ATTR = 'data-motion'
const MOTION_OFF = 'off'
const STORAGE_KEY = 'kr:motion'

/** Kullanıcı sayfa içinden hareketi durdurdu mu? (SSR'de false) */
function pausedInPage() {
  if (typeof document === 'undefined') return false
  return document.documentElement.getAttribute(MOTION_ATTR) === MOTION_OFF
}

/** Etkin tercih: işletim sistemi "azaltılmış hareket" YA DA sayfa-içi duraklatma. */
function effectivePref() {
  const osReduce =
    typeof window !== 'undefined' && Boolean(window.matchMedia?.(QUERY).matches)
  return osReduce || pausedInPage()
}

/**
 * Sayfa-içi duraklatmayı uygular + kalıcı kılar (sonraki ziyarette de geçerli).
 * @param {boolean} paused
 */
export function setMotionPaused(paused) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (paused) root.setAttribute(MOTION_ATTR, MOTION_OFF)
  else root.removeAttribute(MOTION_ATTR)
  try {
    if (paused) window.localStorage.setItem(STORAGE_KEY, MOTION_OFF)
    else window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Depolama kapalı (gizli mod/kota): duraklatma bu oturum için yine geçerli.
  }
}

/** Kayıtlı duraklatmayı İLK render'dan önce uygula (hareket bir kare bile oynamasın). */
function restoreStoredPause() {
  if (typeof document === 'undefined') return
  try {
    if (window.localStorage.getItem(STORAGE_KEY) === MOTION_OFF) {
      document.documentElement.setAttribute(MOTION_ATTR, MOTION_OFF)
    }
  } catch {
    // Depolama okunamıyor: varsayılan (hareket açık) kalır.
  }
}
restoreStoredPause()

/**
 * Etkin hareket tercihindeki değişimlere abone olur (OS sorgusu + data-motion
 * özniteliği). Dinleyiciler abone olma sırasıyla çağrılır.
 * @param {(reduced: boolean) => void} onChange
 * @returns {() => void} abonelikten çık
 */
export function subscribeReducedMotion(onChange) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const notify = () => onChange(effectivePref())
  const mql = window.matchMedia(QUERY)
  mql.addEventListener('change', notify)
  const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(notify)
  mo?.observe(document.documentElement, { attributes: true, attributeFilter: [MOTION_ATTR] })
  return () => {
    mql.removeEventListener('change', notify)
    mo?.disconnect()
  }
}

const subscribeStore = (onStoreChange) => subscribeReducedMotion(() => onStoreChange())
const serverSnapshot = () => false

/**
 * Hareket azaltılmalı mı — CANLI dinleyen tek doğruluk kaynağı: OS
 * prefers-reduced-motion YA DA sayfa-içi duraklatma (data-motion="off").
 * Tercih oturum sırasında değişirse de tepki verir.
 * @returns {boolean}
 */
export function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribeStore, effectivePref, serverSnapshot)
}

/**
 * Hook-dışı bağlamlar için anlık okuma (hook'ların useState başlangıcı gibi).
 * Canlı takip gerekiyorsa hook kullanılmalı.
 */
export function prefersReducedMotionNow() {
  return effectivePref()
}

/**
 * Reveal-tipi hook'lar (useInView / useCountUp / useScramble) için ortak başlangıç:
 * IntersectionObserver yoksa, SSR'de, veya reduced-motion ise eleman/hedef ANINDA
 * görünür/tam sayılır (animasyon atlanır). Tek kopya — önceden üç hook'ta aynen
 * tekrar ediyordu.
 * @returns {boolean}
 */
export function startsVisible() {
  if (typeof window === 'undefined') return true
  if (typeof IntersectionObserver === 'undefined') return true
  return prefersReducedMotionNow()
}
