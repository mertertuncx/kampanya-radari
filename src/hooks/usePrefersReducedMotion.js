import { useEffect, useState } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

/** SSR/sorgu yokken güvenli ilk değer. */
function initialPref() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(QUERY).matches
}

/**
 * prefers-reduced-motion'ı CANLI dinleyen tek doğruluk kaynağı — kullanıcı
 * tercihi oturum sırasında değişirse de tepki verir (eski kopya
 * `startsVisible` yardımcıları yalnız mount anına bakıyordu).
 * @returns {boolean}
 */
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(initialPref)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mql = window.matchMedia(QUERY)
    const onChange = (e) => setReduced(e.matches)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  return reduced
}

/**
 * Hook-dışı bağlamlar için anlık okuma (hook'ların useState başlangıcı gibi).
 * Canlı takip gerekiyorsa hook kullanılmalı.
 */
export function prefersReducedMotionNow() {
  return initialPref()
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
