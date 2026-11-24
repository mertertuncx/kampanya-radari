/**
 * Tam emeklilik fonu tablosu (399 fon, tüm alanlar) — yalnız lazy "Tüm resmî veri
 * tablosu" bileşeni (DataTable) import eder; bu sayede ağırlık ana bundle'a değil,
 * lazy chunk'a gider. `scripts/fetch-funds.mjs` üretir (data-as-code).
 *
 * @typedef {Object} TableFund
 * @property {string} code, name, category
 * @property {string|null} risk, slug
 * @property {number|null} r1a, r3a, r6a, ytd, r1y, r3y, r5y, fundSize, investors
 */
const generatedModules = import.meta.glob('./funds-table.generated.json', { eager: true })
const generated = Object.values(generatedModules)[0]?.default ?? null

/** Tüm EMK fonları (kırpılmamış). Yoksa boş dizi. */
export const allFunds = generated?.funds ?? []

/** Tablo verisinin TEFAS günü (YYYY-MM-DD) — yoksa null. Taşınan alanlar
 *  satır bazında `carried`/`carriedFrom` ile işaretlidir (bkz. lib/official.js). */
export const allFundsAsOf = generated?.asOf ?? null

export default allFunds
