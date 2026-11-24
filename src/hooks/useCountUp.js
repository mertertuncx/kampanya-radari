import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { usePrefersReducedMotion, startsVisible } from './usePrefersReducedMotion.js'

const REVEAL_MARGIN = '0px 0px -10% 0px'
const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3) // --ease-out-expo hissi

/**
 * Gerçek bir tam sayıyı, eleman görünür alana girince 0→hedef sayar (dürüst
 * reveal). Ara değerler yalnız sunum; tam olarak gerçek değere oturur, hiçbir
 * şey uydurulmaz. Reveal'dan SONRA hedef değişirse (canlı/render-anı değerler)
 * mevcut değerden yeni hedefe kısa sayım yapar. reduced-motion (CANLI izlenir) /
 * IO yok / SSR / hedef=0 → anında hedef. Yazdırmadan önce (beforeprint) hiç
 * görünmemiş sayaç da gerçek değere oturur. useInView ile aynı sözleşme.
 * @param {number} target
 * @param {{durationMs?: number}} [opts]
 * @returns {[import('react').RefObject<HTMLElement>, number]}
 */
export function useCountUp(target, { durationMs = 620 } = {}) {
  const ref = useRef(null)
  const reduced = usePrefersReducedMotion()
  const instant = reduced || startsVisible() || target === 0
  const [shown, setShown] = useState(() => (startsVisible() || target === 0 ? target : 0))
  const display = instant ? target : shown
  // Son GÖSTERİLEN değer → sonraki sayımın başlangıcı (commit sonrası senkron).
  const shownRef = useRef(display)
  const revealedRef = useRef(false)
  useEffect(() => {
    shownRef.current = display
  })

  useEffect(() => {
    if (instant) return undefined
    const el = ref.current
    if (!el) return undefined
    let raf = 0
    let io = null
    const animate = () => {
      const from = shownRef.current
      if (from === target) return
      let t0 = 0
      const tick = (now) => {
        if (!t0) t0 = now
        const progress = Math.min(1, (now - t0) / durationMs)
        const value = Math.round(from + (target - from) * easeOutCubic(progress))
        setShown((prev) => (prev === value ? prev : value))
        if (progress < 1) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    // Yazdırma anlık görüntüsü React'in sonraki karesini beklemez → senkron oturt.
    const onPrint = () => {
      if (io) io.disconnect()
      cancelAnimationFrame(raf)
      revealedRef.current = true
      flushSync(() => setShown(target))
    }
    window.addEventListener('beforeprint', onPrint)
    if (revealedRef.current) {
      animate() // reveal sonrası hedef değişimi: mevcut değerden yeni hedefe
    } else {
      io = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return
          io.disconnect()
          revealedRef.current = true
          animate()
        },
        { rootMargin: REVEAL_MARGIN },
      )
      io.observe(el)
    }
    return () => {
      window.removeEventListener('beforeprint', onPrint)
      if (io) io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [target, durationMs, instant])

  // RM açıkken her zaman gerçek hedef gösterilir (ara değer sunulmaz).
  return [ref, display]
}
