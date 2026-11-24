import './SectionFallback.css'

/**
 * Bir bölüm (lazy chunk / alt-ağaç) yüklenemediğinde gösterilen dürüst, küçük
 * not. Sayfanın geri kalanı çalışmaya devam eder; isteğe bağlı "yenile" eylemi.
 * @param {{ title: string, children?: import('react').ReactNode, reload?: boolean, compact?: boolean }} props
 */
export default function SectionFallback({ title, children, reload = false, compact = false }) {
  return (
    <div className="section-fallback" role="status" data-compact={compact || undefined}>
      <span className="section-fallback__mark" aria-hidden="true" />
      <div className="section-fallback__body">
        <p className="section-fallback__title">{title}</p>
        {children && <p className="section-fallback__text">{children}</p>}
      </div>
      {reload && (
        <button
          type="button"
          className="section-fallback__action"
          onClick={() => window.location.reload()}
        >
          Sayfayı yenile
        </button>
      )}
    </div>
  )
}
