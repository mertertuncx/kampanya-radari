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
