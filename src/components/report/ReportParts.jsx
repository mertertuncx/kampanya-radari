/** PrintReport'un küçük sunum atomları (saf). */

export function BarRow({ label, count, max, accent }) {
  const pct = max > 0 ? Math.round((count / max) * 100) : 0
  return (
    <div className="rep-bar">
      <span className="rep-bar__label">{label}</span>
      <span className="rep-bar__track">
        <span
          className="rep-bar__fill"
          style={{ width: `${pct}%`, background: accent || undefined }}
        />
      </span>
      <span className="rep-bar__count tnum">{count}</span>
    </div>
  )
}

export function Kpi({ label, value, sub }) {
  return (
    <div className="rep-kpi">
      <span className="rep-kpi__label">{label}</span>
      <span className="rep-kpi__value tnum">{value}</span>
      {sub ? <span className="rep-kpi__sub">{sub}</span> : null}
    </div>
  )
}

/** Hostname Türkçe büyük-harf dönüşümüne girmesin (YAPİKREDİ.COM.TR değil). */
export function Host({ children }) {
  return <span lang="en">{children}</span>
}
