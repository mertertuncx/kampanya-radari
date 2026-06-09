import { SORTS } from '../lib/campaigns.js'
import './Toolbar.css'

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="toolbar__search-icon">
    <circle cx="11" cy="11" r="7" />
    <path d="M21 21l-4.3-4.3" />
  </svg>
)

const DownloadIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="toolbar__export-icon">
    <path d="M12 3v11m0 0l-4-4m4 4l4-4" />
    <path d="M5 17v2a2 2 0 002 2h10a2 2 0 002-2v-2" />
  </svg>
)

/**
 * Tek satırlık komut çubuğu: arama + kategori segmenti + şirket + sıralama +
 * canlı sonuç sayısı. Tüm sayımlar/seçenekler App'te hesaplanıp prop ile gelir.
 */
export default function Toolbar({
  categories,
  insurers,
  filter,
  onFilter,
  insurer,
  onInsurer,
  sort,
  onSort,
  query,
  onQuery,
  resultCount,
  totalCount,
  onExport,
}) {
  return (
    <section className="toolbar" aria-label="Kampanya araçları">
      <div className="container toolbar__inner">
        <div className="toolbar__search">
          <SearchIcon />
          <input
            type="search"
            className="toolbar__input"
            placeholder="Şirket, ürün veya ödül ara…"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            aria-label="Kampanyalarda ara"
          />
          {query && (
            <button
              type="button"
              className="toolbar__clear"
              onClick={() => onQuery('')}
              aria-label="Aramayı temizle"
            >
              ×
            </button>
          )}
        </div>

        <div className="seg" role="group" aria-label="Kategori filtresi">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              className="seg__chip"
              data-id={c.id}
              data-active={filter === c.id}
              aria-pressed={filter === c.id}
              onClick={() => onFilter(c.id)}
            >
              {c.label}
              <span className="seg__count tabular">{c.count}</span>
            </button>
          ))}
        </div>

        <label className="toolbar__field">
          <span className="toolbar__field-label">Şirket</span>
          <select
            className="toolbar__select"
            value={insurer}
            onChange={(e) => onInsurer(e.target.value)}
          >
            <option value="all">Tümü ({totalCount})</option>
            {insurers.map((i) => (
              <option key={i.insurer} value={i.insurer}>
                {i.insurer} ({i.count})
              </option>
            ))}
          </select>
        </label>

        <label className="toolbar__field">
          <span className="toolbar__field-label">Sırala</span>
          <select
            className="toolbar__select"
            value={sort}
            onChange={(e) => onSort(e.target.value)}
          >
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>

        <p className="toolbar__count" aria-hidden="true">
          <strong className="tabular">{resultCount}</strong> sonuç
        </p>

        <button
          type="button"
          className="toolbar__export"
          onClick={onExport}
          disabled={resultCount === 0}
          aria-label="Listelenen kampanyaları PDF olarak indir"
        >
          <DownloadIcon />
          PDF indir
        </button>
      </div>
    </section>
  )
}
