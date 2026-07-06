import { useState } from 'react'
import CampaignCard from './CampaignCard.jsx'
import EmptyState from './EmptyState.jsx'
import Magnetic from '../motion/Magnetic.jsx'
import Ripple from '../motion/Ripple.jsx'
import './CampaignGrid.css'

// Daraltılmış bento ızgarada gösterilen kart sayısı (spotlight + rhythm dolsun).
const COLLAPSED = 11

export default function CampaignGrid({ campaigns, onReset, hasFilters }) {
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? campaigns : campaigns.slice(0, COLLAPSED)

  return (
    <section
      id="kampanyalar"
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
            <CampaignCard
              key={c.id}
              campaign={c}
              index={i}
              featured={i === 0}
              wide={i > 0 && i % 5 === 0}
            />
          ))}
          {campaigns.length > COLLAPSED && (
            <div className="campaign-grid__more">
              <Magnetic strength={0.4}>
                <Ripple>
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
                </Ripple>
              </Magnetic>
            </div>
          )}
        </>
      )}
    </section>
  )
}
