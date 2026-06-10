import { useEffect, useRef, useState } from 'react'
import {
  usePrefersReducedMotion,
  prefersReducedMotionNow,
} from './usePrefersReducedMotion.js'

/** IntersectionObserver yoksa veya reduced-motion ise eleman anında görünür sayılır. */
function startsVisible() {
  if (typeof window === 'undefined') return true
  if (typeof IntersectionObserver === 'undefined') return true
  return prefersReducedMotionNow()
}

/**
 * Eleman görünür alana ilk girdiğinde `true` döndürür (tek seferlik).
 * Reduced-motion CANLI izlenir: tercih oturum içinde açılırsa bekleyen
 * reveal'lar anında görünür olur (animasyonu base.css zaten söndürür).
 * @param {string} [rootMargin]
 * @returns {[import('react').RefObject<HTMLElement>, boolean]}
 */
export function useInView(rootMargin = '0px 0px -12% 0px') {
  const ref = useRef(null)
  const [inView, setInView] = useState(startsVisible)
  const reduced = usePrefersReducedMotion()

  useEffect(() => {
    // reduced iken gözlemciye gerek yok — dönüş değeri zaten türetilir.
    if (inView || reduced) return
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true)
            observer.disconnect()
          }
        }
      },
      { rootMargin },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [inView, reduced, rootMargin])

  // RM açıldığı an bekleyen tüm reveal'lar (setState'siz) anında görünür olur.
  return [ref, inView || reduced]
}
