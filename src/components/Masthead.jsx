import { useCountUp } from '../hooks/useCountUp.js'
import RadarScope from './RadarScope.jsx'
import './Masthead.css'

/**
 * Tek readout hücresi — count'lu olduğunda görünür alanda 0→değer sayar
 * (tabular, CLS yok; reduced-motion'da anında). Saf sunum.
 */
function Readout({ value, label, sub, tone = 'default', count = false }) {
  const isNum = typeof value === 'number'
  const animate = count && isNum
  const [ref, shown] = useCountUp(animate ? value : 0, { durationMs: 760 })
  return (
    <div className="readout" data-tone={tone}>
      <span
        className="readout__value tabular"
        ref={animate ? ref : undefined}
      >
        {animate ? shown : value}
      </span>
      <span className="readout__label label">{label}</span>
      {sub && <span className="readout__sub mono">{sub}</span>}
    </div>
  )
}

/**
 * Komuta güvertesi — dev kinetik "AKTİF KAMPANYA" sayacı + radar scope +
 * gerçek sayı readout şeridi (bu hafta bitiyor, firma, BES/Hayat, en çok
 * kampanya, öne çıkan tür). Yalnız türetilebilir gerçek sayılar; uydurma yok.
 * Veri App'te hesaplanıp `stats` + `insurers` ile gelir.
 * @param {{
 *   stats: { active:number,total:number,endingSoon:number,companies:number,
 *     bes:number,hayat:number,topInsurer:object|null,topType:object|null,scanned:number|null },
 *   insurers?: Array<{insurer:string,count:number}>,
 *   isSampleData: boolean,
 * }} props
 */
export default function Masthead({ stats, insurers = [], isSampleData }) {
  const {
    active,
    total,
    endingSoon,
    companies,
    bes,
    hayat,
    topInsurer,
    topType,
    scanned,
  } = stats
  const [heroRef, heroShown] = useCountUp(active, { durationMs: 1150 })
  const blips = insurers.map((i) => ({ label: i.insurer, weight: i.count }))

  return (
    <section className="masthead" aria-labelledby="masthead-title">
      <div className="container masthead__inner">
        <div className="masthead__deck">
          <div className="masthead__hero">
            <p className="masthead__status label">
              <span
                className="masthead__status-dot"
                data-sample={isSampleData}
                aria-hidden="true"
              />
              {isSampleData ? 'ÖRNEK SİNYAL' : 'CANLI SİNYAL'}
              <span className="masthead__status-sep" aria-hidden="true">
                ·
              </span>
              {companies} firma izleniyor
            </p>

            <h1 id="masthead-title" className="masthead__title">
              BES &amp; Hayat Sigortası{' '}
              <span className="masthead__title-accent">Kampanya Radarı</span>
            </h1>

            <p className="masthead__count" aria-hidden="true">
              <span className="masthead__count-num tabular" ref={heroRef}>
                {heroShown}
              </span>
            </p>
            <p className="masthead__count-label">
              <span className="masthead__count-lead">aktif kampanya</span>
              <span className="masthead__count-sub mono">
                / {total} toplam sinyal
              </span>
            </p>
          </div>

          <div className="masthead__radar">
            <RadarScope blips={blips} />
            <p className="masthead__radar-cap label" aria-hidden="true">
              {companies} firma · {active} sinyal
            </p>
          </div>
        </div>

        <div className="masthead__readouts">
          <Readout
            value={endingSoon}
            label="14 günde bitiyor"
            tone={endingSoon > 0 ? 'amber' : 'default'}
            sub="aciliyet"
            count
          />
          <Readout
            value={companies}
            label="firma"
            sub={scanned ? `${scanned} taranıyor` : 'izleniyor'}
            count
          />
          <Readout value={`${bes} / ${hayat}`} label="BES / Hayat" tone="split" />
          {topInsurer && (
            <Readout
              value={topInsurer.insurer}
              label="en çok kampanya"
              sub={`${topInsurer.count} sinyal`}
              tone="text"
            />
          )}
          {topType && (
            <Readout
              value={topType.label}
              label="öne çıkan tür"
              sub={`${topType.count} sinyal`}
              tone="text"
            />
          )}
        </div>

        {isSampleData && (
          <p className="masthead__notice" role="status">
            <span className="masthead__notice-kicker label">NOT</span>
            Örnek veriler gösteriliyor. Gerçek kampanyalar, ilgili şirket
            sayfalarının bağlantıları eklenip <code>npm run fetch:campaigns</code>{' '}
            çalıştırıldığında otomatik yüklenecek.
          </p>
        )}
      </div>
    </section>
  )
}
