import { useCountUp } from '../../hooks/useCountUp.js'
import { formatDate } from '../../lib/campaigns.js'
import {
  formatCountTR,
  formatTRYCompact,
  formatPercentTR,
} from '../../lib/official.js'

/**
 * Tek sektör künyesi — sayısalsa görünür alanda 0→değer sayar (tabular, CLS yok;
 * reduced-motion'da anında). `format`, ham sayıyı (count-up sırasında ara değeri)
 * okunur metne çevirir. Yüzde gibi ondalıklı/sayılamayan değerler statik gösterilir.
 * Sayaç kopyası aria-hidden; GERÇEK değer görünmez metin olarak hep DOM'dadır
 * (Masthead/OverviewSummary ile aynı sözleşme — ekran okuyucu, sayfa içi arama
 * ve kopyala "0" ya da ara değer görmez).
 */
function SectorStat({ value, format, label, sub, tone = 'default', countable = true }) {
  const isNum = typeof value === 'number' && Number.isFinite(value)
  const animate = countable && isNum
  const [ref, shown] = useCountUp(animate ? Math.round(value) : 0, { durationMs: 900 })
  return (
    <div className="sector-stat" data-tone={tone}>
      {animate ? (
        <span className="sector-stat__value tabular">
          <span ref={ref} aria-hidden="true">
            {format(shown)}
          </span>
          <span className="visually-hidden">{format(value)}</span>
        </span>
      ) : (
        <span className="sector-stat__value tabular">{isNum ? format(value) : '—'}</span>
      )}
      <span className="sector-stat__label label">{label}</span>
      {sub && <span className="sector-stat__sub mono">{sub}</span>}
    </div>
  )
}

/**
 * EGM sektör nabzı künyeleri — yalnız null OLMAYAN gerçek metrikler çizilir
 * (uydurma yok; EGM ana sayfasından derlenen toplam + gönüllü/OKS kırılımı).
 * Hiçbir metrik yoksa null döner.
 * @param {{sector:object}} props
 */
export default function SectorReadouts({ sector }) {
  if (!sector) return null
  const { participants, totalAssets, stateContribution, monthlyGrowthPct, asOf } = sector

  const stats = []
  const pushNum = (key, value, format, label, extra = {}) => {
    if (typeof value === 'number' && Number.isFinite(value))
      stats.push({ key, value, format, label, ...extra })
  }

  pushNum('participants', participants, formatCountTR, 'toplam katılımcı', {
    sub: 'BES + OKS',
  })
  pushNum('assets', totalAssets, formatTRYCompact, 'toplam fon büyüklüğü', {
    tone: 'bes',
  })
  pushNum('state', stateContribution, formatTRYCompact, 'devlet katkısı', {
    tone: 'accent',
  })
  if (typeof monthlyGrowthPct === 'number' && Number.isFinite(monthlyGrowthPct))
    stats.push({
      key: 'growth',
      value: monthlyGrowthPct,
      format: (n) => formatPercentTR(n, { signed: true }),
      label: 'aylık büyüme',
      tone: 'teal',
      countable: false,
    })

  if (!stats.length) return null

  return (
    <div className="sector-readouts">
      {asOf && (
        <p className="sector-readouts__asof mono">
          EGM · <time dateTime={asOf}>{formatDate(asOf)}</time> itibarıyla
        </p>
      )}
      <div className="sector-readouts__grid">
        {stats.map((s) => (
          <SectorStat
            key={s.key}
            value={s.value}
            format={s.format}
            label={s.label}
            sub={s.sub}
            tone={s.tone}
            countable={s.countable}
          />
        ))}
      </div>
    </div>
  )
}
