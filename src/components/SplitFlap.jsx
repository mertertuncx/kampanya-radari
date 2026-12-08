/**
 * Split-flap text: the page's one authored motion (styles/motion.css). Each
 * character is its own flap and drops into place from the top hinge, left to
 * right, the way a departures board settles. Cells are keyed by index, so a new
 * `text` alone only animates new trailing cells: remount with a new `key` to
 * replay the whole value.
 *
 * Accessibility: the flaps are aria-hidden; the whole value is exposed once as
 * visually hidden text, so a screen reader reads "₺100.000", not nine letters.
 * With prefers-reduced-motion the flaps are plain static text.
 *
 * @param {{ text: string|number, className?: string, step?: number }} props
 * `step` = delay between flaps in ms (default 38).
 */
export default function SplitFlap({ text, className = '', step = 38 }) {
  const value = String(text)
  return (
    <span className={`flap ${className}`.trim()}>
      <span className="visually-hidden">{value}</span>
      <span className="flap__cells" aria-hidden="true">
        {[...value].map((ch, i) => (
          <span
            // Index keys are correct here: a flap IS its position on the board.
            key={i}
            className="flap__cell"
            data-space={ch === ' ' || undefined}
            style={{ '--flap-delay': `${i * step}ms` }}
          >
            {ch}
          </span>
        ))}
      </span>
    </span>
  )
}
