/**
 * Önceki günden TAŞINAN TEFAS alanları (saf yardımcılar).
 *
 * Boru hattı (scripts/funds-merge.mjs) TEFAS'ın o gün yayımlamadığı alanları
 * önceki yayından taşır ve satırı işaretler: `carried` (alan grupları, ör.
 * 'returns' | 'investors'), `carriedFrom` (grup → kaynak günü), `carriedAsOf`
 * (en eski kaynak günü; eski satırlarda tek alan). Rapor bu değerleri "X
 * itibarıyla" başlığı altında İŞARETSİZ gösterirse bir gün eski sayıyı o günün
 * verisi gibi sunar — bu modül işareti ve dipnotu besler.
 */

/**
 * @param {{carried?: string[]}} fund
 * @param {string} [group]
 * @returns {boolean}
 */
export function isCarried(fund, group = 'returns') {
  return Array.isArray(fund?.carried) && fund.carried.includes(group)
}

/** Grubun kaynak günü (grup günü yoksa satırın carriedAsOf'u). */
const carriedDay = (fund, group) => fund.carriedFrom?.[group] ?? fund.carriedAsOf ?? null

/**
 * @param {ReadonlyArray<object>} funds
 * @param {string} [group]
 * @returns {{count:number, asOf:string|null}|null}  taşınan yoksa null
 */
export function carriedSummary(funds, group = 'returns') {
  const list = funds.filter((f) => isCarried(f, group))
  if (list.length === 0) return null
  const days = list.map((f) => carriedDay(f, group)).filter(Boolean).sort()
  return { count: list.length, asOf: days[0] ?? null }
}

/**
 * Şirketin "en iyi 1Y" değeri TAŞINMIŞ bir fondan mı geliyor? Değer boru
 * hattında hesaplanır; burada aynı şirketin o değere sahip fonu aranır (aynı
 * veri, aynı yuvarlama). Eşleşme yoksa işaretlenmez (iddia üretilmez).
 * @param {ReadonlyArray<object>} funds
 * @param {string} slug
 * @param {number|null} best
 * @param {string} [period]
 * @returns {boolean}
 */
export function isCompanyBestCarried(funds, slug, best, period = 'r1y') {
  if (best == null || !slug) return false
  return funds.some((f) => f.slug === slug && f[period] === best && isCarried(f, 'returns'))
}
