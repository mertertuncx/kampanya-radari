/**
 * Amblem seti — kategori (BES / Hayat / Ayrıcalık) ve avantaj türü için elle
 * çizilmiş, iki tonlu 64'lük SVG'ler. Çizgi `currentColor` (mürekkep), dolgu
 * `--em-fill` (yönün vurgu rengi). Hepsi aynı çizgi kalınlığında (2.5) ve aynı
 * yuvarlatılmış uçlarla — tek bir el çizmiş gibi. Dekoratif (aria-hidden);
 * anlamı yanındaki metin taşır.
 */
const F = 'var(--em-fill, #e4f43a)'

const ART = {
  // BES: madeni para yığınından filizlenen fide — birikim büyür
  bes: `<ellipse cx="26" cy="50" rx="14" ry="5" fill="${F}"/><path d="M12 50v-6c0 2.8 6.3 5 14 5s14-2.2 14-5v6"/><ellipse cx="26" cy="44" rx="14" ry="5"/><path d="M12 44v-6c0 2.8 6.3 5 14 5s14-2.2 14-5v6"/><ellipse cx="26" cy="38" rx="14" ry="5" fill="${F}"/><path d="M44 52V30"/><path d="M44 36c0-7 5-12 12-12 0 7-5 12-12 12z" fill="${F}"/><path d="M44 30c0-6-4-10-10-10 0 6 4 10 10 10z"/>`,
  // Hayat: kalkan içinde kalp — koruma ve sevdiklerin güvencesi
  hayat: `<path d="M32 8 12 15v15c0 13 8.5 21.5 20 26 11.5-4.5 20-13 20-26V15z" fill="${F}"/><path d="M32 42s-10-6-10-12.5A5.5 5.5 0 0 1 32 26a5.5 5.5 0 0 1 10 3.5C42 36 32 42 32 42z" fill="#fff"/>`,
  // Ayrıcalık: taç — üyelere özel avantaj
  marka: `<path d="M10 44 14 20l11 12 7-16 7 16 11-12 4 24z" fill="${F}"/><path d="M12 52h40"/><circle cx="14" cy="18" r="3"/><circle cx="32" cy="13" r="3"/><circle cx="50" cy="18" r="3"/>`,
  // Ek katkı: kumbaraya düşen artı işaretli para
  'ek-katki': `<path d="M14 30h36v20a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" fill="${F}"/><path d="M10 30h44"/><path d="M26 30v-4h12v4"/><circle cx="32" cy="14" r="8" fill="#fff"/><path d="M32 10v8M28 14h8"/><path d="M26 42h12"/>`,
  // Çekiliş: dönen kafes ve iki top — şans
  cekilis: `<circle cx="28" cy="28" r="18"/><path d="M14 18c8 6 20 6 28 0M14 38c8-6 20-6 28 0M28 10v36"/><path d="M28 46v8M18 56h20"/><circle cx="50" cy="46" r="7" fill="${F}"/><circle cx="40" cy="54" r="5" fill="#fff"/>`,
  // Hediye: fiyonklu kutu
  hediye: `<rect x="12" y="28" width="40" height="26" rx="3"/><rect x="8" y="20" width="48" height="10" rx="3" fill="${F}"/><path d="M32 20v34"/><path d="M32 20c-4-8-14-10-14-4 0 4 8 4 14 4zM32 20c4-8 14-10 14-4 0 4-8 4-14 4z" fill="#fff"/>`,
  // İndirim: yüzde işaretli fiyat etiketi
  indirim: `<path d="M34 8h18a4 4 0 0 1 4 4v18L30 56a4 4 0 0 1-5.7 0L8 39.7A4 4 0 0 1 8 34z" fill="${F}"/><circle cx="46" cy="18" r="3"/><path d="M38 28 24 42"/><circle cx="24" cy="30" r="2.5"/><circle cx="38" cy="40" r="2.5"/>`,
  // Taksit: kart ve üçe bölünmüş ödeme çubuğu
  taksit: `<rect x="8" y="14" width="40" height="28" rx="4"/><path d="M8 22h40M14 34h10"/><rect x="18" y="46" width="11" height="8" rx="2" fill="${F}"/><rect x="31" y="46" width="11" height="8" rx="2"/><rect x="44" y="46" width="11" height="8" rx="2"/>`,
  // Sadakat: kurdeleli yıldız madalya
  sadakat: `<path d="M22 8l6 16M42 8l-6 16"/><circle cx="32" cy="38" r="16" fill="${F}"/><path d="m32 28 3 6.5 7 .8-5.2 4.8 1.5 7L32 43.6l-6.3 3.5 1.5-7-5.2-4.8 7-.8z" fill="#fff"/>`,
  // Tavsiye: konuşma balonu ve iki kişi
  tavsiye: `<circle cx="22" cy="24" r="7"/><path d="M8 52c0-8 6-14 14-14s14 6 14 14"/><path d="M38 10h18v14H46l-5 5v-5h-3z" fill="${F}"/><circle cx="46" cy="36" r="5"/><path d="M38 54c0-5 3.5-9 8-9s8 4 8 9"/>`,
  // Varsayılan: parıltı
  default: `<path d="M32 8c2 12 8 18 20 20-12 2-18 8-20 20-2-12-8-18-20-20 12-2 18-8 20-20z" fill="${F}"/>`,
}

/**
 * @param {string} key  kategori (bes|hayat|marka) ya da tür (ek-katki, cekilis, …)
 * @param {string} [cls]
 * @param {number} [size]
 */
export function emblem(key, cls = 'em', size = 64) {
  const body = ART[key] ?? ART.default
  return `<svg class="${cls}" data-em="${key}" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`
}
