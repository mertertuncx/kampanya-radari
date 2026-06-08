import { insurerColor, monogram } from '../lib/insurer.js'
import './InsurerBadge.css'

/**
 * Logosuz sigorta şirketi rozeti: slug'a göre deterministik renk + monogram.
 */
export default function InsurerBadge({ insurer, slug, size = 'md' }) {
  const { fg, bg } = insurerColor(slug || insurer)
  return (
    <span
      className="insurer-badge"
      data-size={size}
      style={{ '--badge-fg': fg, '--badge-bg': bg }}
      aria-hidden="true"
    >
      {monogram(insurer)}
    </span>
  )
}
