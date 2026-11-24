import { useEffect, useState } from 'react'
import { formatDate } from '../lib/campaigns.js'
import './Header.css'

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
 * Yapışkan başlık — wordmark + veri durumu çipi + sinyal sayısı. Kaydırılınca
 * (data-scrolled) yalnız alt kenarlık belirginleşir.
 */
export default function Header({
  isSampleData,
  freshness = null,
  generatedAt = null,
  signalCount = null,
  signalTitle = null,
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
          <span className="wordmark__mark" aria-hidden="true" />
          <span className="wordmark__text">
            Kampanya <span className="wordmark__accent">Radarı</span>
          </span>
        </a>

        <StatusChip
          isSampleData={isSampleData}
          freshness={freshness}
          generatedAt={generatedAt}
        />

        <p className="site-header__tag mono" title={signalTitle ?? undefined}>
          {signalCount != null
            ? `${signalCount.toLocaleString('tr-TR')} sinyal`
            : 'BES · Hayat'}
          {signalTitle && <span className="visually-hidden"> ({signalTitle})</span>}
        </p>
      </div>
    </header>
  )
}
