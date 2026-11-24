import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion.js'
import ErrorBoundary from '../ErrorBoundary.jsx'
// Ortak, bellekli yoklama (deneme bağlamını bırakır) — Kampanya Evreni ile aynı kaynak.
import { animates3D, webglSupported, webglTier } from '../cosmos/webgl-support.js'

const AuroraField = lazy(() => import('./AuroraField.jsx'))

/**
 * Hero aurora arka planı: KALICI CSS poster (LCP/fallback) + üstüne KOŞULLU
 * lazy WebGL canvas. Canvas yalnız (reduced-motion DEĞİL + WebGL var + hero
 * viewport'a yakın) ise mount edilir; mount, ilk boyamayı (LCP/TBT) geçsin diye
 * requestIdleCallback ile ertelenir. Hata olursa ErrorBoundary poster'a düşer.
 * Yazılım rasterleştiricide (SwiftShader/WARP/llvmpipe) canvas yine kurulur ama
 * sürekli döngü yok: ilk kare (animasyonlu yolun ilk karesiyle aynı) çizilip
 * park eder, yalnız boyut/DPR değişiminde yeniden çizer (webgl-support.js).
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
            <AuroraField
              intensity={intensity}
              animate={animates3D({ reduced, tier: webglTier() })}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  )
}
