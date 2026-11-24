import { TRACKED_INSURERS } from '../data/insurers.js'
import { formatDate, formatTRY } from '../lib/campaigns.js'
import { ENDING_SOON_DAYS } from '../lib/card-status.js'
import { canCountRecentStarts, topRewardLabel } from '../lib/live-model.js'
import './Masthead.css'

/** Tek gerçek-sayı hücresi. Saf sunum, animasyon yok. */
function Fact({ value, label, sub, tone }) {
  return (
    <div className="fact" data-tone={tone}>
      <dt className="fact__label">{label}</dt>
      <dd className="fact__value tabular">{value}</dd>
      {sub && <dd className="fact__sub">{sub}</dd>}
    </div>
  )
}

/**
 * Pencere hücresi. Taze veride "bu ay başladı"; bayat veride bu sayı bilinemez
 * (derlemeden sonra başlayanlar veride yok) — yerine BİLİNEN bitiş tarihlerinden
 * sayılan "N gün içinde bitiyor" gösterilir.
 */
function WindowFact({ stats, freshness }) {
  if (canCountRecentStarts(freshness)) {
    return <Fact value={stats.startedThisMonth} label="Bu ay başladı" />
  }
  return (
    <Fact
      value={stats.endingSoon ?? 0}
      label={`${ENDING_SOON_DAYS} gün içinde bitiyor`}
      sub="bitişi bilinenlerden"
    />
  )
}

/**
 * Sayfa başı — başlık, veri durumu ve türetilebilir gerçek sayılar. Uydurma yok.
 * @param {{
 *   stats: { active:number, startedThisMonth:number, endingSoon?:number, companies:number,
 *     bes:number, hayat:number, marka:number, topReward:object|null },
 *   isSampleData: boolean,
 *   freshness?: { isStale:boolean, ageDays:number|null },
 *   generatedAt?: string|null,
 * }} props
 */
export default function Masthead({ stats, isSampleData, freshness = null, generatedAt = null }) {
  const { active, companies, bes, hayat, marka, topReward } = stats
  const hasMarka = marka > 0
  const isStale = Boolean(freshness?.isStale && generatedAt)
  const status = isSampleData
    ? 'Örnek veri'
    : isStale
      ? `Veri ${formatDate(generatedAt)} tarihli`
      : 'Güncel veri'

  return (
    <section className="masthead" aria-labelledby="masthead-title">
      <div className="container masthead__inner">
        <p className="masthead__status">
          <span className="masthead__dot" data-stale={isSampleData || isStale} aria-hidden="true" />
          {status} · {TRACKED_INSURERS.length} firma izleniyor
        </p>
        {/* Sayfanın h1'i App'te (görünmez); bu bölüm başlığıdır. */}
        <h2 id="masthead-title" className="masthead__title">
          BES ve hayat sigortası kampanyaları
        </h2>

        <dl className="masthead__facts">
          <Fact value={active} label="Aktif kampanya" tone="lead" />
          <Fact value={companies} label="Kampanyalı firma" sub={`${TRACKED_INSURERS.length} firma izleniyor`} />
          <WindowFact stats={stats} freshness={isStale ? freshness : null} />
          {topReward && (
            <Fact value={formatTRY(topReward.amount)} label={topRewardLabel(topReward)} sub={topReward.insurer} />
          )}
          <Fact
            value={hasMarka ? `${bes} / ${hayat} / ${marka}` : `${bes} / ${hayat}`}
            label={hasMarka ? 'BES / Hayat / Ayrıcalık' : 'BES / Hayat'}
          />
        </dl>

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
