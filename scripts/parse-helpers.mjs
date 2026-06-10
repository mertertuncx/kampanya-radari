/**
 * Paylaşılan liste-ayrıştırma yardımcıları — sources.js'in versiyonlanan çekirdeği.
 *
 * Üretimde rafine edilmiş mantık (geçmiş-bölümü sınırı, pathname eşlemesi,
 * başlık çıkarımı) burada yaşar; sources.js yalnız kaynak konfigi + ince parse
 * closure'ları taşır. Birim testleri bu modülü sentetik HTML ile test eder.
 */
import * as cheerio from 'cheerio'
import { classify } from './classify.mjs'

export const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()

// Kart linki metni jenerikse (ör. "Detaylı bilgi için") başlık slug'dan türetilir.
export const GENERIC =
  /^(detayl|incele|kampanyay[ıi] incele|buradan|t[ıi]klay|devam|daha fazla|tümünü|hemen|bilgi)/i

export const lastSeg = (url) =>
  (url.split('?')[0].replace(/\/$/, '').split('/').pop() || '')

export const abs = (href, base) =>
  /^https?:/i.test(href) ? href : base + (href.startsWith('/') ? '' : '/') + href

// Bir bağlantıdan yukarı doğru kart başlığını bulur.
export function titleUp($, a) {
  let node = a
  for (let i = 0; i < 6 && node.length; i++) {
    node = node.parent()
    const h = node.find('h1,h2,h3,h4,h5,strong,b').first()
    if (h.length && clean(h.text()).length > 5) return clean(h.text())
    const alt = node.find('img[alt]').first().attr('alt')
    if (alt && clean(alt).length > 5) return clean(alt)
  }
  return ''
}

export const titleCase = (s) =>
  s.replace(/\b([a-zçğıöşü])/g, (m) => m.toLocaleUpperCase('tr'))

export function humanizeSlug(slug) {
  const s = decodeURIComponent(slug || '')
    .replace(/\.html?$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return titleCase(s)
}

// — Belge-bölümü farkındalığı —
// Çoğu kampanya sayfası AKTİF kampanyaları üstte, "Geçmiş/Pasif Kampanyalar"
// başlığından sonra ARŞİVİ listeler. Kırılgan dosya-adı/yıl sezgileri yerine
// sitenin KENDİ ayrımına uyarız: ilk geçmiş/pasif başlığından sonrasını hiç
// toplamayız (pasif PDF'ler çoğu kez ayrıştırılabilir tarih vermediğinden süre
// filtresinden kaçıp "Güncel" görünürdü — kaynakta kesmek en güvenlisi).
export const PAST_SECTION =
  /ge[çc]mi[şs]|pasif|sona er(en|mi[şs])|biten kampanya|ar[şs]iv|archive|expired|past campaign/i
// Sınır YALNIZ gerçek bölüm BAŞLIKLARINDA (h1-h6/strong/b) aranır — sekme
// <button>'ları DEĞİL: bazı sayfalarda "Pasif Kampanyalar" aktif içerikten ÖNCE
// duran bir sekme düğmesidir; onu sınır sayarsak aktifleri de eleriz.
export const HEADINGISH = /^(h[1-6]|strong|b)$/i
export const ownText = ($, el) =>
  $(el).clone().children().remove().end().text().replace(/\s+/g, ' ').trim()

/**
 * Belge sırasında ilk "geçmiş/pasif/sona eren" bölüm başlığına KADAR olan
 * `selector` eşleşmelerini fn(el) ile işler; o sınırdan SONRASI (arşiv) atlanır.
 * Sitenin KENDİ aktif/pasif ayrımına uyar — kırılgan tarih/dosya sezgisi yerine.
 * Geçmiş bölümü yoksa tüm eşleşmeler işlenir (aktif-yalnız sayfalarda no-op).
 * @param {import('cheerio').CheerioAPI} $
 * @param {string} selector
 * @param {(el:any) => void} fn
 */
export function collectBeforePast($, selector, fn) {
  const wanted = new Set($(selector).toArray())
  let stopped = false
  $('body *').each((_, el) => {
    if (stopped) return false
    if (HEADINGISH.test(el.tagName)) {
      const t = ownText($, el)
      if (t && t.length <= 60 && PAST_SECTION.test(t)) {
        stopped = true
        return false
      }
    }
    if (wanted.has(el)) fn(el)
  })
}

/** Detay bağlantılarından (title attr / kart başlığı) aday üretir.
 *  `match` mutlak/göreli farketmeksizin PATHNAME'e karşı test edilir; yalnızca
 *  aynı host. "Geçmiş/Pasif Kampanyalar" başlığından sonrası alınmaz.
 *  `titleMatch` verilirse başlığı bu regex'e uymayan adaylar atlanır (banka
 *  kanallarında BES/hayat-dışı kampanya gürültüsünü kaynakta kesmek için). */
export function parseAnchorList(html, { base, match, indexPath, def, titleMatch }) {
  const $ = cheerio.load(html)
  const out = []
  const seen = new Set()
  const baseHost = new URL(base).host.replace(/^www\./, '')
  collectBeforePast($, 'a[href]', (el) => {
    const a = $(el)
    const raw = (a.attr('href') || '').split('?')[0]
    if (!raw || raw.startsWith('#')) return
    let u
    try {
      u = new URL(abs(raw, base))
    } catch {
      return
    }
    if (u.host.replace(/^www\./, '') !== baseHost) return
    const path = u.pathname.replace(/\/$/, '')
    if (!match.test(path)) return
    if (path === indexPath) return
    const url = u.href.split('?')[0]
    if (seen.has(url)) return
    let title =
      clean(a.attr('title')) ||
      clean(a.find('img').first().attr('alt')) ||
      titleUp($, a)
    if (!title || GENERIC.test(title)) title = humanizeSlug(lastSeg(url))
    if (!title || title.length < 5) return
    if (titleMatch && !titleMatch.test(`${title} ${lastSeg(url)}`)) return
    seen.add(url)
    out.push({ title, sourceUrl: url, category: classify(title, lastSeg(url), def) })
  })
  return out
}

/** Kart kapsayıcılarından (kök seviye slug'lı kampanyalar — ör. AgeSA) aday üretir.
 *  Her kapsayıcıdaki ilk bağlantı + en iyi başlık (kutu başlığı > img alt > slug).
 *  "Sona Eren/Geçmiş Kampanyalar" başlığından sonraki kutular alınmaz. */
export function parseCampaignBoxes(html, { base, containerSel, def }) {
  const $ = cheerio.load(html)
  const out = []
  const seen = new Set()
  const baseHost = new URL(base).host.replace(/^www\./, '')
  collectBeforePast($, containerSel, (box) => {
    const $box = $(box)
    const raw = ($box.find('a[href]').first().attr('href') || '').split('?')[0]
    if (!raw || raw.startsWith('#')) return
    let u
    try {
      u = new URL(abs(raw, base))
    } catch {
      return
    }
    if (u.host.replace(/^www\./, '') !== baseHost) return
    const url = u.href.split('?')[0]
    if (seen.has(url)) return
    let title = clean($box.find('h1,h2,h3,h4,h5,strong,.title').first().text())
    if (!title || title.length < 5) title = clean($box.find('img[alt]').first().attr('alt'))
    if (!title || GENERIC.test(title) || title.length < 5) title = humanizeSlug(lastSeg(url))
    if (!title || title.length < 4) return
    seen.add(url)
    out.push({ title, sourceUrl: url, category: classify(title, lastSeg(url), def) })
  })
  return out
}
