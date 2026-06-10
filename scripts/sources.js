/**
 * Kampanya kaynakları — gerçek yapılandırma + ayrıştırıcılar.
 *
 * Her `parse(html, source)` LİSTE düzeyinde ham aday döndürür:
 *   { title, sourceUrl, category? }
 * Zenginleştirme (insurer, id, sourceName, fetchedAt) ve 'diger' eleme işini
 * fetch-campaigns.mjs yapar.
 *
 * Kategori tahmini sezgiseldir (başlık + slug üzerinden); BES/hayat dışı
 * perakende/işbirliği fırsatları 'diger' olarak işaretlenip elenir.
 */
import * as cheerio from 'cheerio'

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()

// — Kategori sınıflandırıcı —
const BRANDS =
  /hdi|fiba\s?emeklilik|anadolu hayat emeklilik|anadolu hayat|garanti bbva emeklilik|garanti|qnb sigorta|qnb|türkiye sigorta|turkiye sigorta|türkiye hayat ve emeklilik|turkiye hayat ve emeklilik|türkiye hayat|agesa|metlife|bnp\s?paribas\s?cardif|cardif|allianz/gi
const RETAIL =
  /carrefour|beko|arç?elik|arcelik|chippin|pegasus|bol\s?puan|bolpuan|vodafone|multinet|findeks|miles.?smiles|shop.?fly|çiçek|cicek|tahta\s?app|teknosa|\bgap\b|m&s|moneybo|galatasaray|s[oö]mestr|okula|meme kanseri|kap[ıi]c[ıi]lar|eczac[ıi]ba[şs][ıi]/i
// BES/hayat dışı sigorta branşları (elementer/sağlık) — kapsam dışı.
const NONLIFE =
  /kasko|trafik|konut|\bdask\b|seyahat|sa[ğg]l[ıi]k|tamamlay[ıi]c[ıi]|evim|i[şs]yeri|nakliyat|tekne|ferdi kaza|sa[ğg]l[ıi]kl[ıi] puan|meslek grup/i
const HAYAT = /hayat|ya[şs]am|vefat|prim iade/i
const BES =
  /\bbes\b|bireysel emeklilik|ek katk[ıi]|katk[ıi] pay[ıi]|birik|gelecek net|emeklilik plan|[çc]ocuklara bes/i

/** @returns {'bes'|'hayat'|'diger'} */
export function classify(title, slug, def = 'bes') {
  // "İ".toLowerCase() birleşik nokta (U+0307) üretir ("i̇") ve "prim iade" gibi
  // eşleşmeleri bozar; noktayı temizleyerek Türkçe başlıkları sağlamlaştır.
  const t = (title || '').toLowerCase().replace(/̇/g, '').replace(BRANDS, ' ')
  const ctx = `${t} ${slug || ''}`
  const hasBes = BES.test(t)
  const hasHayat = HAYAT.test(t)
  if ((RETAIL.test(ctx) || NONLIFE.test(ctx)) && !hasBes && !hasHayat) return 'diger'
  if (hasHayat && !hasBes) return 'hayat'
  if (hasBes) return 'bes'
  return def
}

// Kart linki metni jenerikse (ör. "Detaylı bilgi için") başlık slug'dan türetilir.
const GENERIC =
  /^(detayl|incele|kampanyay[ıi] incele|buradan|t[ıi]klay|devam|daha fazla|tümünü|hemen|bilgi)/i

const lastSeg = (url) =>
  (url.split('?')[0].replace(/\/$/, '').split('/').pop() || '')

const abs = (href, base) =>
  /^https?:/i.test(href) ? href : base + (href.startsWith('/') ? '' : '/') + href

// Bir bağlantıdan yukarı doğru kart başlığını bulur.
function titleUp($, a) {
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

/** Detay bağlantılarından (title attr / kart başlığı) aday üretir.
 *  `match` mutlak/göreli farketmeksizin PATHNAME'e karşı test edilir; yalnızca
 *  aynı host. "Geçmiş/Pasif Kampanyalar" başlığından sonrası alınmaz. */
function parseAnchorList(html, { base, match, indexPath, def }) {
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
    seen.add(url)
    out.push({ title, sourceUrl: url, category: classify(title, lastSeg(url), def) })
  })
  return out
}

/** Kart kapsayıcılarından (kök seviye slug'lı kampanyalar — ör. AgeSA) aday üretir.
 *  Her kapsayıcıdaki ilk bağlantı + en iyi başlık (kutu başlığı > img alt > slug).
 *  "Sona Eren/Geçmiş Kampanyalar" başlığından sonraki kutular alınmaz. */
function parseCampaignBoxes(html, { base, containerSel, def }) {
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

const titleCase = (s) =>
  s.replace(/\b([a-zçğıöşü])/g, (m) => m.toLocaleUpperCase('tr'))

function humanizeSlug(slug) {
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
const PAST_SECTION =
  /ge[çc]mi[şs]|pasif|sona er(en|mi[şs])|biten kampanya|ar[şs]iv|archive|expired|past campaign/i
// Sınır YALNIZ gerçek bölüm BAŞLIKLARINDA (h1-h6/strong/b) aranır — sekme
// <button>'ları DEĞİL: bazı sayfalarda "Pasif Kampanyalar" aktif içerikten ÖNCE
// duran bir sekme düğmesidir; onu sınır sayarsak aktifleri de eleriz.
const HEADINGISH = /^(h[1-6]|strong|b)$/i
const ownText = ($, el) =>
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
function collectBeforePast($, selector, fn) {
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

/** @type {Array<{insurer,insurerSlug,defaultCategory,url,needsBrowser?,parse?}>} */
export const sources = [
  {
    insurer: 'Türkiye Sigorta',
    insurerSlug: 'turkiye-sigorta',
    defaultCategory: 'bes',
    url: 'https://www.turkiyesigorta.com.tr/aktif-kampanyalar',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.turkiyesigorta.com.tr',
        match: /^\/aktif-kampanyalar\/.+/i,
        indexPath: '/aktif-kampanyalar',
        def: 'bes',
      }),
  },
  {
    insurer: 'Anadolu Hayat Emeklilik',
    insurerSlug: 'anadolu-hayat',
    defaultCategory: 'bes',
    url: 'https://www.anadoluhayat.com.tr/kampanyalar',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.anadoluhayat.com.tr',
        match: /\/kampanyalar\/detay\/.+/i,
        indexPath: '/kampanyalar',
        def: 'bes',
      }),
  },
  {
    insurer: 'HDI Fibaemeklilik',
    insurerSlug: 'hdi-fibaemeklilik',
    defaultCategory: 'bes',
    url: 'https://www.hdifibaemeklilik.com.tr/hakkimizda/kampanyalar',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.hdifibaemeklilik.com.tr',
        match: /\/hakkimizda\/kampanyalar\/.+/i,
        indexPath: '/hakkimizda/kampanyalar',
        def: 'bes',
      }),
  },
  {
    insurer: 'QNB Sigorta',
    insurerSlug: 'qnb-sigorta',
    defaultCategory: 'hayat',
    url: 'https://www.qnbsigorta.com.tr/ayricaliklar-kulubu',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.qnbsigorta.com.tr',
        match: /\/ayricaliklar-kulubu\/.+/i,
        indexPath: '/ayricaliklar-kulubu',
        def: 'hayat',
      }),
  },
  {
    insurer: 'Garanti BBVA Emeklilik',
    insurerSlug: 'garanti-emeklilik',
    defaultCategory: 'bes',
    url: 'https://www.garantibbvaemeklilik.com.tr/kampanyalarimiz',
    // Kampanyalar bir AEM AKORDEONUNDA: her satır <dt>BAŞLIK</dt> +
    // <dd class="accorddion__content">…PDF "buradan"…</dd>. Liste JS ile
    // render olduğundan HEADLESS gerekir. AKTİF kampanyalar "Geçmiş Kampanyalar"
    // başlığından ÖNCEDİR. Başlık AKORDEON HEADER'ından (dd.prev) alınır, dosya
    // adından DEĞİL — örn. "Miles-Smiles…" dosyası "BES Miles&Smiles…" başlığını
    // gizleyip kampanyayı yanlışlıkla perakende ('diger') sandırıyordu.
    needsBrowser: true,
    parse: (html) => {
      const $ = cheerio.load(html)
      const base = 'https://www.garantibbvaemeklilik.com.tr'
      const out = []
      const seen = new Set()
      const seenKey = new Set()
      // Yakın kopyaları (… Koşulları / … Ek Fayda Metni …) tekille.
      const normKey = (t) =>
        t
          .toLocaleLowerCase('tr')
          .replace(/ko[şs]ullar[ıi]|legal metin|ek fayda( metni)?|metni|ve legal/gi, '')
          .replace(/[^a-z0-9çğıöşü]+/gi, '')
          .trim()
      let stop = false
      $('body *').each((_, el) => {
        if (stop) return false
        const tag = el.tagName
        // "Geçmiş/Pasif Kampanyalar" sınırı — sonrası arşiv, alınmaz.
        if (HEADINGISH.test(tag)) {
          const h = ownText($, el)
          if (h && h.length <= 60 && PAST_SECTION.test(h)) {
            stop = true
            return false
          }
        }
        if (tag !== 'a') return
        const href = ($(el).attr('href') || '').trim()
        if (!/\.pdf(\?|$)/i.test(href)) return
        // Başlık: akordeon header (dd.prev) > akordeon öğesi prev. Yoksa bu PDF
        // bir kampanya akordeonu değildir (nav/altbilgi) → atla.
        let title = clean($(el).closest('dd').prev().text())
        if (!title || title.length < 6)
          title = clean($(el).closest('[class*="accord"]').prev().text())
        if (!title || title.length < 6) return
        const file = decodeURIComponent(lastSeg(href))
        // Kazanan/sonuç listeleri (başlık ya da dosyada) — kampanya değil.
        if (/kazananlar|sonu[çc]lar[ıi]|kazanan listesi/i.test(title)) return
        if (/kazanan|sonu[çc]|listesi|cepsube|intsube|int\s?sube|mpi/i.test(file)) return
        const url = abs(href, base)
        if (seen.has(url)) return
        const key = normKey(title)
        if (key && seenKey.has(key)) return
        seen.add(url)
        seenKey.add(key)
        // Akordeon içeriği (ödül/koşul) PDF ince olduğunda zenginleştirme için
        // kullanılır — DijiBES gibi kampanyalarda ödül burada yazılı.
        const detailText = clean($(el).closest('dd').text())
        out.push({
          title,
          sourceUrl: url,
          category: classify(title, '', 'bes'),
          detailText,
        })
      })
      return out
    },
  },
  {
    insurer: 'Allianz Türkiye',
    insurerSlug: 'allianz',
    defaultCategory: 'hayat',
    url: 'https://www.allianz.com.tr/tr_TR/faaliyetlerimiz/kampanyalar.html',
    // Bot korumalı (düz fetch'te HTTP 403); fetch-campaigns.mjs bu sayfayı
    // headless tarayıcı (Playwright) ile render edip parse'a verir.
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.allianz.com.tr',
        match: /\/faaliyetlerimiz\/kampanyalar\/.+\.html?$/i,
        indexPath: '/tr_TR/faaliyetlerimiz/kampanyalar',
        def: 'hayat',
      }),
  },
  {
    insurer: 'Türkiye Hayat ve Emeklilik',
    insurerSlug: 'turkiye-hayat',
    defaultCategory: 'bes',
    url: 'https://www.turkiyehayatemeklilik.com.tr/aktif-kampanyalar',
    // SPA: kampanya listesi JS ile render olur → headless (Türkiye Sigorta ile aynı yapı).
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.turkiyehayatemeklilik.com.tr',
        match: /^\/aktif-kampanyalar\/.+/i,
        indexPath: '/aktif-kampanyalar',
        def: 'bes',
      }),
  },
  {
    insurer: 'BNP Paribas Cardif',
    insurerSlug: 'bnp-cardif',
    defaultCategory: 'bes',
    url: 'https://www.bnpparibascardif.com.tr/cardif-dunyasi/kampanyalar',
    // Detay kartları JS ile yüklenir → headless.
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.bnpparibascardif.com.tr',
        match: /^\/cardif-dunyasi\/kampanyalar\/.+/i,
        indexPath: '/cardif-dunyasi/kampanyalar',
        def: 'bes',
      }),
  },
  {
    insurer: 'AgeSA Hayat ve Emeklilik',
    insurerSlug: 'agesa',
    defaultCategory: 'bes',
    url: 'https://www.agesa.com.tr/tum-kampanyalar',
    // Kampanya kartları .campaign-box içinde; detay linkleri kök seviye slug
    // olduğundan ön-ek eşlemesi yerine kapsayıcı bazlı ayrıştırma kullanılır.
    // Detay sayfaları JS ile render olduğundan tarih/ödül/aksiyon çıkarımı için
    // headless gerekir (aksi halde süresi dolmuş kampanyalar tarihsiz görünür).
    needsBrowser: true,
    parse: (html) =>
      parseCampaignBoxes(html, {
        base: 'https://www.agesa.com.tr',
        containerSel: '.campaign-box',
        def: 'bes',
      }),
  },
  {
    insurer: 'MetLife Emeklilik ve Hayat',
    insurerSlug: 'metlife',
    defaultCategory: 'bes',
    url: 'https://www.metlife.com.tr/',
    // Kampanya listesi JS ile gömülü; ana sayfada /kampanya-kosullari/ detay
    // linkleri mutlak URL olarak yer alır → headless + pathname eşlemesi.
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.metlife.com.tr',
        match: /^\/kampanya-kosullari\/.+/i,
        indexPath: '/kampanya-kosullari',
        def: 'bes',
      }),
  },
]

export default sources
