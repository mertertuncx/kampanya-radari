/**
 * Kampanya ızgarasının masaüstü (≥1024px, 8 sütun) bento düzeni — saf yardımcı.
 * "Geniş açı" (2026-11-29): satırda 4 bilet.
 *
 * Ritim: 1. satır = spotlight (4) + 2 kart (2+2); sonra satırlar sırayla 4 normal
 * bilet (2+2+2+2) ve 2 geniş bilet (4+4). Son satır eksik kalırsa TAMAMLANIR —
 * tek kart tam genişlik (8); normal satırda 2 kart → 4+4, 3 kart → 2+2+4. Kart
 * sayısı ne olursa olsun hiçbir satırda boş hücre kalmaz.
 */

export const BENTO_COLUMNS = 8

/** Span türü → kaç sütun kapladığı (CampaignGrid.css ile hizalı). */
export const BENTO_SPAN_COLS = Object.freeze({ featured: 4, normal: 2, wide: 4, full: 8 })

const ROW_PATTERNS = [
  { kind: 'normal', size: 4 },
  { kind: 'wide', size: 2 },
]

/** Eksik kalan son satırı tam dolduran span'ler. */
function closingRow(take) {
  if (take === 1) return ['full']
  if (take === 2) return ['wide', 'wide']
  return ['normal', 'normal', 'wide'] // 3 kart: 2+2+4
}

/**
 * @param {number} count  ızgarada GÖSTERİLEN kart sayısı
 * @returns {Array<'featured'|'normal'|'wide'|'full'>} kart sırasıyla span türleri
 */
export function bentoSpans(count) {
  if (!(count > 0)) return []
  if (count === 1) return ['full']
  if (count === 2) return ['wide', 'wide']
  const spans = ['featured', 'normal', 'normal']
  let row = 0
  while (spans.length < count) {
    const { kind, size } = ROW_PATTERNS[row % ROW_PATTERNS.length]
    const take = Math.min(size, count - spans.length)
    const next = take === size ? Array.from({ length: size }, () => kind) : closingRow(take)
    spans.push(...next)
    row += 1
  }
  return spans
}
