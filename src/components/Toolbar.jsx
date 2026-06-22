import { useRef, useState } from 'react'
import Magnetic from '../motion/Magnetic.jsx'
import Ripple from '../motion/Ripple.jsx'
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

const FilterIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="toolbar__toggle-icon">
    <path d="M4 6h16M7 12h10M10 18h4" />
  </svg>
)

const CaretIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="toolbar__toggle-caret">
    <path d="M6 9l6 6 6-6" />
  </svg>
)

/**
 * Komut satırı: arama + kategori segmenti + şirket/tür + canlı sonuç + dışa
 * aktar. Mobilde kategori/şirket/tür açılır-kapanır panele girer (sayfayı
 * kaplamasın); masaüstünde panel `display:contents` ile tek satıra akar.
 * Tüm sayımlar/seçenekler App'te hesaplanıp prop ile gelir.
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
  query,
  onQuery,
  resultCount,
  totalCount,
  activeFilters = [],
  onReset,
  onExport,
}) {
  const [open, setOpen] = useState(false)
  const toggleRef = useRef(null)
  const activeCount = activeFilters.length

  return (
    <section id="filtreler" className="toolbar" aria-label="Kampanya araçları">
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

        {/* Mobil: filtre aç/kapat (masaüstünde gizli) */}
        <button
          ref={toggleRef}
          type="button"
          className="toolbar__toggle"
          aria-expanded={open}
          aria-controls="toolbar-panel"
          onClick={() => setOpen((o) => !o)}
        >
          <FilterIcon />
          Filtrele
          {activeCount > 0 && (
            <span className="toolbar__toggle-badge tabular" aria-hidden="true">
              {activeCount}
            </span>
          )}
          <CaretIcon />
        </button>

        {/* Açılır panel: kategori + şirket/tür (masaüstünde her zaman açık) */}
        <div className="toolbar__panel" id="toolbar-panel" data-open={open}>
          <div className="seg" role="group" aria-label="Kategori filtresi">
            {categories.map((c) => (
              <Ripple key={c.id}>
                <button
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
              </Ripple>
            ))}
          </div>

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
          </div>
        </div>

        {/* Mobil (panel kapalıyken): aktif filtreler görünür ve tek dokunuşla
            kaldırılabilir token'lar — durum kaybolmaz. Masaüstünde CSS gizler
            (panel zaten açık; orada saf tekrar olurdu). */}
        {!open && activeFilters.length > 0 && (
          <ul className="toolbar__tokens" aria-label="Aktif filtreler">
            {activeFilters.map((f) => (
              <li key={f.id} className="toolbar__token-item">
                <button
                  type="button"
                  className="toolbar__token"
                  onClick={() => {
                    f.onRemove()
                    // Son token kaldırılınca odak boşa düşmesin
                    toggleRef.current?.focus()
                  }}
                  aria-label={`${f.label} filtresini kaldır`}
                >
                  {f.label}
                  <span className="toolbar__token-x" aria-hidden="true">
                    ×
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* Yardımcı: canlı sayı + tek buton */}
        <p className="toolbar__count" aria-hidden="true">
          <strong className="tabular">{resultCount}</strong>
          <span className="toolbar__count-unit label">sonuç</span>
        </p>

        {/* Sıfır sonuçta kurtarma tetiği — grid'in altındaki EmptyState'i
            beklemeden, sayacın hemen yanında */}
        {resultCount === 0 && (activeFilters.length > 0 || query) && (
          <Magnetic strength={0.4}>
            <Ripple>
              <button type="button" className="toolbar__clear toolbar__reset" onClick={onReset}>
                filtreleri sıfırla
              </button>
            </Ripple>
          </Magnetic>
        )}

        <Magnetic strength={0.4}>
          <Ripple>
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
          </Ripple>
        </Magnetic>
      </div>
    </section>
  )
}
