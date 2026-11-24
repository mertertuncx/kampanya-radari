import { useLayoutEffect } from 'react'
import { useMotion } from './motion-context.js'

// Bölüm başlıkları — data-reveal panellerinin DIŞINDA olanlar (çakışma yok):
// bunlar kaydırınca kinetik yükselir. (Overview head'i panel İÇİNDE olduğundan
// dahil değil — onu CSS reveal zaten taşıyor.)
const HEAD_SELECTOR = [
  '.cosmos-band__head',
  '.coverage__head',
  '.partners__head',
  '.pulse__kickrow',
].join(',')

// Başlık görünüm altından %14 içeri girince oynar (eski ScrollTrigger 'top 86%').
const REVEAL_ROOT_MARGIN = '0px 0px -14% 0px'
// YALNIZ opacity + transform: visibility'ye dokunulmaz → başlık, lede ve Sosyal
// bayatlık tarihi kaydırılmadan önce de erişilebilirlik ağacında kalır.
const REVEAL_KEYFRAMES = [
  { opacity: 0, transform: 'translateY(46px)' },
  { opacity: 1, transform: 'translateY(0)' },
]
// power3.out eşdeğeri; fill 'backwards' → bitince etki tamamen kalkar (doğal stil).
const REVEAL_TIMING = {
  duration: 900,
  easing: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
  fill: 'backwards',
}

/**
 * Scroll-sinema orkestratörü (görünmez). reduced-motion DEĞİLSE bölüm
 * başlıklarını görünüme girince kinetik yükseltir. Konumlar ÖNCEDEN ÖLÇÜLMEZ:
 * IntersectionObserver canlı kesişimle tetikler → filtre/arama/arşiv açma
 * sayfa yüksekliğini değiştirse de başlık ekrana girdiği anda görünür (eski
 * ScrollTrigger tetikleri bayatlayıp başlığı ekranda gizli tutuyordu).
 * Web Animations API (kütüphanesiz); layout effect → ilk boyamadan önce kurulur
 * (üstteki başlıkta görünür-gizlen-belir titremesi yok). RM'de hiç kurulmaz;
 * temizlikte animasyonlar iptal edilir (her şey doğal/görünür).
 */
export default function ScrollCinema() {
  const { reduced } = useMotion()

  useLayoutEffect(() => {
    if (reduced || typeof IntersectionObserver === 'undefined') return undefined
    const heads = [...document.querySelectorAll(HEAD_SELECTOR)].filter(
      (el) => typeof el.animate === 'function',
    )
    const reveals = new Map(
      heads.map((el) => {
        const anim = el.animate(REVEAL_KEYFRAMES, REVEAL_TIMING)
        anim.pause() // ilk kareyi (gizli) tut; görünüme girince oynar
        return [el, anim]
      }),
    )
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          io.unobserve(entry.target)
          reveals.get(entry.target)?.play()
        })
      },
      { rootMargin: REVEAL_ROOT_MARGIN },
    )
    heads.forEach((el) => io.observe(el))
    return () => {
      io.disconnect()
      reveals.forEach((anim) => anim.cancel())
    }
  }, [reduced])

  return null
}
