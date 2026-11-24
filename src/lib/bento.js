/**
 * Kampanya ızgarasının masaüstü (≥1024px, 6 sütun) bento düzeni — saf yardımcı.
 *
 * Ritim: 1. satır = spotlight (4) + kart (2); sonra satırlar sırayla 3 normal
 * kart (2+2+2) ve 2 geniş kart (3+3). Son satır eksik kalırsa TAMAMLANIR — tek
 * kart tam genişlik (6), normal satırda iki kart geniş (3+3) olur. Böylece kart
 * sayısı (daraltılmış/filtrelenmiş/genişletilmiş) ne olursa olsun hiçbir satırda
 * boş yarım hücre kalmaz (eskiden 11 kartta son geniş kart yalnız kalıyordu).
 */

export const BENTO_COLUMNS = 6

/** Span türü → kaç sütun kapladığı (CampaignGrid.css ile hizalı). */
export const BENTO_SPAN_COLS = Object.freeze({ featured: 4, normal: 2, wide: 3, full: 6 })

const ROW_PATTERNS = [
  { kind: 'normal', size: 3 },
  { kind: 'wide', size: 2 },
]

/** Eksik kalan son satırı tam dolduran span'ler. */
function closingRow(take) {
  if (take === 1) return ['full']
  // Normal satırda 2 kart → 3+3; geniş satırda tam boy zaten 2'dir.
  return Array.from({ length: take }, () => 'wide')
}

/**
 * @param {number} count  ızgarada GÖSTERİLEN kart sayısı
 * @returns {Array<'featured'|'normal'|'wide'|'full'>} kart sırasıyla span türleri
 */
export function bentoSpans(count) {
  if (!(count > 0)) return []
  if (count === 1) return ['full']
  const spans = ['featured', 'normal']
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
