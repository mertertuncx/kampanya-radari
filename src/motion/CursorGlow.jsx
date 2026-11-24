import { useEffect, useRef } from 'react'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.js'
import { isCoarsePointerNow } from '../lib/pointer.js'
import './cursor-glow.css'

/**
 * İmleci izleyen yumuşak radyal aurora ışığı (sayfa geneli, içeriğin ALTINDA).
 * Sabit boyutlu, statik degradeli katman; konum rAF-kısıtlı pointermove ile
 * yalnız transform olarak yazılır → compositor-only (eskiden background'daki
 * degrade her harekette tam ekran yeniden rasterleniyordu). Her harekette
 * setState YOK. İlk harekette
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
    // Katmanın yarı boyutu (CSS --glow-r): imleç = katman merkezi.
    const half = el.offsetWidth / 2

    const onPointerMove = (e) => {
      const { clientX, clientY } = e
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        el.style.transform = `translate3d(${clientX - half}px, ${clientY - half}px, 0)`
        if (!visible) {
          visible = true
          el.dataset.visible = 'true'
        }
      })
    }

    const hide = () => {
      visible = false
      el.dataset.visible = 'false'
    }
    // İmleç pencereden çıktı: relatedTarget=null olan mouseout güvenilir sinyaldir
    // (document 'pointerleave' tarayıcılar arası tutarlı ateşlenmiyordu).
    const onMouseOut = (e) => {
      if (!e.relatedTarget) hide()
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('mouseout', onMouseOut)
    window.addEventListener('blur', hide)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('mouseout', onMouseOut)
      window.removeEventListener('blur', hide)
    }
  }, [reduced])

  if (reduced || isCoarsePointerNow()) return null

  return <div ref={ref} className="cursor-glow" aria-hidden="true" />
}
