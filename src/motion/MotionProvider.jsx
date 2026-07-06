import { useCallback, useEffect, useRef } from 'react'
import { LazyMotion, domAnimation } from 'motion/react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.js'
import { MotionContext } from './motion-context.js'

gsap.registerPlugin(ScrollTrigger)

// scroll-padding-top (base.css) ile aynı pay: sticky header + nefes.
const SCROLL_OFFSET = -100

/**
 * Uygulama-kökü motion bağlamı. reduced-motion DEĞİLSE: Lenis (autoRaf KAPALI)
 * + TEK gsap.ticker RAF döngüsü (çift döngü yok) + ScrollTrigger.update; lenis
 * scroll'u sahiplenir (html scroll-behavior auto). reduced-motion'da Lenis HİÇ
 * kurulmaz. StrictMode çift-mount'a karşı tam idempotent teardown.
 *
 * LazyMotion(domAnimation, strict): statik feature paketi — Suspense/async sınır
 * YOK, yani App'in senkron filtre (flushSync + View Transitions) sözleşmesi bozulmaz.
 */
export default function MotionProvider({ children }) {
  const reduced = usePrefersReducedMotion()
  const lenisRef = useRef(null)

  useEffect(() => {
    if (reduced) return // reduced-motion: smooth scroll hiç kurulmaz

    const lenis = new Lenis({ autoRaf: false, lerp: 0.1 })
    lenisRef.current = lenis

    // Lenis scroll'unda ScrollTrigger'ı güncelle (scrub/pin Lenis'i izlesin).
    const onScroll = () => ScrollTrigger.update()
    lenis.on('scroll', onScroll)

    // Lenis'i KENDİ RAF'ı yerine yalnız gsap.ticker'dan sür (tek döngü).
    const tick = (time) => lenis.raf(time * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)

    // Lenis scroll'u sahiplenirken native smooth ile çift-animasyon olmasın.
    const root = document.documentElement
    const prevBehavior = root.style.scrollBehavior
    root.style.scrollBehavior = 'auto'

    return () => {
      gsap.ticker.remove(tick)
      lenis.off('scroll', onScroll)
      lenis.destroy()
      lenisRef.current = null
      root.style.scrollBehavior = prevBehavior
      ScrollTrigger.getAll().forEach((t) => t.kill())
    }
  }, [reduced])

  // Programatik kaydırma: Lenis aktifse onun üzerinden (virtual scroll'la
  // çakışmasın); değilse native (scroll-padding-top devrede).
  const scrollToId = useCallback((id, offset = SCROLL_OFFSET) => {
    if (typeof document === 'undefined') return
    const lenis = lenisRef.current
    if (lenis) {
      lenis.scrollTo(`#${id}`, { offset })
    } else {
      // Native yol: scroll-margin-top ile sticky başlık/araç çubuğu payını uygula
      // (Lenis offset'inin eşdeğeri; offset negatif → margin pozitif).
      const el = document.getElementById(id)
      if (!el) return
      el.style.scrollMarginTop = `${Math.max(0, -offset)}px`
      el.scrollIntoView({ block: 'start' })
    }
  }, [])

  return (
    <MotionContext.Provider value={{ reduced, lenis: lenisRef, scrollToId }}>
      <LazyMotion features={domAnimation} strict>
        {children}
      </LazyMotion>
    </MotionContext.Provider>
  )
}
