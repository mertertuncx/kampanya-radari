import { useState } from 'react'
import { insurerColor, logoUrl, monogram } from '../lib/insurer.js'
import './InsurerBadge.css'

/**
 * Firma rozeti — varsa self-hosted logo (açık çip içinde, koyu temada okunur),
 * yoksa slug hue'sundan deterministik neon-tintli monogram. Logo yüklenmezse
 * (404/ağ) onError ile monograma düşer.
 */
export default function InsurerBadge({ insurer, slug, size = 'md' }) {
  const { hue } = insurerColor(slug || insurer)
  const src = logoUrl(slug)
  const [failed, setFailed] = useState(false)
  const showLogo = Boolean(src) && !failed

  return (
    <span
      className="insurer-badge"
      data-size={size}
      data-logo={showLogo ? 'true' : undefined}
      style={{ '--badge-hue': hue }}
      aria-hidden="true"
    >
      {showLogo ? (
        <img
          className="insurer-badge__img"
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        monogram(insurer)
      )}
    </span>
  )
}
