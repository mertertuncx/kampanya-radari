import { useEffect, useRef, useState } from 'react'
import './Header.css'

/**
 * Komuta çubuğu — radar glif wordmark'ı + statik canlı gösterge + sinyal
 * sayısı + okuma ilerlemesi hairline'ı. Nabız YOK (statik tik). Scroll
 * konumu --scroll-progress'i besler (yalnız sayfa konumu, veri değil).
 */
export default function Header({ isSampleData, signalCount = null }) {
  const [scrolled, setScrolled] = useState(false)
  const headerRef = useRef(null)

  useEffect(() => {
    const el = headerRef.current
    let raf = 0
    const update = () => {
      raf = 0
      const y = window.scrollY
      setScrolled(y > 2)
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
          <span className="wordmark__mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="9.5" className="wordmark__ring" />
              <circle cx="12" cy="12" r="5" className="wordmark__ring" />
              <path d="M12 12L20 7" className="wordmark__arm" />
              <circle cx="12" cy="12" r="1.6" className="wordmark__dot" />
            </svg>
          </span>
          <span className="wordmark__text">
            Kampanya<span className="wordmark__accent">Radarı</span>
          </span>
        </a>

        <span
          className="site-header__status mono"
          data-sample={isSampleData}
          title={isSampleData ? 'Örnek veri gösteriliyor' : 'Canlı derlenen veri'}
        >
          <span className="site-header__status-dot" aria-hidden="true" />
          {isSampleData ? 'ÖRNEK' : 'CANLI'}
        </span>

        <p className="site-header__tag mono">
          {signalCount != null ? `${signalCount} aktif sinyal` : 'BES · Hayat'}
        </p>
      </div>
    </header>
  )
}
