import { useCountUp } from '../hooks/useCountUp.js'
import './StatCard.css'

/**
 * Tek ledger figür hücresi — kutusuz: arka plan/gölge/yarıçap yok, yalnız
 * asılı indis numarası + tabular figür + küçük-kapital etiket. Saf sunum.
 * `countUp` + sayısal değer → değer görünür alanda 0→gerçek değer sayar
 * (CLS yok: tabular + --cup-ch genişlik rezervi; reduced-motion'da anında).
 * @param {{
 *   value: import('react').ReactNode,
 *   label: string,
 *   sub?: import('react').ReactNode,
 *   index?: string,
 *   tone?: 'teal'|'gold'|'coral'|'neutral'|'muted',
 *   kind?: 'num'|'split'|'text'|'lead',
 *   countUp?: boolean,
 *   countMs?: number,
 *   revealIndex?: number,
 * }} props
 */
export default function StatCard({
  value,
  label,
  sub = null,
  index = null,
  tone = 'neutral',
  kind = 'num',
  countUp = false,
  countMs,
  revealIndex = 0,
}) {
  const isNum = typeof value === 'number'
  const animate = countUp && isNum
  const [cupRef, shown] = useCountUp(animate ? value : 0, { durationMs: countMs })

  return (
    <div
      className="stat-card"
      data-tone={tone}
      data-kind={kind}
      style={{ '--li': revealIndex }}
    >
      {index && (
        <span className="stat-card__index label" aria-hidden="true">
          {index}
        </span>
      )}
      <span
        className="stat-card__value tabular"
        ref={animate ? cupRef : undefined}
        style={animate ? { '--cup-ch': `${String(value).length}ch` } : undefined}
      >
        {animate ? shown : value}
      </span>
      <span className="stat-card__label label">{label}</span>
      {sub && <span className="stat-card__sub tabular">{sub}</span>}
    </div>
  )
}
