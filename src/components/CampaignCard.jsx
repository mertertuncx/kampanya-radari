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
import { serialOf } from '../lib/guilloche.js'
import { GuillocheBand } from './Guilloche.jsx'
import InsurerBadge from './InsurerBadge.jsx'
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
 * Kampanya bileti — "değerli kâğıt": kategori mürekkebinde, kampanya id'sinden
 * üretilen guilloche şeridi; ikramiye (ödül) dar display rakamla; aciliyet lastik
 * damga; koçan (dipnot) delikli çizgiyle ayrılır, seri no + kaynak linki taşır.
 * Animasyon yok. E2E hook'ları korunur (article.card,
 * data-category/featured/tone, kaynak linki target=_blank rel=noopener).
 *
 * DOM sırası: başlık (h3) İLK — ekran okuyucuda H ile her kart başlığına inen
 * kullanıcı firma/durum/ödülü başlığın ALTINDA duyar (önceki kartın başlığına
 * ait sanılmaz). Görsel sıra CSS `order` ile korunur (künye → ödül → başlık);
 * kartta odaklanabilir tek öğe kaynak bağlantısı olduğundan odak sırası değişmez.
 * `span`: masaüstü bento genişliği (lib/bento.js) — 'wide' | 'full' | normal.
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
    dateText || showType || campaign.product || campaign.action || metricOnly,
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
      <GuillocheBand seed={campaign.id ?? heading} className="card__band" lines={featured ? 11 : 8} />
      <h3 className="card__title">{heading}</h3>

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

      {campaign.reward && <p className="card__reward tabular">{campaign.reward}</p>}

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
          {metricOnly && (
            <div className="card__meta-row" data-kind="metric">
              <dt className="mono" title="Kaynak sayfada geçen rakam; ödül tutarı olmayabilir">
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
        undated && <p className="card__undated mono">tarih bilgisi yok · kaynağa bakın</p>
      )}

      <footer className="card__foot">
        <span className="card__stub">
          <span className="card__serial mono" aria-hidden="true">
            No {serialOf(campaign.id ?? heading)}
          </span>
          <span className="card__src mono" lang="en">
            {campaign.sourceName}
          </span>
        </span>
        {sourceHref ? (
          <a className="card__source" href={sourceHref} target="_blank" rel="noopener noreferrer">
            kaynağı gör
            <span className="card__source-arrow" aria-hidden="true">
              →
            </span>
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
