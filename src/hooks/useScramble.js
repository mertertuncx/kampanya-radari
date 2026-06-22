import { useEffect, useRef, useState } from 'react'
import {
  usePrefersReducedMotion,
  prefersReducedMotionNow,
} from './usePrefersReducedMotion.js'

/** IntersectionObserver yoksa veya reduced-motion ise scramble yapılmaz (anında hedef). */
function startsVisible() {
  if (typeof window === 'undefined') return true
  if (typeof IntersectionObserver === 'undefined') return true
  return prefersReducedMotionNow()
}

/** Tek rastgele rakam (0-9) — kilitlenmemiş haneler bununla titrer. */
function randomDigit() {
  return String(Math.floor(Math.random() * 10))
}

/**
 * Hedefin rakamlarını soldan sağa İLERLEYEREK kilitler; henüz kilitlenmemiş
 * haneler rastgele titrer. progress=1'de tam olarak gerçek hedef string'i döner
 * (dürüst — yanlış son değer asla gösterilmez). Sabit hane sayısı (tabular-dostu).
 * @param {string} digits
 * @param {number} progress 0..1
 * @returns {string}
 */
function scrambleString(digits, progress) {
  const len = digits.length
  const locked = Math.floor(progress * len)
  let out = ''
  for (let i = 0; i < len; i += 1) {
    out += i < locked ? digits[i] : randomDigit()
  }
  return out
}

/**
 * Gerçek bir tam sayıyı, eleman görünür alana girince hızlı rakam-karıştırma ile
 * gösterip soldan sağa gerçek rakamlara KİLİTLER ve tam hedefte oturur (dürüst
 * reveal; ara değerler yalnız sunum, hiçbir şey uydurulmaz). reduced-motion (CANLI
 * izlenir) / IO yok / SSR / hedef=0 → anında hedef. useCountUp ile aynı sözleşme
 * (ref + gösterilen string).
 * @param {number} target
 * @param {{durationMs?: number}} [opts]
 * @returns {[import('react').RefObject<HTMLElement>, string]}
 */
export function useScramble(target, { durationMs = 1150 } = {}) {
  const ref = useRef(null)
  const reduced = usePrefersReducedMotion()
  const targetStr = String(target)
  const [shown, setShown] = useState(() =>
    startsVisible() || target === 0 ? targetStr : scrambleString(targetStr, 0),
  )

  useEffect(() => {
    // reduced-motion / IO yok / hedef 0: animasyon kurulmaz (dönüşte türetilir).
    if (reduced || startsVisible() || target === 0) return
    const el = ref.current
    if (!el) return

    const digits = String(target)
    let raf = 0
    let t0 = 0
    const tick = (now) => {
      if (!t0) t0 = now
      const progress = Math.min(1, (now - t0) / durationMs)
      if (progress >= 1) {
        // Dürüst son durum: tam gerçek string.
        setShown((prev) => (prev === digits ? prev : digits))
        return
      }
      setShown(scrambleString(digits, progress))
      raf = requestAnimationFrame(tick)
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
  return [ref, reduced ? targetStr : shown]
}
