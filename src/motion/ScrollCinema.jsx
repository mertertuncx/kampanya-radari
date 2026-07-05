import { useEffect } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useMotion } from './motion-context.js'

// Bölüm başlıkları — data-reveal panellerinin DIŞINDA olanlar (çakışma yok):
// bunlar kaydırınca kinetik yükselir. (Overview head'i panel İÇİNDE olduğundan
// dahil değil — onu CSS reveal zaten taşıyor.)
const HEAD_SELECTOR = [
  '.cosmos-band__head',
  '.intel__kicker',
  '.coverage__head',
  '.partners__head',
  '.pulse__kickrow',
].join(',')

/**
 * Scroll-sinema orkestratörü (görünmez). reduced-motion DEĞİLSE: bölüm
 * başlıklarını görünüme girince kinetik yükseltir + `[data-parallax]`
 * elemanlarına scrub parallax uygular. RM'de hiç kurulmaz (her şey doğal/statik).
 * gsap.context ile tüm ScrollTrigger'lar temizlikte revert edilir.
 */
export default function ScrollCinema() {
  const { reduced } = useMotion()

  useEffect(() => {
    if (reduced) return
    const ctx = gsap.context(() => {
      gsap.utils.toArray(HEAD_SELECTOR).forEach((el) => {
        gsap.from(el, {
          autoAlpha: 0,
          y: 46,
          duration: 0.9,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 86%',
            toggleActions: 'play none none none',
          },
        })
      })
      gsap.utils.toArray('[data-parallax]').forEach((el) => {
        const speed = parseFloat(el.dataset.parallax) || 0.15
        gsap.to(el, {
          yPercent: -speed * 100,
          ease: 'none',
          scrollTrigger: {
            trigger: el,
            start: 'top bottom',
            end: 'bottom top',
            scrub: true,
          },
        })
      })
    })
    // İçerik (lazy/font) yerleştikten sonra ölçümleri tazele
    const t = setTimeout(() => ScrollTrigger.refresh(), 200)
    return () => {
      clearTimeout(t)
      ctx.revert()
    }
  }, [reduced])

  return null
}
