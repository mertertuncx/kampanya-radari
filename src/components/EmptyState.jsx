import './EmptyState.css'

/**
 * Filtre/arama sonucu boşsa gösterilen markaya uygun durum + sıfırlama eylemi.
 */
export default function EmptyState({ onReset, hasFilters }) {
  return (
    <div className="empty">
      <span className="empty__glyph" aria-hidden="true">
        <svg viewBox="0 0 48 48">
          <circle cx="21" cy="21" r="13" />
          <path d="M30.5 30.5L40 40" />
          <path d="M15 21h12M21 15v12" className="empty__glyph-cross" />
        </svg>
      </span>
      <p className="empty__title">Eşleşen kampanya yok</p>
      <p className="empty__text">
        Aramayı ya da seçili filtreleri değiştirmeyi deneyin.
      </p>
      {hasFilters && (
        <button type="button" className="empty__reset" onClick={onReset}>
          Filtreleri sıfırla
          <span aria-hidden="true">↺</span>
        </button>
      )}
    </div>
  )
}
