import { useEffect, useRef, useState } from 'react'
import './Header.css'

export default function Header({ isSampleData }) {
  const [scrolled, setScrolled] = useState(false)
  const headerRef = useRef(null)

  useEffect(() => {
    const el = headerRef.current
    let raf = 0
    const update = () => {
      raf = 0
      const y = window.scrollY
      setScrolled(y > 8)
      // Okuma ilerlemesi — DÜRÜST: yalnız sayfa kaydırma konumu, veri değil.
      // 0..1; CLS yok (yalnız scaleX custom property; düzen etkilenmez).
      const doc = document.documentElement
      const max = doc.scrollHeight - doc.clientHeight
      const progress = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0
      if (el) el.style.setProperty('--scroll-progress', String(progress))
    }
    const onScroll = () => {
      if (raf) return
      raf = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <header className="site-header" data-scrolled={scrolled} ref={headerRef}>
      <span className="site-header__progress" aria-hidden="true" />
      <div className="container site-header__inner">
        <a className="wordmark" href="/" aria-label="Kampanya Radarı ana sayfa">
          <span className="wordmark__mark" aria-hidden="true" />
          <span className="wordmark__text">
            Kampanya<span className="wordmark__accent">Radarı</span>
          </span>
        </a>

        <span
          className="site-header__status"
          data-sample={isSampleData}
          title={isSampleData ? 'Örnek veri gösteriliyor' : 'Canlı derlenen veri'}
        >
          <span className="site-header__status-dot" aria-hidden="true" />
          {isSampleData ? 'Örnek veri' : 'Canlı'}
        </span>

        <p className="site-header__tag eyebrow">BES · Hayat Sigortası</p>
      </div>
    </header>
  )
}
