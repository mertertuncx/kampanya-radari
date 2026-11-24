import { CATEGORY_LABELS, formatDate } from '../lib/campaigns.js'
import { safeHttpUrl } from '../lib/safe-url.js'
import './ArchiveLedger.css'

/**
 * Yakın geçmiş defteri — süresi dolan kampanyaların katlanır arşivi. Kaynak:
 * payload `archived` (build'de birikir) + RENDER anında süresi dolanlar
 * (App `mergeArchive` ile birleştirip bitiş tarihine göre azalan sıralı verir).
 * Kart değil LEDGER: ince çizgili satırlar, küçük-kapital künye — ana ızgarayla
 * yarışmaz. Veri yoksa hiç çizilmez; baskıda gizlenir (print.css).
 * @param {{ items: Array }} props
 */
export default function ArchiveLedger({ items = [] }) {
  if (!items.length) return null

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
            {items.map((c) => {
              const href = safeHttpUrl(c.sourceUrl)
              const name = c.name || c.title
              return (
                <li key={c.id} className="archive__row">
                  <span className="archive__cat label" data-cat={c.category}>
                    {CATEGORY_LABELS[c.category] ?? c.category}
                  </span>
                  <span className="archive__main">
                    <span className="archive__insurer">{c.insurer}</span>
                    {href ? (
                      <a
                        className="archive__name"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {name}
                      </a>
                    ) : (
                      <span className="archive__name">{name}</span>
                    )}
                  </span>
                  <span className="archive__date tabular">
                    {c.endDate ? formatDate(c.endDate) : '—'}
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="archive__note">
            Bilgi amaçlı arşivdir; bu kampanyaların katılım süreleri sona ermiştir.
          </p>
        </details>
      </div>
    </section>
  )
}
