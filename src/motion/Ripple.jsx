import { useEffect, useRef } from 'react'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.js'
import './ripple.css'

/** Ripple ömrü (ms) — CSS keyframe süresiyle eşleşmeli (temizlik için). */
const RIPPLE_MS = 620

/**
 * Tek çocuğunu (genelde bir buton) saran görsel ripple sarmalayıcı. pointerdown'da
 * tıklama noktasında büyüyüp-solan dairesel bir eleman doğurur, sonra DOM'dan
 * temizlenir. Dalgalar ayrı bir `.ripple__clip` katmanına basılır: o katman
 * `overflow:hidden` + `border-radius:inherit` ile çocuğun şekline kırpar (her
 * şekildeki butonda çalışır) AMA çocuğun KENDİ dış box-shadow'unu (örn. aktif
 * çip hâlesi) kırpmaz — sarmalayıcının kendisinde overflow yoktur.
 *
 * Çocuğun onClick/odak/disabled davranışına KARIŞMAZ: hem sarmalayıcı hem klip
 * katmanı görsel; dalga ve klip `pointer-events:none`, sarmalayıcı işaretçiyi
 * yutmaz (pointerdown yalnız dinlenir, varsayılan akış child'a iner).
 *
 * GATING: reduced-motion (CANLI izlenir) → sarmalayıcı KALIR, yalnız dalga
 * doğmaz (eskiden sarmalayıcı kalkıyordu → RM aç/kapa çocuğu yeniden mount edip
 * odağı düşürüyordu). Unmount'ta açık ripple node'ları timeout ile temizlenir.
 *
 * @param {{ children: import('react').ReactNode }} props
 */
export default function Ripple({ children }) {
  const reduced = usePrefersReducedMotion()
  const hostRef = useRef(null)
  const clipRef = useRef(null)
  const timersRef = useRef(new Set())

  // Unmount'ta bekleyen ripple temizlik timer'larını iptal et (orphan callback yok).
  useEffect(() => {
    const timers = timersRef.current
    return () => {
      timers.forEach((t) => window.clearTimeout(t))
      timers.clear()
    }
  }, [])

  const onPointerDown = (e) => {
    if (reduced) return // RM: dalga yok (ripple.css'te de çift güvenlik)
    const host = hostRef.current
    const clip = clipRef.current
    if (!host || !clip) return
    const rect = host.getBoundingClientRect()
    // Dairenin tıklama noktasını kaplaması için en uzak köşeye olan mesafe = yarıçap.
    const size = Math.max(rect.width, rect.height) * 2
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    const ripple = document.createElement('span')
    ripple.className = 'ripple__wave'
    ripple.style.width = `${size}px`
    ripple.style.height = `${size}px`
    ripple.style.left = `${x - size / 2}px`
    ripple.style.top = `${y - size / 2}px`
    clip.appendChild(ripple)

    const timer = window.setTimeout(() => {
      ripple.remove()
      timersRef.current.delete(timer)
    }, RIPPLE_MS)
    timersRef.current.add(timer)
  }

  return (
    <span ref={hostRef} className="ripple" onPointerDown={onPointerDown}>
      {children}
      <span ref={clipRef} className="ripple__clip" aria-hidden="true" />
    </span>
  )
}
