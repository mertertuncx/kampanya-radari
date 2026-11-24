import { useInView } from '../../hooks/useInView.js'
import { withPossessiveAccusative } from '../../lib/tr-suffix.js'

/**
 * Kapsam göstergesi — "resmî N şirketten M'sini izliyoruz" yarım-halka gauge.
 * Elde-yazılmış SVG arc (d3 yok); aurora gradient stroke. SVG aria-hidden,
 * gerçek değerler metin → ekran okuyucu için tam erişilebilir. Görünür alana
 * girince dolar; reduced-motion'da anında son hâl (CSS geçişi RM'de kapalı).
 * @param {{coverage:{officialCount:number,matchedCount:number,matchedPct:number}}} props
 */
export default function CoverageGauge({ coverage }) {
  const [ref, inView] = useInView()
  const { officialCount, matchedCount, matchedPct } = coverage
  // Yarım daire yay (pathLength=100 → yüzde dasharray). inView'da pct kadar dolar.
  const offset = inView ? 100 - matchedPct : 100

  return (
    <div className="cov-gauge" ref={ref} data-reveal={inView}>
      <div className="cov-gauge__viz">
        <svg
          className="cov-gauge__svg"
          viewBox="0 0 200 116"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <linearGradient id="cov-grad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--accent)" />
              <stop offset="100%" stopColor="var(--accent-2)" />
            </linearGradient>
          </defs>
          {/* zemin yay */}
          <path
            className="cov-gauge__track"
            d="M 16 100 A 84 84 0 0 1 184 100"
            pathLength="100"
          />
          {/* dolu yay — soldan pct kadar */}
          <path
            className="cov-gauge__fill"
            d="M 16 100 A 84 84 0 0 1 184 100"
            pathLength="100"
            style={{ strokeDashoffset: offset }}
          />
        </svg>
        <div className="cov-gauge__center">
          <span className="cov-gauge__pct tabular">%{matchedPct}</span>
          <span className="cov-gauge__count tabular">
            {matchedCount} / {officialCount}
          </span>
          <span className="cov-gauge__pct-label label">kapsam</span>
        </div>
      </div>
      <p className="cov-gauge__caption">
        Resmî <strong className="tabular">{officialCount}</strong> emeklilik şirketinden{' '}
        <strong className="tabular">{withPossessiveAccusative(matchedCount)}</strong>{' '}
        izliyoruz.
      </p>
    </div>
  )
}
