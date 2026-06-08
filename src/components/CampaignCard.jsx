import {
  CATEGORY_LABELS,
  TYPE_LABELS,
  daysLeft,
  formatDate,
  isActive,
} from '../lib/campaigns.js'
import { useInView } from '../hooks/useInView.js'
import InsurerBadge from './InsurerBadge.jsx'
import './CampaignCard.css'

const ENDING_SOON_DAYS = 14

function getStatus(campaign) {
  if (!campaign.startDate || !campaign.endDate) {
    return { label: 'Güncel', tone: 'neutral' }
  }
  if (!isActive(campaign)) return { label: 'Süresi doldu', tone: 'expired' }
  const remaining = daysLeft(campaign)
  if (remaining <= ENDING_SOON_DAYS) {
    return { label: `Son ${remaining} gün`, tone: 'soon' }
  }
  return { label: 'Aktif', tone: 'active' }
}

/** Katılım tarihlerini okunur metne çevirir (yoksa null). */
function participationDates({ startDate, endDate }) {
  if (startDate && endDate) {
    return `${formatDate(startDate)} – ${formatDate(endDate)}`
  }
  if (endDate) return `Son katılım: ${formatDate(endDate)}`
  if (startDate) return `Başlangıç: ${formatDate(startDate)}`
  return null
}

export default function CampaignCard({ campaign, index = 0, featured = false }) {
  const status = getStatus(campaign)
  const heading = campaign.name || campaign.title
  const dateText = participationDates(campaign)
  const hasMeta = Boolean(dateText || campaign.product || campaign.action)
  const [ref, inView] = useInView()

  return (
    <article
      ref={ref}
      className="card"
      data-category={campaign.category}
      data-featured={featured}
      data-tone={status.tone}
      data-reveal={inView}
      style={{ '--i': index }}
    >
      <div className="card__head">
        <InsurerBadge
          insurer={campaign.insurer}
          slug={campaign.insurerSlug}
          size={featured ? 'lg' : 'md'}
        />
        <div className="card__head-text">
          <p className="card__insurer">{campaign.insurer}</p>
          <div className="card__tags">
            <span className="card__tag">
              {CATEGORY_LABELS[campaign.category] ?? 'Kampanya'}
            </span>
            {campaign.type && campaign.type !== 'diger' && (
              <span className="card__type">{TYPE_LABELS[campaign.type]}</span>
            )}
          </div>
        </div>
        <span className="card__status" data-tone={status.tone}>
          <span className="card__status-dot" aria-hidden="true" />
          {status.label}
        </span>
      </div>

      <h3 className="card__title">{heading}</h3>

      {campaign.reward ? (
        <div className="card__reward">
          <span className="card__reward-label">Ödül</span>
          <p className="card__reward-text">{campaign.reward}</p>
        </div>
      ) : (
        campaign.metric && <p className="card__metric">{campaign.metric}</p>
      )}

      {campaign.summary && <p className="card__summary">{campaign.summary}</p>}

      {hasMeta && (
        <dl className="card__meta">
          {dateText && (
            <div className="card__meta-row" data-kind="date">
              <dt>Katılım tarihleri</dt>
              <dd className="tabular">{dateText}</dd>
            </div>
          )}
          {campaign.product && (
            <div className="card__meta-row">
              <dt>Ürün</dt>
              <dd>{campaign.product}</dd>
            </div>
          )}
          {campaign.action && (
            <div className="card__meta-row">
              <dt>Nasıl katılınır</dt>
              <dd>{campaign.action}</dd>
            </div>
          )}
        </dl>
      )}

      {campaign.highlights?.length > 0 && (
        <ul className="card__highlights">
          {campaign.highlights.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      )}

      <div className="card__foot">
        <p className="card__src-name">{campaign.sourceName}</p>
        <a
          className="card__source"
          href={campaign.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Kaynağı gör
          <span className="card__source-arrow" aria-hidden="true">→</span>
          <span className="visually-hidden"> ({campaign.sourceName}, yeni sekme)</span>
        </a>
      </div>
    </article>
  )
}
