/**
 * Dış bağlantı güvenliği — saf yardımcı.
 *
 * Boru hattı `sourceUrl`'i zaten http(s) ile sınırlar (`isPublishable`), ama veri
 * repoda elle de düzenlenebilir ve sosyal/partner bağlantıları ayrı yoldan gelir.
 * Render katmanında ikinci kapı: yalnız mutlak http/https adresi `href` olur;
 * `javascript:`, `data:`, göreli ya da bozuk değer → null (bağlantı çizilmez).
 */

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:'])

/**
 * @param {unknown} value
 * @returns {string|null} yalnız http/https mutlak URL ise girdinin kendisi
 */
export function safeHttpUrl(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed)
    return ALLOWED_PROTOCOLS.has(url.protocol) ? trimmed : null
  } catch {
    // Ayrıştırılamayan (göreli/bozuk) değer: bağlantı olarak kullanılmaz.
    return null
  }
}
