/**
 * Tema dağılımı veri-görseli (Graft: Dir C/B) — IntelDeck `.bar` grameri.
 * İlk N tema, @property --pct ile çizilen yatay bar; lider bar sweep-senkron
 * parlar (imza hareket). Bölüm `data-reveal` çizimi tetikler (CSS, §8).
 * @param {{themes:Array<{theme,count,pct}>, totalUnique:number}} props
 */
export default function ThemeBars({ themes, totalUnique }) {
  if (!themes || themes.length === 0) return null
  const more = totalUnique - themes.length

  return (
    <div className="theme-bars-wrap">
      <h3 className="theme-bars__label label">Piyasa ne konuşuyor</h3>
      <ul className="theme-bars">
        {themes.map((t) => (
          <li className="theme-bar" key={t.theme}>
            <span className="theme-bar__name" title={t.theme}>
              {t.theme}
            </span>
            <span className="theme-bar__track">
              <span className="theme-bar__fill" style={{ '--pct-to': t.pct }} />
            </span>
            <span className="theme-bar__count tabular mono">{t.count}</span>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="theme-bars__more mono">+{more} tema daha</p>}
    </div>
  )
}
