import { useInView } from '../hooks/useInView.js'
import { typesOf, insurersOf } from '../lib/campaigns.js'
import './IntelDeck.css'

// Tür → renk tonu (semantik değil, seri ayrımı: grafik okunurluğu)
const TYPE_TONE = {
  'ek-katki': 'teal',
  bonus: 'violet',
  indirim: 'coral',
  cekilis: 'amber',
  hediye: 'teal',
}

/**
 * İstihbarat güvertesi — gerçek veriden iki data-viz paneli: kampanya türü
 * dağılımı + firma ligi. Barlar görünür alana girince @property --pct ile
 * gerçek interpolasyonlu çizilir (reduced-motion'da anında dolu). Yalnız
 * türetilebilir sayılar; lib helper'larıyla hesaplanır (uydurma yok).
 * @param {{ campaigns: Array }} props
 */
export default function IntelDeck({ campaigns }) {
  const [ref, inView] = useInView()
  const types = [...typesOf(campaigns)].sort((a, b) => b.count - a.count)
  const insurers = [...insurersOf(campaigns)].sort((a, b) => b.count - a.count)
  if (types.length === 0 && insurers.length === 0) return null

  const typeMax = Math.max(1, ...types.map((t) => t.count))
  const insMax = Math.max(1, ...insurers.map((i) => i.count))

  return (
    <section
      className="intel"
      aria-labelledby="intel-kicker"
      ref={ref}
      data-reveal={inView}
    >
      <div className="container intel__inner">
        <h2 id="intel-kicker" className="intel__kicker label">
          İstihbarat · sinyal dağılımı
        </h2>

        <div className="intel__grid">
          {types.length > 0 && (
            <div className="intel__panel">
              <p className="intel__panel-title label">Kampanya türü</p>
              <ul className="bars">
                {types.map((t, i) => (
                  <li
                    className="bar"
                    key={t.id}
                    style={{ '--bi': i }}
                    data-tone={TYPE_TONE[t.id] ?? 'teal'}
                  >
                    <span className="bar__label" title={t.label}>
                      {t.label}
                    </span>
                    <span className="bar__track">
                      <span
                        className="bar__fill"
                        style={{ '--pct-to': Math.round((t.count / typeMax) * 100) }}
                      />
                    </span>
                    <span className="bar__count tabular mono">{t.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {insurers.length > 0 && (
            <div className="intel__panel">
              <p className="intel__panel-title label">Firma ligi</p>
              <ul className="bars">
                {insurers.map((ins, i) => (
                  <li
                    className="bar bar--ranked"
                    key={ins.insurer}
                    style={{ '--bi': i }}
                    data-tone={i === 0 ? 'amber' : 'teal'}
                  >
                    <span className="bar__rank mono" aria-hidden="true">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="bar__label" title={ins.insurer}>
                      {ins.insurer}
                    </span>
                    <span className="bar__track">
                      <span
                        className="bar__fill"
                        style={{ '--pct-to': Math.round((ins.count / insMax) * 100) }}
                      />
                    </span>
                    <span className="bar__count tabular mono">{ins.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
