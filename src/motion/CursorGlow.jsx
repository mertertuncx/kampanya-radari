import { useEffect, useRef } from 'react'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.js'
import './cursor-glow.css'

const COARSE_QUERY = '(pointer: coarse)'

function isCoarsePointerNow() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(COARSE_QUERY).matches
}

/**
 * İmleci izleyen yumuşak radyal aurora ışığı (sayfa geneli). Fixed + pointer
 * geçirgen; konum rAF-kısıtlı pointermove ile CSS değişkenlerine yazılır
 * (--cursor-x/--cursor-y) — her harekette setState YOK (perf). İlk harekette
 * yumuşak belirir. reduced-motion VEYA kaba (dokunmatik) işaretçide hiç render
 * edilmez. aria-hidden ve tıklamayı engellemez.
 */
export default function CursorGlow() {
  const reduced = usePrefersReducedMotion()
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reduced || isCoarsePointerNow()) return

    let frame = 0
    let visible = false

    const onPointerMove = (e) => {
      const { clientX, clientY } = e
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        el.style.setProperty('--cursor-x', `${clientX}px`)
        el.style.setProperty('--cursor-y', `${clientY}px`)
        if (!visible) {
          visible = true
          el.dataset.visible = 'true'
        }
      })
    }

    const onPointerLeave = () => {
      visible = false
      el.dataset.visible = 'false'
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('pointerleave', onPointerLeave)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerleave', onPointerLeave)
    }
  }, [reduced])

  if (reduced || isCoarsePointerNow()) return null

  return <div ref={ref} className="cursor-glow" aria-hidden="true" />
}
