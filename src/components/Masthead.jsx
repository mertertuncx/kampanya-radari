import { useCountUp } from '../hooks/useCountUp.js'
import { TRACKED_INSURERS } from '../data/insurers.js'
import { formatTRY } from '../lib/campaigns.js'
import RadarDial from './RadarDial.jsx'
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
      <span className="readout__value tabular" ref={animate ? ref : undefined}>
        {animate ? shown : value}
      </span>
      <span className="readout__label label">{label}</span>
      {sub && <span className="readout__sub mono">{sub}</span>}
    </div>
  )
}

/**
 * Komuta güvertesi — merkezde radar kadranı (RadarDial): aktif kampanya sayısı
 * ortada, izlenen firmalar çevrede, sweep geçtikçe parlarlar. Altında gerçek
 * sayı readout şeridi. Yalnız türetilebilir gerçek sayılar; uydurma yok.
 * @param {{
 *   stats: { active:number,total:number,endingSoon:number,companies:number,
 *     bes:number,hayat:number,topInsurer:object|null,topType:object|null,scanned:number|null },
 *   isSampleData: boolean,
 *   onSelectInsurer?: (insurer:string)=>void,
 * }} props
 */
export default function Masthead({ stats, isSampleData, onSelectInsurer }) {
  const {
    active,
    startedThisMonth,
    companies,
    bes,
    hayat,
    sadakat,
    topInsurer,
    topType,
    topReward,
  } = stats
  // Sadakat 3. üst kategori — yalnız veride varsa şeride eklenir (örnek veride 0).
  const hasSadakat = sadakat > 0

  return (
    <section className="masthead" aria-labelledby="masthead-title">
      <div className="container masthead__inner">
        <div className="masthead__head">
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
        </div>

        <RadarDial count={active} onSelectInsurer={onSelectInsurer} />

        <div className="masthead__readouts">
          <Readout value={startedThisMonth} label="bu ay başladı" sub="yeni" count />
          <Readout
            value={companies}
            label="aktif firma"
            sub={`${TRACKED_INSURERS.length} izleniyor`}
            count
          />
          {topReward && (
            <Readout
              value={formatTRY(topReward.amount)}
              label="en yüksek ödül"
              sub={topReward.insurer}
              tone="amber"
            />
          )}
          <Readout
            value={
              <>
                <span className="readout__bes">{bes}</span>
                <span className="readout__split-sep"> / </span>
                <span className="readout__hayat">{hayat}</span>
                {hasSadakat && (
                  <>
                    <span className="readout__split-sep"> / </span>
                    <span className="readout__sadakat">{sadakat}</span>
                  </>
                )}
              </>
            }
            label={hasSadakat ? 'BES / Hayat / Sadakat' : 'BES / Hayat'}
            tone="split"
          />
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
