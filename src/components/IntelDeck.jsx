import { useInView } from '../hooks/useInView.js'
import { typesOf } from '../lib/campaigns.js'
import './IntelDeck.css'

/**
 * Sinyal dağılımı bandı — kampanyaların TÜR dağılımı (gerçek veriden, typesOf).
 * Tam-en koyu bir band olarak çizilir (bordered-panel yığınını kırar; sayfa
 * ritmi). Barlar görünür alana girince @property --pct ile gerçek interpolasyonla
 * çizilir (RM'de anında dolu). Tek-ton teal seri (renk = semantik; tür ayrımı
 * uzunlukla verilir, dekoratif renkle değil).
 *
 * NOT: Eski "firma ligi" paneli KALDIRILDI — firma sıralaması tek yetkili
 * kaynak olarak CoverageNetwork'te yaşar (veri tekrarı giderildi).
 * @param {{ campaigns: Array }} props
 */
export default function IntelDeck({ campaigns }) {
  const [ref, inView] = useInView()
  const types = [...typesOf(campaigns)].sort((a, b) => b.count - a.count)
  if (types.length === 0) return null
  const max = Math.max(1, ...types.map((t) => t.count))

  return (
    <section
      className="intel"
      aria-labelledby="intel-kicker"
      ref={ref}
      data-reveal={inView}
    >
      <div className="container intel__inner">
        <h2 id="intel-kicker" className="intel__kicker label">
          Sinyal dağılımı · kampanya türü
        </h2>
        <ul className="intel__bars">
          {types.map((t) => (
            <li className="bar" key={t.id}>
              <span className="bar__label" title={t.label}>
                {t.label}
              </span>
              <span className="bar__track">
                <span
                  className="bar__fill"
                  style={{ '--pct-to': Math.round((t.count / max) * 100) }}
                />
              </span>
              <span className="bar__count tabular mono">{t.count}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
