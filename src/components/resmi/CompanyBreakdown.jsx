import { useMemo, useState } from 'react'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import {
  mergeCompanyRows,
  formatTRYCompact,
  formatCountTR,
  formatPercentTR,
  formatPercentSigned,
} from '../../lib/official.js'

const METRICS = [
  { id: 'participants', label: 'Katılımcı', fmt: formatCountTR, src: 'EGM' },
  { id: 'oksParticipants', label: 'OKS çalışan', fmt: formatCountTR, src: 'EGM' },
  { id: 'voluntaryFund', label: 'Fon büyüklüğü', fmt: formatTRYCompact, src: 'EGM' },
  { id: 'bestR1y', label: 'En iyi 1Y getiri', fmt: formatPercentSigned, src: 'TEFAS' },
]

/**
 * Şirket başına kırılım — EGM otoriter katılımcı/OKS + TEFAS fon büyüklüğü/getiri,
 * slug ile birleşik. Metrik toggle ile bar + sıralama değişir; isim tıklanır →
 * kampanyalara filtreler. "Katılımcı" = gönüllü BES (OKS hariç, EGM otoriter).
 * @param {{companyStats:Array, byInsurer:object, totalFundSize:number|null,
 *   onSelectInsurer:(name:string)=>void}} props
 */
export default function CompanyBreakdown({
  companyStats = [],
  byInsurer = {},
  totalFundSize = null,
  onSelectInsurer,
}) {
  const [metric, setMetric] = useState('participants')
  const rows = useMemo(
    () => mergeCompanyRows(companyStats, byInsurer, TRACKED_INSURERS, totalFundSize),
    [companyStats, byInsurer, totalFundSize],
  )
  const sorted = useMemo(() => {
    const v = (r) => (Number.isFinite(r[metric]) ? r[metric] : -Infinity)
    return [...rows].sort((a, b) => v(b) - v(a))
  }, [rows, metric])

  if (!rows.length) return null
  const m = METRICS.find((x) => x.id === metric)
  const max = Math.max(1, ...sorted.map((r) => (Number.isFinite(r[metric]) ? r[metric] : 0)))
  const meta = (r) => {
    if (metric === 'voluntaryFund') return formatPercentTR(r.voluntaryShare)
    if (metric === 'participants')
      return r.retirees != null ? `${formatCountTR(r.retirees)} emekli` : ''
    return r.fundCount ? `${r.fundCount} fon` : ''
  }

  return (
    <div className="co-breakdown">
      <div className="co-breakdown__head">
        <h3 className="co-breakdown__title label">Şirket başına</h3>
        <div className="co-breakdown__metrics" role="group" aria-label="Metrik seç">
          {METRICS.map((x) => (
            <button
              key={x.id}
              type="button"
              className="co-breakdown__metric"
              aria-pressed={metric === x.id}
              onClick={() => setMetric(x.id)}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <ol className="co-breakdown__list">
        {sorted.map((r) => {
          const val = r[metric]
          const w = Math.max(0, (Number.isFinite(val) ? val : 0) / max)
          return (
            <li className="co-row" key={r.slug}>
              <button
                type="button"
                className="co-row__name"
                onClick={() => onSelectInsurer?.(r.name)}
                title={`${r.name} — kampanyalarına in`}
              >
                {r.short}
              </button>
              <span className="co-row__track" aria-hidden="true">
                <span className="co-row__bar" style={{ '--w': w }} />
              </span>
              <span className="co-row__val tabular">{m.fmt(val)}</span>
              <span className="co-row__meta mono">{meta(r)}</span>
            </li>
          )
        })}
      </ol>
      <p className="co-breakdown__note">
        Katılımcı, OKS çalışan ve emekli sayıları EGM şirket-bazlı verisinden
        (gönüllü BES = OKS hariç); fon büyüklüğü ve getiri TEFAS’tan. Bilgilendirme
        amaçlıdır, yatırım tavsiyesi değildir.
      </p>
    </div>
  )
}
