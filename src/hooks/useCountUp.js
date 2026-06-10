import { useEffect, useRef, useState } from 'react'
import {
  usePrefersReducedMotion,
  prefersReducedMotionNow,
} from './usePrefersReducedMotion.js'

/** IntersectionObserver yoksa veya reduced-motion ise sayım yapılmaz (anında hedef). */
function startsVisible() {
  if (typeof window === 'undefined') return true
  if (typeof IntersectionObserver === 'undefined') return true
  return prefersReducedMotionNow()
}

/**
 * Gerçek bir tam sayıyı, eleman görünür alana girince 0→hedef sayar (dürüst
 * reveal). Ara değerler yalnız sunum; tam olarak gerçek değere oturur, hiçbir
 * şey uydurulmaz. reduced-motion (CANLI izlenir) / IO yok / SSR / hedef=0 →
 * anında hedef. useInView ile aynı sözleşme (ref + değer).
 * @param {number} target
 * @param {{durationMs?: number}} [opts]
 * @returns {[import('react').RefObject<HTMLElement>, number]}
 */
export function useCountUp(target, { durationMs = 620 } = {}) {
  const ref = useRef(null)
  const reduced = usePrefersReducedMotion()
  const [shown, setShown] = useState(() =>
    startsVisible() || target === 0 ? target : 0,
  )

  useEffect(() => {
    // reduced-motion / IO yok / hedef 0: animasyon kurulmaz (dönüşte türetilir).
    if (reduced || startsVisible() || target === 0) return
    const el = ref.current
    if (!el) return

    let raf = 0
    let t0 = 0
    const tick = (now) => {
      if (!t0) t0 = now
      const progress = Math.min(1, (now - t0) / durationMs)
      const eased = 1 - Math.pow(1 - progress, 3) // ease-out-cubic (--ease-out-expo hissi)
      const value = Math.round(target * eased)
      setShown((prev) => (prev === value ? prev : value))
      if (progress < 1) raf = requestAnimationFrame(tick)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect()
          raf = requestAnimationFrame(tick)
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    )
    observer.observe(el)
    return () => {
      observer.disconnect()
      if (raf) cancelAnimationFrame(raf)
    }
  }, [target, durationMs, reduced])

  // RM açıkken her zaman gerçek hedef gösterilir (ara değer sunulmaz).
  return [ref, reduced ? target : shown]
}
