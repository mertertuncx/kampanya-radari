import { useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion, startsVisible } from './usePrefersReducedMotion.js'

/**
 * Eleman görünür alana ilk girdiğinde `true` döndürür (tek seferlik).
 * Reduced-motion CANLI izlenir: tercih oturum içinde açılırsa bekleyen
 * reveal'lar anında görünür olur (animasyonu base.css zaten söndürür).
 * Klavye odağı elemanın içine düşerse de ANINDA açılır (IO'yu beklemez) —
 * odaklanan içerik saydam kalmasın (focus-reveal.css giriş animasyonunu keser).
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
    const onFocusIn = () => setInView(true)
    el.addEventListener('focusin', onFocusIn)
    return () => {
      observer.disconnect()
      el.removeEventListener('focusin', onFocusIn)
    }
  }, [inView, reduced, rootMargin])

  // RM açıldığı an bekleyen tüm reveal'lar (setState'siz) anında görünür olur.
  return [ref, inView || reduced]
}
