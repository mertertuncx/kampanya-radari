import { useEffect, useState } from 'react'
import { formatDate } from '../lib/campaigns.js'
import './Header.css'

/** Uzun sayfada yön bulma — bölüm çapaları (id'ler bileşenlerde sabit). */
const SECTIONS = [
  { href: '#kampanyalar', label: 'Kampanyalar' },
  { href: '#sirketler', label: 'Şirketler' },
  { href: '#nabiz', label: 'Sosyal nabız' },
  { href: '#resmi', label: 'Resmî veri' },
]

/** Brand mark: a black location tile with a yellow sweep — the radar drawn the
 *  way a terminal pictogram is cut (solid arcs, square ends). Decorative. */
function RadarMark() {
  return (
    <span className="wordmark__mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="24" height="24" focusable="false">
        <path
          fill="currentColor"
          d="M4 20V4a16 16 0 0 1 16 16H4Zm3-3h9.6A12.6 12.6 0 0 0 7 7.4V17Zm2.6-2.6V10a10 10 0 0 1 4.4 4.4H9.6Z"
          fillRule="evenodd"
        />
      </svg>
    </span>
  )
}

/**
 * Durum çipi: örnek veri → ÖRNEK; taze veri → CANLI; bayat veri → "canlı"
 * iddiası YOK, derleme tarihi gösterilir (ör. "Veri: 07 Tem 2026").
 */
function StatusChip({ isSampleData, freshness, generatedAt }) {
  if (isSampleData) {
    return (
      <span className="site-header__status mono" data-tone="sample" title="Örnek veri gösteriliyor">
        <span className="site-header__status-dot" aria-hidden="true" />
        ÖRNEK
      </span>
    )
  }
  if (freshness?.isStale && generatedAt) {
    const age = freshness.ageDays
    return (
      <span
        className="site-header__status mono"
        data-tone="stale"
        title={`Kampanya verisi ${age} gün önce derlendi`}
      >
        <span className="site-header__status-dot" aria-hidden="true" />
        <span className="site-header__status-label">Veri: </span>
        <time dateTime={generatedAt}>{formatDate(generatedAt)}</time>
        <span className="site-header__status-age"> · {age} gün önce</span>
      </span>
    )
  }
  return (
    <span className="site-header__status mono" title="Güncel derlenen veri">
      <span className="site-header__status-dot" aria-hidden="true" />
      CANLI
    </span>
  )
}

/**
 * Yapışkan başlık — siyah konum tabelası: radar işaretli wordmark + veri durumu damgası + bölüm
 * gezinmesi (eski dekoratif "N sinyal" sayacının yerine). Kaydırılınca
 * (data-scrolled) alt kenarlık belirginleşir.
 */
export default function Header({
  isSampleData,
  freshness = null,
  generatedAt = null,
}) {
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      setScrolled(window.scrollY > 2)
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
    <header className="site-header" data-scrolled={scrolled}>
      <div className="container site-header__inner">
        {/* Erişilebilir ad görünür metinle BAŞLAR (WCAG 2.5.3): "Kampanya Radarı". */}
        <a className="wordmark" href="/" aria-label="Kampanya Radarı — ana sayfa">
          <RadarMark />
          <span className="wordmark__text">
            Kampanya <span className="wordmark__accent">Radarı</span>
          </span>
        </a>

        <StatusChip
          isSampleData={isSampleData}
          freshness={freshness}
          generatedAt={generatedAt}
        />

        <nav className="site-nav" aria-label="Bölümler">
          <ul className="site-nav__list">
            {SECTIONS.map((sec) => (
              <li key={sec.href}>
                <a className="site-nav__link" href={sec.href}>
                  {sec.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  )
}
