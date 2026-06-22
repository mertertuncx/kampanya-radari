import Magnetic from '../motion/Magnetic.jsx'
import './EmptyState.css'

/**
 * Filtre/arama sonucu boşsa gösterilen markaya uygun durum + sıfırlama eylemi.
 * Yıllık dili: ince çizgili kare glif, küçük-kapital künye, serif başlık,
 * sessiz küçük-kapital tetik (pill/ikinci buton yok — tek teal stamp disiplini).
 */
export default function EmptyState({ onReset, hasFilters }) {
  return (
    <div className="empty">
      <span className="empty__glyph" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.3-4.3" />
        </svg>
      </span>
      <p className="empty__kicker label">Sonuç yok</p>
      <p className="empty__title">Eşleşen kampanya yok</p>
      <p className="empty__text">
        Aramayı ya da seçili filtreleri değiştirmeyi deneyin.
      </p>
      {hasFilters && (
        <Magnetic strength={0.4}>
          <button type="button" className="empty__reset" onClick={onReset}>
            Filtreleri sıfırla
            <span className="empty__reset-arrow" aria-hidden="true">↺</span>
          </button>
        </Magnetic>
      )}
    </div>
  )
}
