import {
  CATEGORY_LABELS,
  TYPE_LABELS,
  daysLeft,
  durationProgress,
  formatDate,
  isActive,
  isNew,
} from '../lib/campaigns.js'
import { bankChannelOf } from '../lib/channels.js'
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
    return { label: `${remaining} gün kaldı`, tone: 'soon' }
  }
  return { label: 'Aktif', tone: 'active' }
}

/** Tarihi atomik yapar: iç boşluklar bölünmez boşluğa → tarih ortadan kırılmaz. */
function atom(isoDate) {
  return formatDate(isoDate).replace(/ /g, NBSP)
}

/** Katılım tarihlerini okunur metne çevirir (yoksa null). */
function participationDates({ startDate, endDate }) {
  if (startDate && endDate) return `${atom(startDate)} – ${atom(endDate)}`
  if (endDate) return `Son: ${atom(endDate)}`
  if (startDate) return `Başlangıç: ${atom(startDate)}`
  return null
}

/**
 * Sinyal karosu — koyu panel, sol kategori aksanı, dev neon ödül, gerçek süre
 * çubuğu + son tarih sayacı, kaynak linki. Hover'da kategori renginde lift+hâle.
 * Reveal: görünür alana girince blur+translateY ile yükselir (make-interfaces
 * split & stagger; her kart bir chunk). E2E hook'ları korunur (article.card,
 * data-category/featured/tone/reveal, kaynak linki target=_blank rel=noopener).
 */
export default function CampaignCard({
  campaign,
  index = 0,
  featured = false,
  wide = false,
}) {
  const status = getStatus(campaign)
  const heading = campaign.name || campaign.title
  const dateText = participationDates(campaign)
  const showType =
    campaign.type &&
    campaign.type !== 'diger' &&
    campaign.type !== campaign.category
  const hasMeta = Boolean(dateText || showType || campaign.product || campaign.action)
  const dur = durationProgress(campaign)
  const fresh = isNew(campaign)
  const undated = !campaign.startDate && !campaign.endDate
  const reward = campaign.reward || campaign.metric
  const channel = bankChannelOf(campaign)
  // Reveal'ı kart görünüme GİRMEDEN ~%20 önce tetikle (pozitif alt rootMargin)
  // → scroll'da kart, ulaşılmadan dolmuş olur (eski -%12 görünüme girdikten SONRA
  // tetikliyordu, geç hissettiriyordu).
  const [ref, inView] = useInView('0px 0px 20% 0px')
  const indexLabel = String(index + 1).padStart(2, '0')

  // Cursor-takipli aurora spotlight — imleç konumunu CSS değişkenine yazar
  // (state YOK → re-render yok; transform YOK → viewTransitionName/FLIP güvenli).
  const onPointer = (e) => {
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    el.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`)
    el.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`)
  }

  return (
    <article
      ref={ref}
      onPointerMove={onPointer}
      className="card"
      data-category={campaign.category}
      data-featured={featured}
      data-wide={wide || undefined}
      data-tone={status.tone}
      data-reveal={inView}
      /* Stagger SATIR-bazlı (index%3) — fold-altı kartlar tetiklendikten sonra
         en çok 2×stagger (~140ms) bekler, eski min(index,11)=770ms gecikme yerine;
         scroll'da kart geç dolmaz. 3 sütunda satır cascade'i birebir hizalı.
         viewTransitionName: filtre koreografisinde kart yeni konumuna morph olur. */
      style={{ '--i': index % 3, viewTransitionName: `c-${campaign.id}` }}
    >
      <span className="card__id mono" aria-hidden="true">
        {indexLabel}
      </span>

      <header className="card__head">
        <div className="card__credit">
          <InsurerBadge
            insurer={campaign.insurer}
            slug={campaign.insurerSlug}
            size={featured ? 'lg' : 'md'}
          />
          <span className="card__credit-text">
            <span className="card__insurer">{campaign.insurer}</span>
            <span className="card__tags">
              <span className="card__tag" data-cat={campaign.category}>
                {CATEGORY_LABELS[campaign.category] ?? 'Kampanya'}
              </span>
              {channel && (
                <span
                  className="card__channel mono"
                  title={`${channel} kampanya kanalında yayınlandı`}
                >
                  {channel} kanalı
                </span>
              )}
              {fresh && (
                <span className="card__new mono" aria-label="yeni kampanya">
                  YENİ
                </span>
              )}
            </span>
          </span>
        </div>
        <span className="card__status mono" data-tone={status.tone}>
          <span className="card__status-dot" aria-hidden="true" />
          {status.label}
        </span>
      </header>

      {reward && (
        <p className="card__reward tabular" data-metric={!campaign.reward}>
          {reward}
        </p>
      )}

      <h3 className="card__title">{heading}</h3>

      {campaign.summary && <p className="card__summary">{campaign.summary}</p>}

      {hasMeta && (
        <dl className="card__meta">
          {dateText && (
            <div className="card__meta-row" data-kind="date">
              <dt className="mono">tarih</dt>
              <dd className="tabular">{dateText}</dd>
            </div>
          )}
          {showType && (
            <div className="card__meta-row">
              <dt className="mono">tür</dt>
              <dd>{TYPE_LABELS[campaign.type]}</dd>
            </div>
          )}
          {campaign.product && (
            <div className="card__meta-row">
              <dt className="mono">ürün</dt>
              <dd>{campaign.product}</dd>
            </div>
          )}
          {campaign.action && (
            <div className="card__meta-row">
              <dt className="mono">katılım</dt>
              <dd>{campaign.action}</dd>
            </div>
          )}
        </dl>
      )}

      {dur && isActive(campaign) ? (
        <div
          className="card__progress"
          role="img"
          aria-label={`Süre: %${dur.pct} tamamlandı, ${dur.remainingDays} gün kaldı`}
        >
          <span className="card__progress-track">
            <span
              className="card__progress-fill"
              style={{ '--pct-to': dur.pct }}
              data-soon={status.tone === 'soon'}
            />
          </span>
          <span className="card__progress-meta mono tabular" aria-hidden="true">
            %{dur.pct}
          </span>
        </div>
      ) : (
        undated && <p className="card__undated mono">süresiz · güncel</p>
      )}

      <footer className="card__foot">
        <span className="card__src mono">{campaign.sourceName}</span>
        <a
          className="card__source"
          href={campaign.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          kaynağı gör
          <span className="card__source-arrow" aria-hidden="true">
            →
          </span>
          <span className="visually-hidden"> ({campaign.sourceName}, yeni sekme)</span>
        </a>
      </footer>
    </article>
  )
}
