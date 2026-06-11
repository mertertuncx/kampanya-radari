import {
  CATEGORY_LABELS,
  TYPE_LABELS,
  daysLeft,
  durationProgress,
  formatDate,
  isActive,
  isNew,
} from '../lib/campaigns.js'
import { useInView } from '../hooks/useInView.js'
import InsurerBadge from './InsurerBadge.jsx'
import './CampaignCard.css'

const ENDING_SOON_DAYS = 14
const NBSP = String.fromCharCode(160)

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

/** Tarihi atomik yapar: iç boşluklar bölünmez boşluğa → tarih ortadan kırılmaz. */
function atom(isoDate) {
  return formatDate(isoDate).replace(/ /g, NBSP)
}

/** Katılım tarihlerini okunur metne çevirir (yoksa null). */
function participationDates({ startDate, endDate }) {
  if (startDate && endDate) {
    return `${atom(startDate)} – ${atom(endDate)}`
  }
  if (endDate) return `Son katılım: ${atom(endDate)}`
  if (startDate) return `Başlangıç: ${atom(startDate)}`
  return null
}

export default function CampaignCard({ campaign, index = 0, featured = false }) {
  const status = getStatus(campaign)
  const heading = campaign.name || campaign.title
  const dateText = participationDates(campaign)
  const hasMeta = Boolean(dateText || campaign.product || campaign.action)
  const dur = durationProgress(campaign)
  const fresh = isNew(campaign)
  const undated = !campaign.startDate && !campaign.endDate
  const [ref, inView] = useInView()

  const indexLabel = String(index + 1).padStart(2, '0')

  return (
    <article
      ref={ref}
      className="card"
      data-category={campaign.category}
      data-featured={featured}
      data-tone={status.tone}
      data-reveal={inView}
      /* Stagger merdiveni 12 karta uzar — modulo 6, 7. karttan itibaren tüm
         kartları aynı gecikmeye yığıyordu; 12+ kart zaten fold altında.
         viewTransitionName: filtre koreografisinde kart yeni konumuna morph
         olur (id slug'lanmış — geçerli CSS ident). */
      style={{ '--i': Math.min(index, 11), viewTransitionName: `c-${campaign.id}` }}
    >
      <span className="card__index label" aria-hidden="true">
        {indexLabel}
      </span>

      <div className="card__head">
        <InsurerBadge
          insurer={campaign.insurer}
          slug={campaign.insurerSlug}
          size={featured ? 'lg' : 'md'}
        />
        <p className="card__credit">
          <span className="card__insurer">{campaign.insurer}</span>
          <span className="card__credit-sep" aria-hidden="true">·</span>
          <span className="card__tag">
            {CATEGORY_LABELS[campaign.category] ?? 'Kampanya'}
          </span>
          {campaign.type && campaign.type !== 'diger' && (
            <>
              <span className="card__credit-sep" aria-hidden="true">·</span>
              <span className="card__type">{TYPE_LABELS[campaign.type]}</span>
            </>
          )}
          {fresh && <span className="card__new label">Yeni</span>}
        </p>
        <span className="card__status label" data-tone={status.tone}>
          <span className="card__status-dot" aria-hidden="true" />
          {status.label}
        </span>
      </div>

      <h3 className="card__title">{heading}</h3>

      {campaign.reward ? (
        <div className="card__reward card__value-line">
          <span className="card__reward-label label">Ödül</span>
          <p className="card__reward-text tabular">{campaign.reward}</p>
        </div>
      ) : (
        campaign.metric && (
          <div className="card__value-line">
            <p className="card__metric tabular">{campaign.metric}</p>
          </div>
        )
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

      {dur && isActive(campaign) ? (
        <div
          className="card__progress"
          role="img"
          aria-label={`Süre: %${dur.pct} tamamlandı, ${dur.remainingDays} gün kaldı`}
        >
          <span
            className="card__progress-fill"
            style={{ '--pct': dur.pct }}
            data-soon={status.tone === 'soon'}
          />
        </div>
      ) : (
        undated && <p className="card__undated label">Süresiz · güncel</p>
      )}

      <div className="card__foot">
        <p className="card__src-name label">Kaynak {campaign.sourceName}</p>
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
