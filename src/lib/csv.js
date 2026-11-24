/**
 * CSV dışa aktarma — saf yardımcılar (DOM'suz; indirme bileşen katmanında).
 *
 * Varsayılan biçim Türkçe bölgesel ayarlı Excel içindir: liste ayırıcı ';',
 * ondalık ','. Virgülle ayrılmış + noktalı ondalık dosya TR Excel'de çift tıkla
 * açılınca her satır tek sütuna düşer; içe aktarmada '.' binlik/tarih ayırıcı
 * sanılır (2.33 → 233, 3.12 → 3 Aralık). `sep=` ipucu bilinçli olarak YAZILMAZ —
 * Excel o satırı görünce UTF-8 BOM'u yok sayıp Türkçe harfleri bozar.
 *
 * Formül enjeksiyonu (CSV injection) koruması: '=', '+', '-', '@' (ve sekme /
 * satır başı) ile başlayan METİN hücresi Excel/Sheets'te formül olarak
 * çalıştırılabilir. Böyle hücrelerin başına tek tırnak eklenir → metin olarak
 * kalır. Sayı tipindeki değerler (ör. -12,4 getiri) formül değildir; tırnak onları
 * metne çevirip sıralamayı bozardı → yalnız ondalık ayırıcısı yerelleştirilir.
 */

const FORMULA_START = /^[=+\-@\t\r]/

/** Türkçe Excel: liste ayırıcı ';', ondalık ','. */
export const CSV_TR = Object.freeze({ delimiter: ';', decimal: ',' })

// En kısa geri-dönüşlü ondalık yazım, üs gösterimi ve binlik ayırıcı OLMADAN
// (1e-7 → "0.0000001"; binlik ayırıcı TR'de ondalıkla karışırdı).
const PLAIN_NUMBER = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  maximumFractionDigits: 20,
})

/**
 * @param {number} n
 * @param {string} decimal
 * @returns {string} sonlu değilse boş
 */
function formatNumber(n, decimal) {
  if (!Number.isFinite(n)) return ''
  const plain = PLAIN_NUMBER.format(n)
  return decimal === '.' ? plain : plain.replace('.', decimal)
}

/**
 * @param {unknown} value
 * @param {{decimal?: string}} [opts]
 * @returns {string} tırnaklı, kaçışlı ve formül-güvenli CSV hücresi
 */
export function csvCell(value, { decimal = CSV_TR.decimal } = {}) {
  if (typeof value === 'number') return `"${formatNumber(value, decimal)}"`
  const raw = value == null ? '' : String(value)
  const safe = FORMULA_START.test(raw) ? `'${raw}` : raw
  return `"${safe.replace(/"/g, '""')}"`
}

/**
 * @param {ReadonlyArray<{key:string, label:string, csv?:(v:unknown, row:object)=>unknown}>} columns
 * @param {ReadonlyArray<object>} rows
 * @param {{delimiter?: string, decimal?: string}} [opts]  varsayılan: CSV_TR
 * @returns {string}
 */
export function buildCsv(columns, rows, { delimiter = CSV_TR.delimiter, decimal = CSV_TR.decimal } = {}) {
  const cell = (v) => csvCell(v, { decimal })
  const head = columns.map((c) => cell(c.label)).join(delimiter)
  const body = rows
    .map((r) => columns.map((c) => cell(c.csv ? c.csv(r[c.key], r) : r[c.key])).join(delimiter))
    .join('\n')
  return `${head}\n${body}`
}
