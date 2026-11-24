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
import { useInView } from '../hooks/useInView.js'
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
 * Sinyal karosu — koyu panel, sol kategori aksanı, dev neon ödül, gerçek süre
 * çubuğu + son tarih sayacı, kaynak linki. Hover'da kategori renginde lift+hâle.
 * Reveal: görünür alana girince blur+translateY ile yükselir (make-interfaces
 * split & stagger; her kart bir chunk). E2E hook'ları korunur (article.card,
 * data-category/featured/tone/reveal, kaynak linki target=_blank rel=noopener).
 *
 * DOM sırası: başlık (h3) İLK — ekran okuyucuda H ile her kart başlığına inen
 * kullanıcı firma/durum/ödülü başlığın ALTINDA duyar (önceki kartın başlığına
 * ait sanılmaz). Görsel sıra CSS `order` ile korunur (künye → ödül → başlık);
 * kartta odaklanabilir tek öğe kaynak bağlantısı olduğundan odak sırası değişmez.
 * `span`: masaüstü bento genişliği (lib/bento.js) — 'wide' | 'full' | normal.
 */
export default function CampaignCard({
  campaign,
  index = 0,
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
      data-span={span === 'wide' || span === 'full' ? span : undefined}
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
        <span className="card__src mono" lang="en">
          {campaign.sourceName}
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
