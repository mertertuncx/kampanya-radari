/**
 * Resmî BES sektör verisi (EGM) — "Sektör Nabzı / Resmî Veri" bölümünün kaynağı.
 *
 * `scripts/fetch-official.mjs` çalıştığında üretilen `src/data/official.generated.json`
 * varsa onu kullanır; yoksa boş/null döner (build KIRILMAZ — bölüm kendini gizler).
 * Üretilen dosya repoda VERSİYONLANIR (data-as-code), kampanya verisiyle aynı desen.
 *
 * Şema:
 * @typedef {Object} OfficialSector
 * @property {string|null} asOf               verinin ait olduğu tarih (YYYY-MM-DD)
 * @property {number|null} participants        toplam katılımcı (OKS dâhil olabilir)
 * @property {string|null} participantsLabel   katılımcı etiketinin açıklaması
 * @property {number|null} totalAssets         toplam fon büyüklüğü (TL)
 * @property {number|null} stateContribution   toplam devlet katkısı (TL)
 * @property {number|null} monthlyGrowthPct    aylık büyüme (%)
 * @property {string}      sourceUrl
 * @property {string}      sourceName
 *
 * @typedef {Object} LicensedCompany
 * @property {string}       name   resmî şirket adı
 * @property {string|null}  slug   eşleşen TRACKED_INSURERS slug'ı (yoksa null)
 */

// Üretilen dosya yoksa glob boş döner — build kırılmaz.
const generatedModules = import.meta.glob('./official.generated.json', { eager: true })
const generated = Object.values(generatedModules)[0]?.default ?? null

/** EGM sektör agregatı (katılımcı/varlık/devlet katkısı) — yoksa null. */
export const officialSector = generated?.sector ?? null

/** Resmî lisanslı emeklilik/hayat şirketleri — yoksa boş dizi. */
export const licensedCompanies = generated?.licensedCompanies ?? []

/**
 * EGM şirket-bazlı otoriter veri (gönüllü katılımcı + OKS + emekli + devlet
 * katkısı, slug eşli) — yoksa boş dizi.
 * @type {Array<{slug:string, participants?:number, oksParticipants?:number,
 *   oksFund?:number, retirees?:number, stateContribution?:number}>}
 */
export const companyStats = generated?.companyStats ?? []

/** Resmî verinin derlenme anı (ISO) — yoksa null. */
export const officialGeneratedAt = generated?.generatedAt ?? null

/** Sektör künyesi VEYA şirket listesi var mı? (yoksa bölüm gizlenir) */
export const hasOfficialData = Boolean(officialSector) || licensedCompanies.length > 0

/** Şirket listesi kaynağı (atıf için). */
export const companySource = {
  url: generated?.companySourceUrl ?? null,
  name: generated?.companySourceName ?? null,
}

export default officialSector
