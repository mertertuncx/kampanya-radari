/**
 * Terminal pictograms — solid glyphs on a 24-unit grid, drawn for this page
 * (no icon library, no emoji). One construction rule: filled shapes, 2-unit
 * knock-outs (evenodd), square terminals, the way airport pictograms are cut.
 * They render in `currentColor`; the sign/board around them sets the colour.
 *
 * Categories and campaign types are told apart by pictogram, never by hue.
 */

const GLYPHS = {
  // — Categories —
  // BES: a coin stack that rises step by step (savings building up over years).
  bes: 'M2 18h9v4H2zm0-5h9v4H2zm11 5h9v4h-9zm0-5h9v4h-9zm0-5h9v4h-9zm0-6h9v5h-9z',
  // Hayat: a shield with a heart knocked out (protection for the people you love).
  hayat:
    'M12 2 3 5v6c0 5.6 3.8 9.7 9 11 5.2-1.3 9-5.4 9-11V5l-9-3Zm0 15.2-4-3.9c-1.4-1.4-1.3-3.4.1-4.3 1.2-.8 2.7-.5 3.9.8 1.2-1.3 2.7-1.6 3.9-.8 1.4.9 1.5 2.9.1 4.3l-4 3.9Z',
  // Marka & Ayrıcalık: a three-point crown (member privilege).
  marka: 'M2 7l5 4 5-7 5 7 5-4-2 11H4L2 7Zm2 13h16v2H4z',

  // — Campaign types —
  // Ek katkı: a coin with a plus knocked out.
  'ek-katki':
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 5h2v4h4v2h-4v4h-2v-4H7v-2h4V7Z',
  // Çekiliş: a raffle ticket with side notches and a punched star.
  cekilis:
    'M2 6h20v4a2 2 0 0 0 0 4v4H2v-4a2 2 0 0 0 0-4V6Zm10 2.5-1.1 2.3-2.4.3 1.8 1.6-.5 2.4 2.2-1.2 2.2 1.2-.5-2.4 1.8-1.6-2.4-.3L12 8.5Z',
  // Hediye: a gift box with its ribbon cut through it.
  hediye:
    'M3 8h8v4H3zm10 0h8v4h-8zM4 13h7v9H4zm9 0h7v9h-7zM12 7C10.5 3.5 6.5 3.6 7 6c.2 1 2 1.6 5 1Zm0 0c1.5-3.5 5.5-3.4 5-1-.2 1-2 1.6-5 1Z',
  // İndirim: a price tag with a punched hole and a percent slash.
  indirim:
    'M3 3h9l9 9-9 9-9-9V3Zm4 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm7.8 4.3-6 6 1.4 1.4 6-6-1.4-1.4ZM10 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm4 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
  // Taksit: a card split into three payment blocks.
  taksit: 'M2 5h20v4H2zm0 6h6v8H2zm7 0h6v8H9zm7 0h6v8h-6z',
  // Sadakat: a medal on a ribbon.
  sadakat:
    'M6 2h4l2 5 2-5h4l-3.5 7.2A7 7 0 1 1 9.5 9.2L6 2Zm6 9a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z',
  // Tavsiye: two people side by side.
  tavsiye:
    'M8 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm8 2a2.6 2.6 0 1 1 0 5.2A2.6 2.6 0 0 1 16 5ZM2 21v-5c0-2.8 2.7-5 6-5s6 2.2 6 5v5H2Zm13 0v-5c0-1.4-.4-2.6-1.1-3.6.6-.3 1.3-.4 2.1-.4 3 0 6 1.8 6 4.4V21h-7Z',
  // Hoş geldin: an open door with a step in.
  hosgeldin: 'M4 2h12v20H4V2Zm2 2v16h2V4H6Zm12 3 4 5-4 5v-3h-4v-4h4V7Z',
  // Diğer: the information "i" plate.
  diger: 'M10 3h4v4h-4zm0 6h4v12h-4z',

  // — Wayfinding —
  // Arrow: the signage arrow, pointing right; rotate for other directions.
  arrow: 'M2 10.5h13.2L9.6 4.9 11.7 3 21 12l-9.3 9-2.1-1.9 5.6-5.6H2z',
  // Exit: leave the building (outbound link to the insurer's own page).
  exit: 'M3 3h9v2.5H5.5v13h13V12H21v9H3V3Zm11 0h7v7h-2.5V7.3l-6.6 6.6-1.8-1.8 6.6-6.6H14V3Z',
  // Clock: time left / departures.
  clock:
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 4h2v5.6l3.7 3.7-1.4 1.4-4.3-4.3V6Z',
}

/**
 * @param {{ name: string, title?: string, className?: string, rotate?: 0|90|180|270 }} props
 * `title` makes it an image with an accessible name; without it the glyph is
 * decorative (the text beside it carries the meaning).
 */
export default function Pictogram({ name, title, className = 'picto', rotate = 0 }) {
  const d = Object.hasOwn(GLYPHS, name) ? GLYPHS[name] : GLYPHS.diger
  const a11y = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true }
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="24"
      height="24"
      focusable="false"
      data-rotate={rotate || undefined}
      {...a11y}
    >
      <path d={d} fill="currentColor" fillRule="evenodd" transform={rotate ? `rotate(${rotate} 12 12)` : undefined} />
    </svg>
  )
}
