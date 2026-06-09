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
 * Tek satırlık komut satırı: arama + kategori segmenti + şirket/tür/sırala +
 * canlı sonuç sayısı + dışa aktar. Tüm sayımlar/seçenekler App'te hesaplanıp
 * prop ile gelir. Görsel dil künyeyle aynı el: kutusuz, çizgiyle çizilmiş.
 */
export default function Toolbar({
  categories,
  insurers,
  types,
  filter,
  onFilter,
  insurer,
  onInsurer,
  type,
  onType,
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
        {/* Birincil: altı çizili arama satırı */}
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
              temizle
            </button>
          )}
        </div>

        {/* Birincil kontrol: kategori segmenti */}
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
              <span className="seg__chip-label">{c.label}</span>
              <span className="seg__count tabular">{c.count}</span>
            </button>
          ))}
        </div>

        {/* İkincil: sessiz açılır alanlar */}
        <div className="toolbar__fields">
          <label className="toolbar__field">
            <span className="toolbar__field-label label">Şirket</span>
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
            <span className="toolbar__field-label label">Tür</span>
            <select
              className="toolbar__select"
              value={type}
              onChange={(e) => onType(e.target.value)}
            >
              <option value="all">Tümü</option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ({t.count})
                </option>
              ))}
            </select>
          </label>

          <label className="toolbar__field">
            <span className="toolbar__field-label label">Sırala</span>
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
        </div>

        {/* Yardımcı: canlı sayı + tek buton */}
        <p className="toolbar__count" aria-hidden="true">
          <strong className="tabular">{resultCount}</strong>
          <span className="toolbar__count-unit label">sonuç</span>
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
