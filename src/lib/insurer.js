/**
 * Sigorta şirketi kimliği — logosuz, deterministik renk + monogram.
 * Aynı şirket her zaman aynı rengi alır (slug → OKLCH hue), böylece grid'de
 * marka tanınırlığı ve görsel çeşitlilik oluşur.
 */

/** Basit deterministik FNV-1a hash (slug → 0..2^32-1). */
function hash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Şirket adından 1-2 harfli monogram üretir (ör. "Anadolu Hayat" → "AH"). */
export function monogram(name) {
  const words = (name || '')
    .replace(/[^\p{L}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!words.length) return '?'
  const first = words[0][0]
  const second = words.length > 1 ? words[1][0] : ''
  return (first + second).toLocaleUpperCase('tr')
}

/**
 * Slug'tan deterministik OKLCH renkleri döndürür (ön plan + zemin).
 * @param {string} slug
 * @returns {{ hue: number, fg: string, bg: string }}
 */
export function insurerColor(slug) {
  const hue = hash(slug || 'x') % 360
  return {
    hue,
    fg: `oklch(42% 0.11 ${hue})`,
    bg: `oklch(93% 0.05 ${hue})`,
  }
}

/**
 * Self-hosted firma logoları (public/logos/). Yalnız kullanılabilir kare/uygun
 * marka işareti olan firmalar listelenir; olmayanlar monogram rozetine düşer.
 * Yeni logo eklemek için: dosyayı public/logos/'a koy + buraya bir satır ekle.
 */
const LOGO_FILES = {
  agesa: 'agesa.png',
  allianz: 'allianz.png',
  'anadolu-hayat': 'anadolu-hayat.png',
  'garanti-emeklilik': 'garanti-emeklilik.png',
  metlife: 'metlife.png',
  'qnb-sigorta': 'qnb-sigorta.png',
  'turkiye-hayat': 'turkiye-hayat.png',
  'turkiye-sigorta': 'turkiye-sigorta.png',
}

/**
 * Firma slug'ı için self-hosted logo yolu; yoksa null (monogram fallback).
 * @param {string} slug
 * @returns {string|null}
 */
export function logoUrl(slug) {
  const file = slug && LOGO_FILES[slug]
  return file ? `/logos/${file}` : null
}
