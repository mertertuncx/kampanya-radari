import { archivedCampaigns } from '../data/campaigns.js'
import { CATEGORY_LABELS, formatDate } from '../lib/campaigns.js'
import './ArchiveLedger.css'

/**
 * Yakın geçmiş defteri — süresi dolan kampanyaların katlanır arşivi
 * (payload `archived`: son ~180 gün, build'de birikir). Kart değil LEDGER:
 * ince çizgili satırlar, küçük-kapital künye — ana ızgarayla yarışmaz.
 * Veri yoksa hiç çizilmez; baskıda gizlenir (print.css).
 */
export default function ArchiveLedger() {
  if (!archivedCampaigns.length) return null
  const items = [...archivedCampaigns].sort((a, b) =>
    (a.endDate ?? '') < (b.endDate ?? '') ? 1 : -1,
  )

  return (
    <section className="archive" aria-labelledby="archive-title">
      <div className="container">
        <details className="archive__details">
          <summary className="archive__summary">
            <span id="archive-title" className="archive__title label">
              Yakın geçmiş · süresi dolan kampanyalar
            </span>
            <span className="archive__count tabular" aria-hidden="true">
              {items.length}
            </span>
            <span className="archive__chevron" aria-hidden="true" />
          </summary>
          <ul className="archive__list">
            {items.map((c) => (
              <li key={c.id} className="archive__row">
                <span className="archive__cat label" data-cat={c.category}>
                  {CATEGORY_LABELS[c.category] ?? c.category}
                </span>
                <span className="archive__main">
                  <span className="archive__insurer">{c.insurer}</span>
                  <a
                    className="archive__name"
                    href={c.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {c.name || c.title}
                  </a>
                </span>
                <span className="archive__date tabular">
                  {c.endDate ? formatDate(c.endDate) : '—'}
                </span>
              </li>
            ))}
          </ul>
          <p className="archive__note">
            Bilgi amaçlı arşivdir; bu kampanyaların katılım süreleri sona ermiştir.
          </p>
        </details>
      </div>
    </section>
  )
}
