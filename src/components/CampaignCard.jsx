import {
  CATEGORY_LABELS,
  TYPE_LABELS,
  durationProgress,
  formatDate,
  isCurrent,
  isNew,
} from '../lib/campaigns.js'
import { getStatus } from '../lib/card-status.js'
import { bankChannelOf } from '../lib/channels.js'
import { safeHttpUrl } from '../lib/safe-url.js'
import Pictogram from './Pictogram.jsx'
import './CampaignCard.css'

const NBSP = String.fromCharCode(160)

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
 * Campaign sign row — one line of the concourse directory. Category pictogram
 * tile (the wayfinding anchor), insurer and campaign name, the reward as the
 * line's largest type, time left (red = final call), and the green EXIT sign to
 * the insurer's own page. No motion beyond hover. E2E hooks kept (article.card,
 * data-category/featured/tone, .card__title/.card__src, a.card__source
 * target=_blank rel=noopener).
 *
 * DOM order: the heading (h3) comes FIRST, so a screen-reader user jumping by
 * heading hears insurer/status/reward BELOW the title they landed on. Visual
 * placement is done with CSS grid areas; the source link is the only focusable
 * element, so focus order is unaffected.
 * `span`/`featured` are kept as data attributes for layout compatibility.
 */
export default function CampaignCard({
  campaign,
  featured = false,
  span = 'normal',
  now = new Date(),
}) {
  const status = getStatus(campaign, now)
  const heading = campaign.name || campaign.title
  const dateText = participationDates(campaign)
  const showType =
    campaign.type &&
    campaign.type !== 'diger' &&
    campaign.type !== campaign.category
  // Ödül yoksa sayfadan regex'le çekilen `metric` ödül gibi BAŞA konmaz (kaynak
  // sayfadaki ilgisiz bir rakam olabilir) — etiketli ikincil ayrıntı olarak durur.
  const metricOnly = !campaign.reward && campaign.metric ? campaign.metric : null
  const hasMeta = Boolean(
    dateText || campaign.product || campaign.action || metricOnly,
  )
  const dur = durationProgress(campaign, now)
  const showProgress = Boolean(dur) && isCurrent(campaign, now)
  const fresh = isNew(campaign, 7, now)
  const undated = !campaign.startDate && !campaign.endDate
  const channel = bankChannelOf(campaign)
  const sourceHref = safeHttpUrl(campaign.sourceUrl)

  return (
    <article
      className="card"
      data-category={campaign.category}
      data-featured={featured}
      data-span={span === 'wide' || span === 'full' ? span : undefined}
      data-tone={status.tone}
    >
      <h3 className="card__title">{heading}</h3>

      <span className="card__picto" aria-hidden="true">
        <Pictogram name={campaign.category} />
      </span>

      <header className="card__head">
        <div className="card__credit">
          <span className="card__credit-text">
            <span className="card__insurer">{campaign.insurer}</span>
            <span className="card__tags">
              <span className="card__tag" data-cat={campaign.category}>
                {CATEGORY_LABELS[campaign.category] ?? 'Kampanya'}
              </span>
              {showType && (
                <span className="card__type">
                  <Pictogram name={campaign.type} className="card__type-picto" />
                  {TYPE_LABELS[campaign.type]}
                </span>
              )}
              {channel && (
                <span
                  className="card__channel"
                  title={`${channel} kampanya kanalında yayınlandı`}
                >
                  {channel} kanalı
                </span>
              )}
              {fresh && <span className="card__new">Yeni</span>}
            </span>
          </span>
        </div>
        <span className="card__status" data-tone={status.tone}>
          {status.tone === 'soon' && <Pictogram name="clock" className="card__status-picto" />}
          {status.label}
        </span>
      </header>

      {campaign.reward && <p className="card__reward tabular">{campaign.reward}</p>}

      {campaign.summary && <p className="card__summary">{campaign.summary}</p>}

      {hasMeta && (
        <dl className="card__meta">
          {dateText && (
            <div className="card__meta-row" data-kind="date">
              <dt>tarih</dt>
              <dd className="tabular">{dateText}</dd>
            </div>
          )}
          {campaign.product && (
            <div className="card__meta-row">
              <dt>ürün</dt>
              <dd>{campaign.product}</dd>
            </div>
          )}
          {campaign.action && (
            <div className="card__meta-row">
              <dt>katılım</dt>
              <dd>{campaign.action}</dd>
            </div>
          )}
          {metricOnly && (
            <div className="card__meta-row" data-kind="metric">
              <dt title="Kaynak sayfada geçen rakam; ödül tutarı olmayabilir">
                sayfadaki rakam
              </dt>
              <dd className="tabular">{metricOnly}</dd>
            </div>
          )}
        </dl>
      )}

      {showProgress ? (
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
        // Tarihsizlik kaynağın "süresiz" dediği anlamına GELMEZ — çoğu zaman sayfa
        // tarihi okunamadı (JS-render detay sayfası). Yalnız bilinmeyeni söyle.
        undated && <p className="card__undated">Tarih bilgisi yok · kaynağa bakın</p>
      )}

      <footer className="card__foot">
        <span className="card__src" lang="en">
          {campaign.sourceName}
        </span>
        {sourceHref ? (
          <a
            className="card__source exit-link"
            href={sourceHref}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Pictogram name="exit" className="exit-link__picto" />
            Kaynağı gör
            {/* Erişilebilir ad her kartta TEKİL: aynı siteden 3–4 kart vardı ve bağlantı
                listesinde hepsi "kaynağı gör (qnbsigorta.com.tr, yeni sekme)" okunuyordu.
                Görünen metin adın BAŞINDA kalır (WCAG 2.5.3); kampanya adı + host gizli.
                Gizli metin büyük-harfe çevrilmez (host "YAPİKREDİ.COM.TR" olmasın). */}
            <span className="visually-hidden card__source-host">
              {` — ${heading} (`}
              <span lang="en">{campaign.sourceName}</span>, yeni sekme)
            </span>
          </a>
        ) : (
          <span className="card__source" data-disabled="true">
            kaynak bağlantısı yok
          </span>
        )}
      </footer>
    </article>
  )
}
