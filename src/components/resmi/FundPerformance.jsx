import { useMemo, useState } from 'react'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import { sortFundsByReturn, formatPercentSigned } from '../../lib/official.js'

const PERIODS = [
  { id: 'r1y', label: '1 Yıl' },
  { id: 'r3y', label: '3 Yıl' },
  { id: 'r5y', label: '5 Yıl' },
]
const TOP_N = 8

/**
 * Resmî emeklilik (EMK) fonu getirileri — TEFAS'tan. Seçili döneme (1y/3y/5y)
 * göre en yüksek getirili fonlar; izlenen sigortacı etiketli (eşleşmeyen → "Diğer").
 * CSS bar (compositor-dostu scaleX), gerçek getiri yüzdesi metin (bar aria-hidden).
 * VERİ KAHRAMAN: yalnız TEFAS gerçek getirisi; atıf zorunlu. Fon yoksa null.
 * @param {{funds:Array}} props
 */
export default function FundPerformance({ funds = [] }) {
  const [period, setPeriod] = useState('r1y')
  const shortBySlug = useMemo(
    () => new Map(TRACKED_INSURERS.map((i) => [i.slug, i.short])),
    [],
  )
  const top = useMemo(
    () =>
      sortFundsByReturn(funds, period)
        .filter((f) => typeof f[period] === 'number' && Number.isFinite(f[period]))
        .slice(0, TOP_N),
    [funds, period],
  )

  if (!funds.length) return null
  const max = Math.max(1, ...top.map((f) => f[period] || 0))
  const periodLabel = PERIODS.find((p) => p.id === period)?.label ?? ''

  return (
    <div className="fund-perf">
      <div className="fund-perf__head">
        <h3 className="fund-perf__title label">Resmî emeklilik fonu getirileri</h3>
        <div className="fund-perf__periods" role="group" aria-label="Getiri dönemi">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="fund-perf__period"
              aria-pressed={period === p.id}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <ol className="fund-perf__list">
        {top.map((f, i) => {
          const tag = f.slug ? shortBySlug.get(f.slug) : null
          const w = Math.max(0, (f[period] || 0) / max)
          return (
            <li key={f.code} className="fund-row" data-tracked={Boolean(tag)}>
              <span className="fund-row__rank mono">{i + 1}</span>
              <span className="fund-row__name">
                <span className="fund-row__insurer">{tag || 'Diğer kurucu'}</span>
                <span className="fund-row__cat mono">{f.category || f.code}</span>
              </span>
              <span className="fund-row__track" aria-hidden="true">
                <span className="fund-row__bar" style={{ '--w': w }} />
              </span>
              <span className="fund-row__val tabular">{formatPercentSigned(f[period])}</span>
            </li>
          )
        })}
      </ol>
      <p className="fund-perf__note">
        TEFAS verisine göre en yüksek {periodLabel.toLocaleLowerCase('tr')} getirili{' '}
        {top.length} emeklilik fonu. Bilgilendirme amaçlıdır, yatırım tavsiyesi değildir.
      </p>
    </div>
  )
}
