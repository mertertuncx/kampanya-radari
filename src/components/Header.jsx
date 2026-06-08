import { useEffect, useState } from 'react'
import './Header.css'

export default function Header({ isSampleData }) {
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className="site-header" data-scrolled={scrolled}>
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
