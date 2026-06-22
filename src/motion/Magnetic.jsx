import { useEffect, useRef } from 'react'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.js'

/** İmleç-çekimi göründüğü viewport eşiği (px) — bunun altında devre dışı. */
const COARSE_QUERY = '(pointer: coarse)'

/** Kaba işaretçi (dokunmatik) anlık kontrol — hover yoksa çekim anlamsız. */
function isCoarsePointerNow() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(COARSE_QUERY).matches
}

/**
 * Tek çocuğunu imlece doğru "mıknatıs gibi" çeken sarmalayıcı. Hover'da
 * pointermove ile merkeze göre ofset * strength kadar `transform` uygular;
 * pointerleave'de kısa CSS transition ile 0,0'a yumuşak döner.
 *
 * GATING: reduced-motion VEYA kaba (dokunmatik) işaretçide hiçbir şey yapmaz —
 * çocuk değişmeden render edilir. onClick/odak/klavye'ye karışmaz (yalnız
 * transform sürer, pointer-events'e dokunmaz). Unmount'ta dinleyiciler temizlenir.
 *
 * @param {{ strength?: number, children: import('react').ReactNode }} props
 */
export default function Magnetic({ strength = 0.4, children }) {
  const reduced = usePrefersReducedMotion()
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // Canlı RM kontrolü hook'tan; kaba işaretçi anlık (hover yoksa çekim yok).
    if (reduced || isCoarsePointerNow()) return

    let frame = 0

    const apply = (x, y) => {
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`
    }

    const onPointerMove = (e) => {
      if (frame) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect()
        const offsetX = e.clientX - (rect.left + rect.width / 2)
        const offsetY = e.clientY - (rect.top + rect.height / 2)
        // Takip anında (transition yok) — keskin his.
        el.style.transition = 'none'
        apply(offsetX * strength, offsetY * strength)
      })
    }

    const onPointerLeave = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      // Geri dönüş yumuşak — proje yay easing'i.
      el.style.transition =
        'transform var(--dur, 340ms) var(--ease-spring, ease-out)'
      apply(0, 0)
    }

    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerleave', onPointerLeave)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerleave', onPointerLeave)
      // Sürdüğümüz inline stilleri geri al — başka katmanı kirletme.
      el.style.transform = ''
      el.style.transition = ''
    }
  }, [reduced, strength])

  // RM'de saf geçiş: sarmalayıcı yok, çocuk doğrudan render edilir.
  // (Kaba işaretçi sarmalayıcıyı bozmaz — yalnız effect hiç dinleyici bağlamaz,
  //  böylece transform asla sürülmez; layout ek bir span'la stabil kalır.)
  if (reduced) {
    return children
  }

  return (
    <span ref={ref} className="magnetic" style={{ display: 'inline-flex' }}>
      {children}
    </span>
  )
}
