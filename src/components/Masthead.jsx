import { useMemo } from 'react'
import { TRACKED_INSURERS } from '../data/insurers.js'
import { formatDate, formatTRY } from '../lib/campaigns.js'
import { ENDING_SOON_DAYS, getStatus } from '../lib/card-status.js'
import { canCountRecentStarts, topRewardLabel } from '../lib/live-model.js'
import { findTopRewardCampaign, newestCampaigns } from '../lib/front-page.js'
import { safeHttpUrl } from '../lib/safe-url.js'
import { serialOf } from '../lib/guilloche.js'
import { GuillocheBand, GuillocheRosette } from './Guilloche.jsx'
import './Masthead.css'

const NEWEST_LIMIT = 6
const shortDate = (iso) => formatDate(iso).replace(/\s\d{4}$/, '')

/** Bilet altındaki basılı künye satırı: gerçek sayılar, tek satır, kutu yok. */
function FactStrip({ stats, freshness }) {
  const { active, companies, bes, hayat, marka } = stats
  const windowFact = canCountRecentStarts(freshness)
    ? { value: stats.startedThisMonth, label: 'bu ay başladı' }
    : { value: stats.endingSoon ?? 0, label: `${ENDING_SOON_DAYS} gün içinde bitiyor (bitişi bilinenlerden)` }
  const items = [
    { value: active, label: 'canlı kampanya' },
    { value: companies, label: `şirket · ${TRACKED_INSURERS.length} izleniyor` },
    windowFact,
    { value: bes, label: 'BES', tone: 'bes' },
    { value: hayat, label: 'hayat', tone: 'hayat' },
    ...(marka > 0 ? [{ value: marka, label: 'marka & ayrıcalık', tone: 'marka' }] : []),
  ]
  return (
    <dl className="fact-strip">
      {items.map((it) => (
        <div className="fact-strip__item" key={it.label} data-tone={it.tone}>
          <dt className="fact-strip__label">{it.label}</dt>
          <dd className="fact-strip__value tabular">{it.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Ödül bileti — en yüksek ₺ ödül (overviewFacts.topReward). Etiket PrintReport
 *  ile aynı kaynaktan (topRewardLabel): kesin ödül "ikramiye" diye sunulmaz. */
function GrandTicket({ topReward, campaign, now }) {
  const seed = campaign?.id ?? topReward.name
  const href = safeHttpUrl(campaign?.sourceUrl)
  const status = campaign ? getStatus(campaign, now) : null
  const isChance = topReward.type === 'cekilis'
  return (
    <article className="grand" aria-labelledby="grand-title" data-category={campaign?.category}>
      <GuillocheBand seed={`${seed}:top`} className="grand__band" lines={11} />
      <div className="grand__body">
        <GuillocheRosette seed={seed} className="grand__rosette" />
        <header className="grand__head">
          <span className="grand__issuer">{topRewardLabel(topReward)}</span>
          {/* Seri no kimlik özetidir, resmî numara değil → ekran okuyucuya okunmaz. */}
          <span className="grand__serial mono" aria-hidden="true">
            No {serialOf(seed)}
          </span>
        </header>
        <p className="grand__amount tabular">
          {formatTRY(topReward.amount)}
          {isChance && <span className="grand__chance">çekilişle</span>}
        </p>
        {topReward.reward && <p className="grand__reward">{topReward.reward}</p>}
        <h3 id="grand-title" className="grand__name">
          <span className="grand__insurer">{topReward.insurer}</span>
          {topReward.name}
        </h3>
        <footer className="grand__foot">
          {campaign?.endDate && (
            <span className="grand__deadline">
              Son gün <time dateTime={campaign.endDate}>{formatDate(campaign.endDate)}</time>
              {status?.tone === 'soon' && <span className="grand__soon"> · {status.label}</span>}
            </span>
          )}
          {href && (
            <a className="grand__source" href={href} target="_blank" rel="noopener noreferrer">
              Kampanya sayfası
              <span className="visually-hidden"> — {topReward.name} (yeni sekme)</span>
            </a>
          )}
        </footer>
      </div>
      <GuillocheBand seed={`${seed}:bottom`} className="grand__band" lines={11} />
    </article>
  )
}

/** "Yeni çıkanlar" — çekiliş sonuç listesi gibi dizilen en yeni kampanyalar. */
function NewestList({ items, isStale }) {
  if (!items.length) return null
  return (
    <section className="newest" aria-labelledby="newest-title">
      <h3 id="newest-title" className="newest__title">
        {isStale ? 'Son başlayanlar' : 'Yeni çıkanlar'}
      </h3>
      <ol className="newest__list">
        {items.map((c) => {
          const href = safeHttpUrl(c.sourceUrl)
          const name = c.name || c.title
          const Row = href ? 'a' : 'div'
          return (
            <li key={c.id} className="newest__item" data-category={c.category}>
              <Row
                className="newest__row"
                {...(href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                <time className="newest__date mono" dateTime={c.startDate}>
                  {shortDate(c.startDate)}
                </time>
                <span className="newest__text">
                  <span className="newest__insurer">{c.insurer}</span>
                  <span className="newest__name">{name}</span>
                  {c.reward && <span className="newest__reward">{c.reward}</span>}
                </span>
                {href && <span className="visually-hidden"> (kaynak, yeni sekme)</span>}
              </Row>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/**
 * Sayfa başı — "değerli kâğıt" ilk ekranı: başlık + veri durumu, büyük ikramiye
 * bileti, yeni çıkanlar listesi ve basılı künye şeridi. Uydurma yok: her sayı
 * canlı kümeden (stats/live), her satır kaynağına bağlı.
 * @param {{
 *   stats: { active:number, startedThisMonth:number, endingSoon?:number, companies:number,
 *     bes:number, hayat:number, marka:number, topReward:object|null },
 *   live?: Array, now?: Date,
 *   isSampleData: boolean,
 *   freshness?: { isStale:boolean, ageDays:number|null },
 *   generatedAt?: string|null,
 * }} props
 */
export default function Masthead({
  stats,
  live = [],
  now = new Date(),
  isSampleData,
  freshness = null,
  generatedAt = null,
}) {
  const isStale = Boolean(freshness?.isStale && generatedAt)
  const newest = useMemo(() => newestCampaigns(live, NEWEST_LIMIT, now), [live, now])
  const topCampaign = useMemo(
    () => findTopRewardCampaign(live, stats.topReward),
    [live, stats.topReward],
  )
  const status = isSampleData
    ? 'Örnek veri'
    : isStale
      ? `Veri ${formatDate(generatedAt)} tarihli`
      : generatedAt
        ? `Derleme ${formatDate(generatedAt)}`
        : 'Güncel veri'

  return (
    <section className="masthead" aria-labelledby="masthead-title">
      <div className="container masthead__inner">
        <div className="masthead__top">
          {/* Sayfanın h1'i App'te (görünmez); bu bölüm başlığıdır. */}
          <h2 id="masthead-title" className="masthead__title">
            BES ve hayat sigortası kampanyaları
          </h2>
          <p className="masthead__status" data-stale={isSampleData || isStale}>
            {status} · {TRACKED_INSURERS.length} şirket izleniyor
          </p>
        </div>

        <div className="masthead__stage" data-has-top={Boolean(stats.topReward)}>
          {stats.topReward && (
            <GrandTicket topReward={stats.topReward} campaign={topCampaign} now={now} />
          )}
          <NewestList items={newest} isStale={isSampleData || isStale} />
        </div>

        <FactStrip stats={stats} freshness={isStale ? freshness : null} />

        {isSampleData && (
          <p className="masthead__notice" role="status">
            Örnek veriler gösteriliyor. Gerçek kampanyalar, ilgili şirket sayfalarının
            bağlantıları eklenip <code>npm run fetch:campaigns</code> çalıştırıldığında yüklenir.
          </p>
        )}
      </div>
    </section>
  )
}
