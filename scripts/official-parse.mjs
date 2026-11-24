/**
 * Resmî kaynak HTML'lerinden veri çıkaran SAF parser'lar (yan etkisiz, test
 * edilebilir). Ağ erişimi yok — yalnız HTML string → yapılandırılmış veri.
 *
 * - parseEgmStats:   EGM ana sayfası → BES sektör agregatları (gönüllü/OKS/toplam)
 * - parseSeddkCompanies: SEDDK kuruluşlar → resmî emeklilik şirketi adları
 *
 * İlke: bulunamayan alan `null`/boş — UYDURMA YOK.
 */
import { load } from 'cheerio'

const TR_MONTHS = {
  ocak: '01', şubat: '02', subat: '02', mart: '03', nisan: '04', mayıs: '05',
  mayis: '05', haziran: '06', temmuz: '07', ağustos: '08', agustos: '08',
  eylül: '09', eylul: '09', ekim: '10', kasım: '11', kasim: '11', aralık: '12',
  aralik: '12',
}

/** "17 Haziran 2026" → "2026-06-17" (Türkçe ay adı). Tanınmazsa null. */
function toIso(day, monthName, year) {
  const mm = TR_MONTHS[String(monthName).toLocaleLowerCase('tr')]
  if (!mm) return null
  return `${year}-${mm}-${String(day).padStart(2, '0')}`
}

/** "10,30" + "Milyon"/"Trilyon" → tam sayı (TR ondalık ','; binlik '.'). */
function scaleNumber(raw, unit) {
  const n = parseFloat(String(raw).replace(/\./g, '').replace(',', '.'))
  if (!Number.isFinite(n)) return null
  const mult = /trilyon/i.test(unit) ? 1e12 : /milyon/i.test(unit) ? 1e6 : 1
  return Math.round(n * mult)
}

/**
 * EGM ana sayfasının gömülü BES istatistiklerini çıkarır. Düzen (doğrulandı):
 * as-of tarihi → Gönüllü (Kişi, TL) → Otomatik Katılım (Kişi, TL) → Toplam (Kişi, TL).
 * @param {string} html
 * @returns {{asOf:string|null, participants:number|null, totalAssets:number|null,
 *   voluntaryParticipants:number|null, voluntaryAssets:number|null,
 *   oksParticipants:number|null, oksAssets:number|null}}
 */
export function parseEgmStats(html) {
  const empty = {
    asOf: null,
    participants: null,
    totalAssets: null,
    voluntaryParticipants: null,
    voluntaryAssets: null,
    oksParticipants: null,
    oksAssets: null,
  }
  if (!html) return empty
  const $ = load(html)
  const text = $('body').length ? $('body').text() : $.root().text()
  const flat = text.replace(/\s+/g, ' ')

  const dateM = flat.match(/\((\d{1,2})\s+([A-Za-zçğıöşüÇĞİÖŞÜ]+)\s+(20\d{2})\)/)
  const asOf = dateM ? toIso(dateM[1], dateM[2], dateM[3]) : null

  // İstatistik bloğu as-of işaretinden hemen sonra başlar; sırayla gönüllü/OKS/
  // toplam (Kişi/TL). EGM her değeri İKİ KEZ (masaüstü + mobil DOM) ardışık
  // basar → ardışık AYNI (sayı+birim) tekrarı sökülür, 6 benzersiz değer kalır.
  const start = dateM ? flat.indexOf(dateM[0]) + dateM[0].length : 0
  const block = flat.slice(start, start + 1200)
  const raw = [...block.matchAll(/([\d][\d.,]*)\s*(Milyon|Trilyon)\s*(Kişi|TL)/gi)]
  const matches = []
  let prevKey = null
  for (const m of raw) {
    const key = `${m[1]}|${m[2].toLowerCase()}|${m[3].toLocaleLowerCase('tr')}`
    if (key === prevKey) continue
    prevKey = key
    matches.push(m)
  }
  if (matches.length < 6) return { ...empty, asOf }

  const num = (i) => scaleNumber(matches[i][1], matches[i][2])
  const isKisi = (i) => /kişi/i.test(matches[i][3])
  const isTL = (i) => /tl/i.test(matches[i][3])
  // Beklenen örüntü: [Kişi, TL, Kişi, TL, Kişi, TL]
  if (!(isKisi(0) && isTL(1) && isKisi(2) && isTL(3) && isKisi(4) && isTL(5))) {
    return { ...empty, asOf }
  }

  return {
    asOf,
    voluntaryParticipants: num(0),
    voluntaryAssets: num(1),
    oksParticipants: num(2),
    oksAssets: num(3),
    participants: num(4),
    totalAssets: num(5),
  }
}

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** XML varlıklarını çözer (&amp; → &, &#39; → ') — şirket adı eşlemesi sessizce kaçmasın. */
export function decodeXml(s) {
  return String(s).replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : m
    }
    return XML_ENTITIES[e.toLowerCase()] ?? m
  })
}

/** Bir <ROW> bloğundan etiket içeriğini çeker (yoksa null). */
function tag(block, name) {
  const m = block.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))
  return m ? decodeXml(m[1].trim()) : null
}

/**
 * EGM RPC sayısı → number. EGM düz ondalık nokta ile gönderir ("12703691426.89",
 * "-1500.5", "1E+6"). Bu biçimde OLMAYAN her şey null'dır — eskiden rakam-dışı
 * karakterler silinip "-" → 0, "-1500.5" → 1500.5 (işaret kaybı), "1.234,56" →
 * 1.23456 üretiliyordu ("uydurma yok" ihlali).
 */
export function toNum(s) {
  if (s == null) return null
  const t = String(s).trim()
  if (!/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

// Türkçe büyük/küçük harf duyarsız içerme ("KATKI PAYI" ⊃ "katkı payı"; /i İ/I'yı katlamaz).
const containsTr = (hay, needle) =>
  String(hay ?? '').toLocaleLowerCase('tr').includes(needle.toLocaleLowerCase('tr'))

const PLAUSIBLE_CHANGE = 0.5 // ±%50: sektör agregatı bir günde bundan fazla değişmez

/**
 * Doğrulamasız TLS ile alınan sektör değerleri önceki yayına göre makul mü?
 * Makul değilse açıklama döner (yazılmaz); önceki yoksa/değerler makulse null.
 */
export function implausibleSectorChange(stats, prevSector) {
  if (!stats || !prevSector) return null
  for (const k of ['participants', 'totalAssets']) {
    const a = stats[k]
    const b = prevSector[k]
    if (typeof a !== 'number' || typeof b !== 'number' || b <= 0) continue
    if (Math.abs(a - b) / b > PLAUSIBLE_CHANGE) return `${k}: ${b} → ${a}`
  }
  return null
}

/**
 * EGM BES şirket-bazlı raporu (EGM-01-002, uzun format: ACIKLAMA/TUR/DEGER).
 * TUR kodları → şirket başına metrik haritası. Bilinen kodlar:
 * 01_katilimci (gönüllü BES katılımcı), 02_kat_fon (katılım fonu), 03_dk_fon
 * (devlet katkısı fonu), 05_emekli (emekli sayısı). Bilinmeyen TUR'lar da taşınır.
 * @param {object} json  getReportData yanıtı
 * @returns {Map<string, Record<string, number|null>>} şirket adı → {tur: değer}
 */
export function parseEgmCompanyReport(json) {
  const out = new Map()
  const xml = json?.XmlData || ''
  for (const m of xml.matchAll(/<ROW>([\s\S]*?)<\/ROW>/g)) {
    const block = m[1]
    const name = tag(block, 'ACIKLAMA')
    const tur = tag(block, 'TUR')
    if (!name || !tur) continue
    if (!out.has(name)) out.set(name, {})
    out.get(name)[tur] = toNum(tag(block, 'DEGER'))
  }
  return out
}

/**
 * EGM OKS şirket-bazlı raporu (EGM-02-002, geniş format).
 * @param {object} json
 * @returns {Map<string, {oksFund:number|null, oksStateFund:number|null,
 *   oksParticipants:number|null, oksEmployers:number|null}>}
 */
export function parseEgmOksReport(json) {
  const out = new Map()
  const xml = json?.XmlData || ''
  for (const m of xml.matchAll(/<ROW>([\s\S]*?)<\/ROW>/g)) {
    const block = m[1]
    const name = tag(block, 'SIRKETADI')
    if (!name) continue
    out.set(name, {
      oksFund: toNum(tag(block, 'TOPLAMFONTUTARI')),
      oksStateFund: toNum(tag(block, 'TOPLAMDKFONTUTARI')),
      oksParticipants: toNum(tag(block, 'CALISANSAYISI')),
      oksCertificates: toNum(tag(block, 'SERTIFIKASAYISI')),
      oksEmployers: toNum(tag(block, 'ISVERENSAYISI')),
    })
  }
  return out
}

/**
 * Basit ACIKLAMA/DEGER raporu (ör. EGM-01-004 gönüllü BES fon tutarı).
 * @returns {Map<string, number|null>} şirket adı → değer
 */
export function parseEgmKeyValue(json) {
  const out = new Map()
  const xml = json?.XmlData || ''
  for (const m of xml.matchAll(/<ROW>([\s\S]*?)<\/ROW>/g)) {
    const name = tag(m[1], 'ACIKLAMA')
    if (name) out.set(name, toNum(tag(m[1], 'DEGER')))
  }
  return out
}

/**
 * EGM-01-005 katkı payı raporu (SIRKET/ANA_TUR/TUR/DEGER). Şirket başına TOPLAM
 * katkı payını döndürür (yalnız ANA_TUR'da "Katkı Payı" geçen satırlar; dış
 * aktarım/diğer girişler hariç).
 * @returns {Map<string, number>} şirket adı → toplam katkı payı (TL)
 */
export function parseEgmContributions(json) {
  const out = new Map()
  const xml = json?.XmlData || ''
  for (const m of xml.matchAll(/<ROW>([\s\S]*?)<\/ROW>/g)) {
    const name = tag(m[1], 'SIRKET')
    const anaTur = tag(m[1], 'ANA_TUR') || ''
    if (!name || !containsTr(anaTur, 'katkı payı')) continue
    const v = toNum(tag(m[1], 'DEGER'))
    if (typeof v === 'number') out.set(name, (out.get(name) || 0) + v)
  }
  return out
}

/**
 * EGM-05-012 fon listesi (SPKFONKOD + kurucu/portföy/faiz/segment).
 * @returns {Map<string, {founder:string|null, portfolioManager:string|null,
 *   faiz:string|null, segment:string|null}>} fon kodu → meta
 */
export function parseEgmFundMeta(json) {
  const out = new Map()
  const xml = json?.XmlData || ''
  for (const m of xml.matchAll(/<ROW>([\s\S]*?)<\/ROW>/g)) {
    const code = tag(m[1], 'SPKFONKOD')
    if (!code) continue
    out.set(code, {
      founder: tag(m[1], 'KURUCU_UNVAN'),
      portfolioManager: tag(m[1], 'PORTFOY_TICARET_UNVAN'),
      faiz: tag(m[1], 'FAIZ'),
      segment: tag(m[1], 'FON_SEGMENT'),
    })
  }
  return out
}

/**
 * EGM-05-001 fon işletim gider kesinti oranı (SPKFONKOD/FIGK %).
 * @returns {Map<string, number|null>} fon kodu → gider oranı (%)
 */
export function parseEgmFundFigk(json) {
  const out = new Map()
  const xml = json?.XmlData || ''
  for (const m of xml.matchAll(/<ROW>([\s\S]*?)<\/ROW>/g)) {
    const code = tag(m[1], 'SPKFONKOD')
    if (code) out.set(code, toNum(tag(m[1], 'FIGK')))
  }
  return out
}

/**
 * Resmî veri sağlık kapısı: yayın ancak ÜÇ kaynağın (EGM sektör, SEDDK listesi,
 * EGM şirket RPC) hepsi başarısızsa engellenir; kısmi başarıda başarısız parça
 * önceki yayından taşınır. (Eskiden RPC kapıda yoktu: EGM+SEDDK düşüp RPC
 * geldiğinde taze şirket verisi atılıyordu.) Saf.
 */
export function officialGateBlocks({ sectorOk, seddkOk, rpcOk }) {
  return !sectorOk && !seddkOk && !rpcOk
}

/**
 * Kısmi başarıda başarısız parçayı önceki iyi yayından korur. Saf — log satırları
 * `notes` olarak döner (çağıran basar).
 * @param {{sector:{sector:object|null, ok:boolean}, seddk:{companies:Array, ok:boolean},
 *   rpc:{stats:Array, ok:boolean}}} parts  bu koşunun üç kaynağı
 * @param {object|null} prev  önceki yayın
 * @returns {{sector:object|null, licensedCompanies:Array, companyStats:Array, notes:string[]}}
 */
export function withPrevFallbacks({ sector, seddk, rpc }, prev) {
  const out = { sector: sector.sector, licensedCompanies: seddk.companies, companyStats: rpc.stats, notes: [] }
  if (!sector.ok && prev?.sector) {
    out.sector = prev.sector
    out.notes.push('EGM bu koşuda alınamadı — önceki sektör verisi korundu')
  }
  if (!seddk.ok && prev?.licensedCompanies?.length) {
    out.licensedCompanies = prev.licensedCompanies
    out.notes.push('SEDDK bu koşuda alınamadı — önceki şirket listesi korundu')
  }
  if (!rpc.ok && prev?.companyStats?.length) {
    out.companyStats = prev.companyStats
    out.notes.push('EGM şirket-bazlı bu koşuda alınamadı — önceki veri korundu')
  }
  return out
}

/** EGM şirket-bazlı rapor → yayındaki companyStats alanları (rapor başına). */
export const EGM_COMPANY_FIELDS = {
  bes: ['participants', 'contracts', 'retirees', 'stateContribution'],
  oks: ['oksParticipants', 'oksCertificates', 'oksEmployers', 'oksFund', 'oksStateFund'],
  volFund: ['voluntaryFund'],
  contrib: ['contributions'],
}

/**
 * Ayrıştırılmış dört raporu rapor → [şirket adı, alan yaması] listesine indirger. Saf.
 * @param {{bes:Map, oks:Map, volFund:Map, contrib:Map}} parsed
 */
export function egmCompanyPatches({ bes, oks, volFund, contrib }) {
  return {
    bes: [...bes].map(([name, v]) => [
      name,
      {
        participants: v['01_katilimci'],
        contracts: v['06_sozlesme'],
        retirees: v['05_emekli'],
        stateContribution: v['03_dk_fon'],
      },
    ]),
    oks: [...oks].map(([name, v]) => [name, Object.fromEntries(EGM_COMPANY_FIELDS.oks.map((k) => [k, v[k]]))]),
    volFund: [...volFund].map(([name, v]) => [name, { voluntaryFund: v }]),
    contrib: [...contrib].map(([name, v]) => [name, { contributions: v }]),
  }
}

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** Yamadaki (yalnız `fields`) sonlu sayıları slug kaydına EKLER (EGM aynı grubu iki tüzel kişi listeleyebilir). */
function addNumbers(bySlug, slug, patch, fields) {
  const next = { ...(bySlug.get(slug) ?? {}) }
  for (const k of fields) {
    if (isFiniteNum(patch[k])) next[k] = (next[k] ?? 0) + patch[k]
  }
  bySlug.set(slug, next)
}

/**
 * Bir raporun BAŞARISIZ alanları. Ad etiketi (ACIKLAMA/SIRKETADI) sağlamken DEĞER
 * etiketi/TUR kodu değişirse (CALISANSAYISI, DEGER, '05_emekli' …) satırlar eşleşir
 * ama değerler null gelir — şirket adı saymak bunu görmez. Bu yüzden alan başına
 * kapsam ölçülür: `minCompanies`'ten az slug'da sonlu değeri olan alan başarısızdır.
 * Rapor eşiğin altında eşleştiyse tüm alanları başarısızdır.
 */
function failedFieldsOf(fields, matched, minCompanies) {
  const slugCount = new Set(matched.map(([slug]) => slug)).size
  if (slugCount < minCompanies) return [...fields]
  return fields.filter((k) => new Set(matched.filter(([, p]) => isFiniteNum(p[k])).map(([s]) => s)).size < minCompanies)
}

/** Başarısız alanları önceki yayından slug bazında taşır. */
function carryFailedFields(bySlug, prevStats, fields) {
  for (const prevRow of prevStats ?? []) {
    if (!prevRow?.slug) continue
    const carried = Object.fromEntries(
      fields.filter((k) => typeof prevRow[k] === 'number').map((k) => [k, prevRow[k]]),
    )
    if (Object.keys(carried).length) bySlug.set(prevRow.slug, { ...(bySlug.get(prevRow.slug) ?? {}), ...carried })
  }
}

/** Raporun yayın alanları (bilinmeyen rapor türünde yamalardaki anahtarlar). */
const reportFields = (kind, rows) =>
  EGM_COMPANY_FIELDS[kind] ?? [...new Set(rows.flatMap(([, patch]) => Object.keys(patch ?? {})))]

/**
 * Şirket-bazlı EGM metriklerini RAPOR ve ALAN BAŞINA sağlık denetimiyle birleştirir. Saf.
 * Bir rapor `minCompanies`'ten az izlenen şirketle eşleştiyse (HTTP 200 + hata
 * gövdesi, ad etiketi değişikliği, emekli GUID → boş XmlData) tüm alanları; eşleşip
 * de bir alanı `minCompanies`'ten az şirkette sonlu değer taşıyorsa (DEĞER etiketi/TUR
 * kodu değişikliği) o alan BAŞARISIZ sayılır. Başarısız alanlar önceki companyStats'tan
 * slug bazında taşınır (taze kısmi değerleri yayınlanmaz); sağlam alanların taze
 * değerleri yine yayınlanır. Raporun hiçbir alanı sağlam değilse rapor `ok:false`.
 * Hiç rapor sağlam değilse `companyStats: null` (çağıran önceki yayını korur).
 * @param {Record<string, Array<[string, object]>>} patches  egmCompanyPatches çıktısı
 * @param {{matchSlug:(name:string)=>string|null, prevStats?:Array, minCompanies:number}} opts
 * @returns {{companyStats: Array|null,
 *   reports: Record<string, {ok:boolean, matched:number, failedFields:string[]}>}}
 */
export function buildCompanyStats(patches, { matchSlug, prevStats = [], minCompanies }) {
  const bySlug = new Map()
  const reports = {}
  const failedAll = []
  for (const [kind, rows] of Object.entries(patches)) {
    const fields = reportFields(kind, rows)
    const matched = rows.map(([name, patch]) => [matchSlug(name), patch ?? {}]).filter(([slug]) => slug)
    const failedFields = failedFieldsOf(fields, matched, minCompanies)
    const healthy = fields.filter((k) => !failedFields.includes(k))
    reports[kind] = { ok: healthy.length > 0, matched: new Set(matched.map(([s]) => s)).size, failedFields }
    for (const [slug, patch] of healthy.length ? matched : []) addNumbers(bySlug, slug, patch, healthy)
    failedAll.push(...failedFields)
  }
  if (!Object.values(reports).some((r) => r.ok)) return { companyStats: null, reports }
  carryFailedFields(bySlug, prevStats, failedAll)
  return { companyStats: [...bySlug].map(([slug, v]) => ({ slug, ...v })), reports }
}

/**
 * SEDDK kuruluşlar sayfasından resmî EMEKLİLİK şirketi adlarını çıkarır.
 * Strateji: tablo hücreleri (`<td>`) içinde adı "Emeklilik" geçen + boşluklu +
 * alan-adı OLMAYAN metinler → yalnız emeklilik şirketleri (Sigorta/Hayat-only
 * tüzel kişiler ve web-sitesi sütunu elenir). Tekilleştirilir, sırası korunur.
 * @param {string} html
 * @returns {Array<{name:string}>}
 */
export function parseSeddkCompanies(html) {
  if (!html) return []
  const $ = load(html)
  const seen = new Set()
  const out = []
  $('td').each((_, el) => {
    const t = $(el).text().replace(/\s+/g, ' ').trim()
    if (!t || t.length > 80) return
    // Emeklilik şirketi: adında "emeklilik" geçer, boşluk içerir (şirket adı),
    // alan adı değildir (".com/.tr/.org" yok).
    if (!/emeklilik/i.test(t)) return
    if (!/\s/.test(t)) return
    if (/\.(com|tr|org|net)\b/i.test(t)) return
    // Şirket adı "A.Ş."/"AŞ" ile biter — açıklayıcı tablo başlıkları
    // ("...Faaliyet Gösteren Şirketler") bu kuralla elenir.
    if (!/a\.?\s?ş\.?$/i.test(t)) return
    const key = t.toLocaleLowerCase('tr')
    if (seen.has(key)) return
    seen.add(key)
    out.push({ name: t })
  })
  return out
}
