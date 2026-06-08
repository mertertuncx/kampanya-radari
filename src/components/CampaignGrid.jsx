import CampaignCard from './CampaignCard.jsx'
import EmptyState from './EmptyState.jsx'
import './CampaignGrid.css'

export default function CampaignGrid({ campaigns, onReset, hasFilters }) {
  return (
    <section className="container campaign-grid" aria-label="Kampanyalar">
      {campaigns.length === 0 ? (
        <EmptyState onReset={onReset} hasFilters={hasFilters} />
      ) : (
        campaigns.map((c, i) => (
          <CampaignCard key={c.id} campaign={c} index={i} featured={i === 0} />
        ))
      )}
    </section>
  )
}
