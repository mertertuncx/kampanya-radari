import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion.js'
import ErrorBoundary from '../ErrorBoundary.jsx'

const AuroraField = lazy(() => import('./AuroraField.jsx'))

function webglSupported() {
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    )
  } catch {
    return false
  }
}

/**
 * Hero aurora arka planı: KALICI CSS poster (LCP/fallback) + üstüne KOŞULLU
 * lazy WebGL canvas. Canvas yalnız (reduced-motion DEĞİL + WebGL var + hero
 * viewport'a yakın) ise mount edilir; mount, ilk boyamayı (LCP/TBT) geçsin diye
 * requestIdleCallback ile ertelenir. Hata olursa ErrorBoundary poster'a düşer.
 *
 * Poster'ın görsel stili Masthead.css `.masthead__aurora` üzerindedir; bu
 * bileşen o sınıfı taşır ve canvas'ı çocuk olarak ekler.
 *
 * @param {{ intensity?: number }} props
 */
export default function AuroraBackdrop({ intensity = 0.6 }) {
  const reduced = usePrefersReducedMotion()
  const [show, setShow] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    // reduced/WebGL-yok/dar-ekran: gözlemci kurma. `show` zaten false başlar;
    // canvas render'ı ayrıca `!reduced` ile kapatılır (sync setState'e gerek yok).
    // Dar ekran (telefon): WebGL yerine CSS poster — düşük-güç cihazlarda perf
    // güvencesi (poster zaten zengin görünür).
    const smallScreen =
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 480px)').matches
    if (reduced || smallScreen || !webglSupported()) return
    const el = ref.current
    if (!el) return

    let idleId = 0
    const raf = window.requestIdleCallback || ((cb) => setTimeout(cb, 200))
    const cancel = window.cancelIdleCallback || clearTimeout

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect()
          idleId = raf(() => setShow(true))
        }
      },
      { rootMargin: '200px' },
    )
    io.observe(el)

    return () => {
      io.disconnect()
      if (idleId) cancel(idleId)
    }
  }, [reduced])

  return (
    <div className="masthead__aurora" aria-hidden="true" ref={ref}>
      {show && !reduced && (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <AuroraField intensity={intensity} />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  )
}
