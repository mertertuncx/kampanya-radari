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

/**
 * Metinden ilk geçerli tarih aralığını çıkarır (iki tarih, aralarında rakam yok).
 * Bitiş yılı < 2025 ise (eski/arşiv) yok sayar.
 * @returns {{startDate?: string, endDate?: string}}
 */
export function parseDateRange(text) {
  if (!text) return {}
  let start, end
  // Önce sayısal (gg.aa.yyyy) çift, yoksa metin (gg Ay yyyy) çift.
  let m = new RegExp(`(${NUM})[^\\d]{0,18}?(${NUM})`).exec(text)
  if (m) {
    start = isoFromNum(m[1])
    end = isoFromNum(m[2])
  } else {
    m = new RegExp(`(${TXT})[^\\d]{0,18}?(${TXT})`, 'i').exec(text)
    if (m) {
      start = isoFromText(m[1])
      end = isoFromText(m[2])
    }
  }
  if (!start || !end) return {}
  if (start > end) [start, end] = [end, start]
  if (end.slice(0, 4) < '2025') return {} // arşiv tarih
  return { startDate: start, endDate: end }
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
