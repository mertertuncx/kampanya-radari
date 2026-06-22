/**
 * Sosyal Nabız ince-stroke SVG ikonları — terminal estetiği (emoji yerine,
 * tek-renk currentColor, aria-hidden). Tipografik glyph'ler (▶ ▣ ◆ ⬡ →) ayrı.
 */
const base = {
  className: 'pulse-ico',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}

export function HeartIcon() {
  return (
    <svg {...base} width="13" height="13">
      <path d="M20.8 5.7a4.6 4.6 0 0 0-6.5 0L12 8l-2.3-2.3a4.6 4.6 0 1 0-6.5 6.5L12 21l8.8-8.8a4.6 4.6 0 0 0 0-6.5z" />
    </svg>
  )
}

export function CommentIcon() {
  return (
    <svg {...base} width="13" height="13">
      <path d="M21 11.5a8 8 0 0 1-11.6 7.1L4 20.5l1.9-5.4A8 8 0 1 1 21 11.5z" />
    </svg>
  )
}

export function CheckIcon() {
  return (
    <svg {...base} width="12" height="12" strokeWidth={2.6}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}
