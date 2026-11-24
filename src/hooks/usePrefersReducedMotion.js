const QUERY = '(prefers-reduced-motion: reduce)'

/**
 * İşletim sisteminin "hareketi azalt" tercihi — anlık okuma (kaydırma davranışı
 * seçilirken kullanılır). Sayfada başka hareket yok; CSS geçişleri base.css'te
 * aynı medya sorgusuyla kapanır.
 * @returns {boolean}
 */
export function prefersReducedMotionNow() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(QUERY).matches)
}
