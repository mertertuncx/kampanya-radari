import { useFilterPanel } from './app/useFilterPanel.js'
import Pictogram from './Pictogram.jsx'
import SplitFlap from './SplitFlap.jsx'
import './Toolbar.css'
import './Toolbar.compact.css'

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

function SearchField({ query, onQuery, searchRef }) {
  const clear = () => {
    onQuery('')
    // Düğme kaybolur → odak <body>'ye düşmesin, arama kutusunda kalsın.
    searchRef?.current?.focus()
  }
  return (
    <div className="toolbar__search">
      <SearchIcon />
      <input
        ref={searchRef}
        type="search"
        className="toolbar__input"
        placeholder="Şirket, ürün veya ödül ara…"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        aria-label="Kampanyalarda ara"
      />
      {query && (
        <button type="button" className="toolbar__clear" onClick={clear}>
          temizle<span className="visually-hidden"> (aramayı)</span>
        </button>
      )}
    </div>
  )
}

function CategorySeg({ categories, filter, onFilter }) {
  return (
    <div className="seg" role="group" aria-label="Kategori filtresi">
      {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className="seg__chip"
            data-id={c.id}
            data-active={filter === c.id}
            aria-pressed={filter === c.id}
            // Canlı veride hiç kampanyası olmayan kategori seçilemez (boş ızgara yok)
            disabled={c.count === 0 && filter !== c.id}
            onClick={() => onFilter(c.id)}
          >
            {c.id !== 'all' && <Pictogram name={c.id} className="seg__picto" />}
            <span className="seg__chip-label">{c.label}</span>
            <span className="seg__count tabular">{c.count}</span>
          </button>
      ))}
    </div>
  )
}

/* Select değişimi paneli KAPATMAZ ve geçiş/kaydırma tetiklemez: klavyede ok tuşu
   her adımda change atar; kontrol yerinde kalmalı. Sayımlar diğer aktif
   filtreleri yansıtır; sıfır sonuç verecek şirket seçilemez (seçiliyse kalır). */
function FieldSelects({ insurers, insurer, onInsurer, types, type, onType, totalCount }) {
  return (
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
            <option key={i.insurer} value={i.insurer} disabled={i.count === 0 && i.insurer !== insurer}>
              {i.insurer} ({i.count})
            </option>
          ))}
        </select>
      </label>

      <label className="toolbar__field">
        <span className="toolbar__field-label label">Tür</span>
        <select className="toolbar__select" value={type} onChange={(e) => onType(e.target.value)}>
          <option value="all">Tümü</option>
          {types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label} ({t.count})
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

/* Mobil (panel kapalıyken): aktif filtreler görünür ve tek dokunuşla
   kaldırılabilir token'lar — durum kaybolmaz. Masaüstünde CSS gizler. */
function ActiveTokens({ activeFilters, toggleRef }) {
  return (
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
  )
}

/**
 * Komut satırı: arama + kategori segmenti + şirket/tür + canlı sonuç + dışa
 * aktar. Kompakt düzende (<1024px ya da kısa/yatay ekran ≤520px) kategori/
 * şirket/tür açılır-kapanır panele girer (yapışkan çubuk sayfayı kaplamasın);
 * kategori çipi seçilince, Escape'le, odak çubuktan çıkınca ya da belirgin
 * kaydırmada kapanır (davranış: useFilterPanel). Geniş ekranda panel
 * `display:contents` ile satıra akar (≥1280 tek satır). Tüm sayımlar/seçenekler
 * App'te hesaplanıp prop ile gelir.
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
  searchRef,
  resultCount,
  totalCount,
  activeFilters = [],
  onReset,
  onExport,
}) {
  const { open, toggle, close, rootRef, panelRef, toggleRef } = useFilterPanel()
  const activeCount = activeFilters.length
  // Kategori çipi = açık seçim → kompakt panel kapanır, odak "Filtrele"ye döner
  // (gizlenen çipte kalıp <body>'ye düşmez). Geniş ekranda panel hep açık → etkisiz.
  const chooseCategory = (id) => {
    onFilter(id)
    if (open) close()
  }

  return (
    <section id="filtreler" className="toolbar" aria-label="Kampanya araçları" ref={rootRef}>
      <div className="container toolbar__inner">
        <SearchField query={query} onQuery={onQuery} searchRef={searchRef} />

        {/* Kompakt düzen: filtre aç/kapat (geniş ekranda gizli) */}
        <button
          ref={toggleRef}
          type="button"
          className="toolbar__toggle"
          aria-expanded={open}
          aria-controls="toolbar-panel"
          onClick={toggle}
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
        <div className="toolbar__panel" id="toolbar-panel" data-open={open} ref={panelRef}>
          <CategorySeg categories={categories} filter={filter} onFilter={chooseCategory} />
          <FieldSelects
            insurers={insurers}
            insurer={insurer}
            onInsurer={onInsurer}
            types={types}
            type={type}
            onType={onType}
            totalCount={totalCount}
          />
        </div>

        {!open && activeCount > 0 && (
          <ActiveTokens activeFilters={activeFilters} toggleRef={toggleRef} />
        )}

        {/* Yardımcı: canlı sayı + tek buton */}
        <p className="toolbar__count" aria-hidden="true">
          {/* The count flips like a board each time the result set changes. */}
          <strong className="tabular">
            <SplitFlap key={resultCount} text={resultCount} step={24} className="flap--quick" />
          </strong>
          <span className="toolbar__count-unit label">sonuç</span>
        </p>

        {/* Sıfır sonuçta kurtarma tetiği — grid'in altındaki EmptyState'i
            beklemeden, sayacın hemen yanında */}
        {resultCount === 0 && (activeCount > 0 || query) && (
              <button type="button" className="toolbar__clear toolbar__reset" onClick={onReset}>
                filtreleri sıfırla
              </button>
        )}

            {/* Erişilebilir ad görünür metni İÇERİR (WCAG 2.5.3 label-in-name) */}
            <button type="button" className="toolbar__export" onClick={onExport}>
              <DownloadIcon />
              PDF rapor
              <span className="visually-hidden"> — tam sektör raporunu yazdır ya da PDF olarak kaydet</span>
            </button>
      </div>
    </section>
  )
}
