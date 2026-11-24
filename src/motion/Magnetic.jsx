import { useEffect, useRef } from 'react'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.js'
import { isCoarsePointerNow } from '../lib/pointer.js'
import { magneticOffset } from './magnetic-math.js'

/** Öğenin şu an hesaplanmış translate'i (CSS geçişi sürerken ara değer dahil). */
function currentTranslate(el) {
  const { transform } = getComputedStyle(el)
  if (!transform || transform === 'none') return { x: 0, y: 0 }
  const m = new DOMMatrixReadOnly(transform)
  return { x: m.m41, y: m.m42 }
}

/**
 * Tek çocuğunu imlece doğru "mıknatıs gibi" çeken sarmalayıcı. Hover'da
 * pointermove ile merkeze göre ofset * strength kadar `transform` uygular;
 * pointerleave'de kısa CSS transition ile 0,0'a yumuşak döner.
 *
 * GATING: reduced-motion VEYA kaba (dokunmatik) işaretçide hiçbir şey yapmaz —
 * sarmalayıcı KALIR, yalnız efekt bağlanmaz. (Eskiden RM'de sarmalayıcı
 * kalkıyordu → RM aç/kapa çocuğu yeniden mount edip odağı düşürüyordu.)
 * onClick/odak/klavye'ye karışmaz (yalnız transform sürer, pointer-events'e
 * dokunmaz). Unmount'ta dinleyiciler + inline stiller temizlenir.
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
        const pull = magneticOffset(
          { x: e.clientX, y: e.clientY },
          el.getBoundingClientRect(),
          currentTranslate(el),
          strength,
        )
        // Takip anında (transition yok) — keskin his.
        el.style.transition = 'none'
        apply(pull.x, pull.y)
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

  // Sarmalayıcı HER ZAMAN aynı (RM/kaba işaretçide effect dinleyici bağlamaz →
  // transform asla sürülmez); ağaç kararlı → RM değişimi odağı düşürmez.
  return (
    <span ref={ref} className="magnetic" style={{ display: 'inline-flex' }}>
      {children}
    </span>
  )
}
