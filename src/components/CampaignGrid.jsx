import { useState } from 'react'
import CampaignCard from './CampaignCard.jsx'
import EmptyState from './EmptyState.jsx'
import './CampaignGrid.css'

// Daraltılmış ızgarada gösterilen kart sayısı (≈ masaüstü 3 sütun × 3 satır).
const COLLAPSED = 9

export default function CampaignGrid({ campaigns, onReset, hasFilters }) {
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? campaigns : campaigns.slice(0, COLLAPSED)

  return (
    <section
      className="container campaign-grid"
      aria-labelledby="kampanyalar-baslik"
    >
      <h2 id="kampanyalar-baslik" className="visually-hidden">
        Kampanyalar
      </h2>
      {campaigns.length === 0 ? (
        <EmptyState onReset={onReset} hasFilters={hasFilters} />
      ) : (
        <>
          {shown.map((c, i) => (
            <CampaignCard key={c.id} campaign={c} index={i} featured={i === 0} />
          ))}
          {campaigns.length > COLLAPSED && (
            <div className="campaign-grid__more">
              <button
                type="button"
                className="campaign-grid__more-btn"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
              >
                {expanded
                  ? 'Daha az göster'
                  : `Daha fazla göster (+${campaigns.length - COLLAPSED})`}
                <span className="campaign-grid__more-arrow" aria-hidden="true">
                  {expanded ? '↑' : '↓'}
                </span>
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
