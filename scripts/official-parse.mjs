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

/** Bir <ROW> bloğundan etiket içeriğini çeker (yoksa null). */
function tag(block, name) {
  const m = block.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))
  return m ? m[1].trim() : null
}

/** Türkçe/ham sayı → number (binlik '.' + ondalık ',' VEYA düz ondalık). null güvenli. */
function toNum(s) {
  if (s == null || s === '') return null
  // EGM RPC sayıları düz ondalık nokta ile gelir (ör. "12703691426.89"); TR
  // biçim gelmez. Güvenli parse: yalnız rakam+nokta bırak.
  const n = Number(String(s).replace(/[^\d.]/g, ''))
  return Number.isFinite(n) ? n : null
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
      oksEmployers: toNum(tag(block, 'ISVERENSAYISI')),
    })
  }
  return out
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
