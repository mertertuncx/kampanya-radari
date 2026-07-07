/**
 * Detay sayfası/PDF metninden zenginleştirme alanlarını (tarih, özet, metrik)
 * çıkaran saf yardımcılar. Hepsi gürültüye dayanıklı, eksikte boş döner.
 */
import * as cheerio from 'cheerio'

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()
const pad = (n) => String(n).padStart(2, '0')

const MONTHS = {
  ocak: 1, şubat: 2, subat: 2, mart: 3, nisan: 4, mayıs: 5, mayis: 5,
  haziran: 6, temmuz: 7, ağustos: 8, agustos: 8, eylül: 9, eylul: 9,
  ekim: 10, kasım: 11, kasim: 11, aralık: 12, aralik: 12,
}
const MONTH_ALT = Object.keys(MONTHS).join('|')

const NUM = '\\d{1,2}[./]\\d{1,2}[./]20\\d{2}'
const TXT = `\\d{1,2}\\s+(?:${MONTH_ALT})\\s+20\\d{2}`

function isoFromNum(s) {
  const [dd, mm, yy] = s.split(/[./]/)
  return `${yy}-${pad(+mm)}-${pad(+dd)}`
}
function isoFromText(s) {
  const m = s.match(new RegExp(`(\\d{1,2})\\s+(${MONTH_ALT})\\s+(20\\d{2})`, 'i'))
  if (!m) return null
  const mo = MONTHS[m[2].toLocaleLowerCase('tr')]
  return mo ? `${m[3]}-${pad(mo)}-${pad(+m[1])}` : null
}

// Paylaşılan-ay aralığı: "5-30 Haziran 2026" → 2 tarih (ilk günün ayı/yılı yok).
const SHARED = `(\\d{1,2})\\s*[-–—]\\s*(\\d{1,2})\\s+(${MONTH_ALT})\\s+(20\\d{2})`
// Tek tarih bağlam ipuçları: bitiş (deadline) için güçlü, güvenli sinyal.
const END_CUE = /son (?:kat[ıi]l[ıi]m|ba[şs]vuru|g[üu]n)|tarihine kadar|kadar ge[çc]erli|biti[şs]|sona er/i

/**
 * Metinden tarih(ler)i çıkarır. Öncelik tam aralık (iki tarih); yoksa paylaşılan-ay
 * aralığı; yoksa yalnızca BAĞLAM-İPUÇLU tek bitiş tarihi ("son katılım/…tarihine
 * kadar"). Eksik kalan tarihi LLM analyzeCampaign doldurur (güvenlik ağı). Bitiş
 * yılı < 2025 (arşiv) → yok sayar. Saf, birim-testlenebilir.
 * @returns {{startDate?: string, endDate?: string}}
 */
export function parseDateRange(text) {
  if (!text) return {}
  let start, end
  // 1) Sayısal (gg.aa.yyyy) çift, yoksa metin (gg Ay yyyy) çift.
  let m = new RegExp(`(${NUM})[^\\d]{0,18}?(${NUM})`).exec(text)
  if (m) {
    start = isoFromNum(m[1])
    end = isoFromNum(m[2])
  } else if ((m = new RegExp(`(${TXT})[^\\d]{0,18}?(${TXT})`, 'i').exec(text))) {
    start = isoFromText(m[1])
    end = isoFromText(m[2])
  } else if ((m = new RegExp(SHARED, 'i').exec(text))) {
    // 2) "5-30 Haziran 2026" — ay/yıl paylaşılır.
    const mo = MONTHS[m[3].toLocaleLowerCase('tr')]
    if (mo) {
      start = `${m[4]}-${pad(mo)}-${pad(+m[1])}`
      end = `${m[4]}-${pad(mo)}-${pad(+m[2])}`
    }
  } else {
    // 3) Tek tarih — yalnız bitiş ipucu varsa (deadline). Belirsizse bırakma.
    const one = new RegExp(`(${TXT}|${NUM})`, 'i').exec(text)
    if (one) {
      const d = /[./]/.test(one[1]) ? isoFromNum(one[1]) : isoFromText(one[1])
      const ctx = text.slice(Math.max(0, one.index - 36), one.index + one[1].length + 18)
      if (d && END_CUE.test(ctx)) end = d
    }
  }
  if (start && end && start > end) [start, end] = [end, start]
  // Yalnız AÇIKÇA hatalı yılları (mis-parse) ele; GEÇERLİ geçmiş tarih KORUNUR →
  // böylece süresi dolmuş kampanya "tarihsiz/Güncel" görünmez, expired filtresiyle
  // arşive taşınır. (Eski davranış end<2025'i tümden atıyordu → 2022'de biten
  // kampanya tarihsiz kalıp "Güncel" görünüyordu — kullanıcı bug'ı.)
  const yr = (d) => (d ? Number(d.slice(0, 4)) : null)
  const bad = (y) => y != null && (y < 2015 || y > 2035)
  if (bad(yr(end)) || bad(yr(start))) return {}
  const out = {}
  if (start) out.startDate = start
  if (end) out.endDate = end
  return out
}

/** Sayfanın og/meta açıklamasını özet olarak alır. */
export function pickSummary(html) {
  const $ = cheerio.load(html)
  const s =
    $('meta[property="og:description"]').attr('content') ||
    $('meta[name="description"]').attr('content') ||
    $('meta[name="twitter:description"]').attr('content') ||
    ''
  const out = clean(s)
  return out.length > 8 ? out.slice(0, 220) : undefined
}

/** Başlık/özet içinden öne çıkan rakamı (%, TL, puan…) yakalar. */
export function pickMetric(...texts) {
  const t = clean(texts.filter(Boolean).join(' '))
  const m = t.match(
    /%\s?\d{1,3}(?:[.,]\d+)?|\b\d{1,3}(?:[.\s]\d{3})+\s?(?:TL|₺|puan|mil)\b|\b\d{1,3}\s?(?:bin|milyon)\s?(?:TL|₺|puan)?\b/i,
  )
  return m ? clean(m[0]) : undefined
}

/** Sayfa gövdesinin görünür metnini döndürür (tarih/LLM taraması için).
 *  Çerez onayı, modal/popup, gezinme ve üst-altbilgi gürültüsü ATILIR — yoksa
 *  bunlar metnin başını doldurup ana içeriği LLM penceresinin dışına itiyordu
 *  (ör. AgeSA çerez banner'ı kampanya metnini 5000+ karaktere kaydırıyordu). */
export function bodyText(html) {
  const $ = cheerio.load(html)
  $('script,style,noscript,svg,template,iframe').remove()
  $(
    'nav,header,footer,aside,' +
      '[class*="cookie"],[id*="cookie"],[class*="consent"],[id*="consent"],' +
      '[class*="cerez"],[id*="cerez"],[class*="gizlilik"],' +
      '[role="dialog"],[aria-modal="true"],[class*="modal"],[class*="popup"],' +
      '[class*="overlay"],[class*="navbar"],[class*="menu"],[role="navigation"],' +
      '[class*="breadcrumb"]',
  ).remove()
  return clean($('main').text() || $('article').text() || $('body').text())
}
