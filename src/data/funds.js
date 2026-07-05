/**
 * Resmî emeklilik (EMK) fonu getirileri (TEFAS — Takasbank). Faz 2.
 *
 * `scripts/fetch-funds.mjs` çalıştığında üretilen `src/data/funds.generated.json`
 * varsa onu kullanır; yoksa boş döner (build KIRILMAZ — fon görünümü gizlenir).
 * Üretilen dosya repoda VERSİYONLANIR (data-as-code).
 *
 * Şema:
 * @typedef {Object} Fund
 * @property {string}      code   TEFAS fon kodu
 * @property {string}      name   fon unvanı (kurucu/şirket adı içerebilir)
 * @property {string|null} slug   eşleşen TRACKED_INSURERS slug'ı (yoksa null)
 * @property {number|null} r1y    1 yıl getiri (%)
 * @property {number|null} r3y    3 yıl getiri (%)
 * @property {number|null} r5y    5 yıl getiri (%)
 */

// Üretilen dosya yoksa glob boş döner — build kırılmaz.
const generatedModules = import.meta.glob('./funds.generated.json', { eager: true })
const generated = Object.values(generatedModules)[0]?.default ?? null

/** Tüm EMK fonları (getirileriyle) — yoksa boş dizi. */
export const funds = generated?.funds ?? []

/** Sigortacı bazında özet (fon sayısı/büyüklük/yatırımcı/getiri) — yoksa boş nesne. */
export const fundsByInsurer = generated?.byInsurer ?? {}

/** TEFAS sektör çapraz-kontrol toplamları (fon büyüklüğü/yatırımcı) — yoksa null. */
export const fundsTotals = generated?.totals ?? null

/** Fon verisi derlenme anı / as-of — yoksa null. */
export const fundsGeneratedAt = generated?.generatedAt ?? null
export const fundsAsOf = generated?.asOf ?? null

/** En az bir fon var mı? (yoksa fon görünümü gizlenir) */
export const hasFundData = funds.length > 0

/** TEFAS kaynak künyesi (atıf için). */
export const fundsSource = generated?.source ?? {
  url: 'https://www.tefas.gov.tr',
  name: 'TEFAS — Takasbank',
}

export default funds
