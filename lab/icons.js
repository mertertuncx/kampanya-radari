/**
 * Kampanya türü ikonları — tek çizgi kalınlığı (1.75), 24'lük ızgara, elle çizildi.
 * currentColor ile boyanır; dekoratif (aria-hidden).
 */
const PATHS = {
  'ek-katki': '<path d="M12 4v16M4 12h16"/><circle cx="12" cy="12" r="9"/>',
  cekilis: '<path d="M4 8h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/><path d="M14 8v10" stroke-dasharray="2 2"/>',
  hediye: '<rect x="4" y="9" width="16" height="11" rx="1"/><path d="M12 9v11M4 13h16M12 9c-2-4-6-4-6-1s4 1 6 1c2 0 6 2 6-1s-4-3-6 1"/>',
  indirim: '<path d="M6 18 18 6"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
  taksit: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h3M13 15h2"/>',
  sadakat: '<path d="m12 4 2.4 5 5.6.8-4 3.9.9 5.5L12 16.6 7.1 19.2l.9-5.5-4-3.9 5.6-.8z"/>',
  tavsiye: '<circle cx="9" cy="9" r="3"/><circle cx="17" cy="11" r="2.5"/><path d="M3 19c0-3 3-5 6-5s6 2 6 5M14 18c.5-2 2-3 3-3 2 0 4 1.5 4 4"/>',
  hosgeldin: '<path d="M4 12h12M12 7l5 5-5 5"/><path d="M19 4v16"/>',
  default: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
}

export function typeIcon(type, cls = 'ic') {
  const body = PATHS[type] ?? PATHS.default
  return `<svg class="${cls}" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`
}
