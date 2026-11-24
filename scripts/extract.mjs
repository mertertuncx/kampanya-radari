/**
 * Detay sayfası/PDF metninden zenginleştirme alanlarını (tarih, özet, metrik)
 * çıkaran saf yardımcılar. Hepsi gürültüye dayanıklı, eksikte boş döner.
 */
import * as cheerio from 'cheerio'

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()
const pad = (n) => String(n).padStart(2, '0')

// Anahtarlar KATLANMIŞ biçimdedir (ı→i, bkz. normalizeDateText): "MAYIS",
// "Mayıs", "mayis" hepsi 'mayis'e iner.
const MONTHS = {
  ocak: 1, şubat: 2, subat: 2, mart: 3, nisan: 4, mayis: 5, haziran: 6,
  temmuz: 7, ağustos: 8, agustos: 8, eylül: 9, eylul: 9, ekim: 10, kasim: 11,
  aralik: 12,
}
const MONTH_ALT = Object.keys(MONTHS).join('|')

// NOT: Metin eşleştirmeden ÖNCE normalizeDateText'ten geçer (Türkçe küçük harf +
// ı→i katlama) — JS'in /i bayrağı 'İ'yi 'i'ye katlamaz ("15 EKİM 2026" hiç
// eşleşmiyordu), tr-küçültme de ASCII 'I'yı 'ı' yapar ("NISAN" → "nısan",
// "EKIM" → "ekım" sessizce kayboluyordu). Desenler bu yüzden /i KULLANMAZ.
// Sol sınır: tarih daha uzun bir sayının ortasından başlamaz ("2026 - 30 Haziran"
// içindeki "26 - 30", "BES21.07.2026" gibi yapışık metin); sağ sınır: yıl 4 hane.
const LB = '(?<![\\d.,/])'
const RB = '(?!\\d)'
const TXT = `\\d{1,2}\\s+(?:${MONTH_ALT})\\s+20\\d{2}`
const ISO = '20\\d{2}-\\d{1,2}-\\d{1,2}'
const NUM = '\\d{1,2}[./-]\\d{1,2}[./-]20\\d{2}'
const DATE_TOKEN = new RegExp(`${LB}(?:${TXT}|${ISO}|${NUM})${RB}`, 'g')

// Günün saati tarihin yanında sık yazılır ("01.06.2026 09:00 - 30.06.2026 23:59",
// "30.06.2026 saat 23:59'a kadar") ve eskiden boşluk/ipucu testlerini (rakamsız
// olmalı) bozuyordu → eşleştirmeden önce atılır. Noktalı saat ("23.59") yalnız
// "saat" önekiyle (tutar/tarih ile karışmasın).
const TIME_RE =
  /(?:saat\s*)?(?<![\d.,:/])(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?!\d)|saat\s*(?:[01]?\d|2[0-3])\.[0-5]\d(?![\d.])/g

/** Tarih taraması için tek biçim: küçük harf, ı→i, saatler atılmış, tek boşluk. */
function normalizeDateText(text) {
  return String(text)
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .replace(TIME_RE, ' ')
    .replace(/\s+/g, ' ')
}

/** Takvimde gerçekten var olan gün mü (2026-02-31, 2026-13-01 → null). */
function validIso(y, m, d) {
  const t = Date.UTC(y, m - 1, d)
  const dt = new Date(t)
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null
  }
  return `${y}-${pad(m)}-${pad(d)}`
}

const ISO_PARTS = /^(20\d{2})-(\d{1,2})-(\d{1,2})$/
const NUM_PARTS = /^(\d{1,2})[./-](\d{1,2})[./-](20\d{2})$/
const TXT_PARTS = new RegExp(`^(\\d{1,2})\\s+(${MONTH_ALT})\\s+(20\\d{2})$`)

function isoFromToken(s) {
  let m = ISO_PARTS.exec(s)
  if (m) return validIso(+m[1], +m[2], +m[3])
  m = NUM_PARTS.exec(s)
  if (m) return validIso(+m[3], +m[2], +m[1])
  m = TXT_PARTS.exec(s)
  return m ? validIso(+m[3], MONTHS[m[2]], +m[1]) : null
}

// — Bağlam ipuçları (normalize edilmiş metne; ı zaten i) —
const CUE_WINDOW = 36
// Güçlü bitiş: tarihi AÇIKÇA son gün olarak etiketler. "son gün" sözcük sınırlı —
// "son güncelleme" bir bitiş ipucu DEĞİLDİR (sayfanın güncellenme tarihi
// kampanyayı arşive taşıyordu).
const STRONG_END_BEFORE =
  /(?:son (?:katilim|ba[şs]vuru|g[uü]n(?:[uü]|leri?)?(?!\p{L})|tarihi?(?!\p{L}))|biti[şs]|sona er\p{L}*)[^\d]{0,24}$/u
// "itibarıyla" (TDK) katlanınca "itibariyla" olur; yaygın "itibariyle" de kabul.
const STRONG_END_AFTER = /^[^\d]{0,14}?(?:tarihinde (?:sona er|biter|bitecek)|itibariyl[ae] sona er)/
// Uzatma: "bitiş tarihi uzatılarak 31.07.2026" — aralığın SONRASINDAKİ güçlü
// bitişi otoriter kılar (bkz. resolveDates).
const EXTENDED = /uzat/
// Zayıf bitiş: "X tarihine kadar" — ödeme/yükleme tarihi de olabilir → yalnız
// aralık YOKSA kullanılır.
const WEAK_END_AFTER = /^[^\d]{0,12}?kadar/
const START_BEFORE = /ba[şs]langi[çc](?: tarihi)?[^\d]{0,12}$/
const START_AFTER = /^[^\d]{0,16}?(?:itibaren|ba[şs]la)/
// Yayın/güncellenme tarihi kampanya tarihi DEĞİLDİR → hiçbir eşleştirmeye girmez.
const META_BEFORE =
  /(?:(?:son )?g[uü]ncelle(?:me|nme)(?: tarihi)?|(?:yayin|yayinlanma|yayimlanma|olu[şs]turulma|duyuru|haber|kayit) tarihi)\s*:?\s*$/
const META_AFTER = /^\s*['’]?\s*tarihli/

/** Metindeki geçerli, meta olmayan tarih belirteçleri (+ çevre bağlamı). */
function dateTokens(t) {
  return [...t.matchAll(DATE_TOKEN)]
    .map((m) => {
      const start = m.index
      const end = m.index + m[0].length
      return {
        iso: isoFromToken(m[0]),
        start,
        end,
        before: t.slice(Math.max(0, start - CUE_WINDOW), start),
        after: t.slice(end, end + CUE_WINDOW),
      }
    })
    .filter((tk) => tk.iso && !META_BEFORE.test(tk.before) && !META_AFTER.test(tk.after))
}

// — Aralık (iki tam tarih) —
// İki tarih arasındaki boşluk bir ARALIK ayracı taşımalı ("-", " / ", "ila",
// "'den", "itibaren"); "ve"/"ile" bağlacı yalnız ardından "arasında/arası" gelirse
// ("01.06.2026 ve 30.06.2026 tarihleri arasında") — aksi halde "Çekilişler
// 15.07.2026 ve 15.08.2026 tarihlerinde" gibi ayrık tarih listeleri aralık
// sanılıyordu. Boşlukta bitiş/başlangıç/yayın ipucu, etiket (':' — "… / Ödeme:
// 15.07.2026"), virgül ya da cümle sonu varsa iki tarih AYRI bilgilerdir.
// (Saatler normalizeDateText'te atıldığından "09:00" buraya ulaşmaz.)
const RANGE_GAP_MAX = 30
const STRONG_SEP = /[-–—]|\s\/\s|(?:^|\s)(?:ila|itibaren)(?:\s|$)|(?:den|dan|ten|tan)(?:\s|$)/
const CONJ_SEP = /(?:^|\s)(?:ile|ve)(?:\s|$)/
const GAP_BREAK = /son\s|biti[şs]|ba[şs]la|yayin|g[uü]ncel|tarihli|[çc]ekili[şs]|[,;:!?]|\.(?:\s|$)/
const RANGE_CLOSER = /^[^\d]{0,24}?arasi/

/** a→b arası boşluk bir aralık ayracı mı? */
function isRangeLink(t, a, b) {
  const gap = t.slice(a.end, b.start)
  if (gap.length > RANGE_GAP_MAX || /\d/.test(gap) || GAP_BREAK.test(gap)) return false
  return STRONG_SEP.test(gap) || (CONJ_SEP.test(gap) && RANGE_CLOSER.test(b.after))
}

function findPair(t, tokens) {
  for (let i = 0; i + 1 < tokens.length; i++) {
    const [a, b] = [tokens[i], tokens[i + 1]]
    if (!isRangeLink(t, a, b)) continue
    // Aynı ayraçla üçüncü bir tarihe bağlıysa bu bir LİSTEDİR (çekiliş tarihleri).
    const prev = tokens[i - 1]
    const next = tokens[i + 2]
    if ((prev && isRangeLink(t, prev, a)) || (next && isRangeLink(t, b, next))) continue
    const [start, end] = a.iso <= b.iso ? [a.iso, b.iso] : [b.iso, a.iso]
    return { start, end, span: [a.start, b.end] }
  }
  return null
}

// Kısmi aralık: "1 Haziran - 30 Haziran 2026", "25 Mayıs - 15 Haziran 2026"
// (yıl yalnız sonda; ilk ay sondakinden büyükse yıl dönümü → bir önceki yıl).
const PARTIAL = new RegExp(
  `${LB}(\\d{1,2})\\s+(${MONTH_ALT})\\s*[-–—]\\s*(\\d{1,2})\\s+(${MONTH_ALT})\\s+(20\\d{2})${RB}`,
)
// Paylaşılan-ay aralığı: "5-30 Haziran 2026" → 2 tarih (ilk günün ayı/yılı yok).
const SHARED = new RegExp(
  `${LB}(\\d{1,2})\\s*[-–—]\\s*(\\d{1,2})\\s+(${MONTH_ALT})\\s+(20\\d{2})${RB}`,
)

/** Kısmi/paylaşılan-ay aralığı. Ters sıra (başlangıç > bitiş) SESSİZCE takas
 *  edilmez — çoğu kez yanlış okumadır → reddedilir. */
function findPartial(t) {
  const asRange = (m, start, end) =>
    start && end && start <= end ? { start, end, span: [m.index, m.index + m[0].length] } : null
  let m = PARTIAL.exec(t)
  if (m) {
    const [m1, m2, y] = [MONTHS[m[2]], MONTHS[m[4]], +m[5]]
    const r = asRange(m, validIso(m1 > m2 ? y - 1 : y, m1, +m[1]), validIso(y, m2, +m[3]))
    if (r) return r
  }
  m = SHARED.exec(t)
  if (!m) return null
  const mo = MONTHS[m[3]]
  return asRange(m, validIso(+m[4], mo, +m[1]), validIso(+m[4], mo, +m[2]))
}

/** İpuçlu tek tarihler: güçlü/zayıf bitiş ve başlangıç (metin sırasıyla). */
function cuedDates(tokens) {
  return {
    strong: tokens.filter(
      (tk) => STRONG_END_BEFORE.test(tk.before) || STRONG_END_AFTER.test(tk.after),
    ),
    weak: tokens.find((tk) => WEAK_END_AFTER.test(tk.after))?.iso,
    start: tokens.find((tk) => START_BEFORE.test(tk.before) || START_AFTER.test(tk.after))?.iso,
  }
}

/** İpuçlu başlangıç, bitişten sonra değilse. */
const startUpTo = (start, end) => (start && (!end || start <= end) ? start : undefined)

/**
 * Aralık ile aralığın DIŞINDAKİ güçlü bitiş ipucunu (son katılım/bitiş/sona
 * erer) uzlaştırır — üç durum, güçlü tarihin aralığa göre konumuna bağlı:
 * - aralık BAŞLAMADAN önce → aralık sonraki bir penceredir (çekiliş/ödeme/
 *   yükleme): bitiş = güçlü tarih, aralığın başlangıcı güvenilmez (#12, #37);
 * - aralığın İÇİNDE → kampanya dönemi erken kapanıyor: başlangıç korunur,
 *   bitiş = güçlü tarih;
 * - aralık BİTTİKTEN sonra → çoğu kez kampanyanın değil ödülün süresidir
 *   ("ParafPara'lar 31.12.2026 tarihinde sona erer", "Bonuslar … biter",
 *   "yükleme için son gün"): aralık AYNEN korunur. Yalnız açık uzatma
 *   ("bitiş tarihi uzatılarak 31.07.2026") bitişi ileri taşır.
 */
function resolveWithRange(range, strongTk, cuedStart) {
  const strong = strongTk?.iso
  if (!strong) return { start: range.start, end: range.end }
  if (strong < range.start) return { start: startUpTo(cuedStart, strong), end: strong }
  if (strong <= range.end || EXTENDED.test(strongTk.before + strongTk.after)) {
    return { start: range.start, end: strong }
  }
  return { start: range.start, end: range.end }
}

/** Aralık ve ipuçlu tek tarihleri tek {start, end} çiftine indirger. Aralık
 *  yoksa: güçlü bitiş, yoksa zayıf ("…tarihine kadar") bitiş; ipuçlu başlangıç. */
function resolveDates(range, cued) {
  if (!range) {
    const end = cued.strong[0]?.iso ?? cued.weak
    return { start: startUpTo(cued.start, end), end }
  }
  const outside = (tk) => tk.end <= range.span[0] || tk.start >= range.span[1]
  return resolveWithRange(range, cued.strong.find(outside), cued.start)
}

/**
 * Metinden tarih(ler)i çıkarır. Öncelik ayraçlı tam aralık (iki tam tarih); yoksa
 * kısmi/paylaşılan-ay aralığı; bunlar AÇIK bitiş ipucuyla ("son katılım: X")
 * uzlaştırılır (resolveDates). Aralık yoksa yalnız BAĞLAM-İPUÇLU tek tarih
 * ("son katılım/…tarihine kadar", "başlangıç/…itibaren"). Takvimde olmayan gün
 * (31 Şubat) ve yayın/güncellenme tarihi reddedilir. Eksik kalan tarihi LLM
 * analyzeCampaign doldurur (güvenlik ağı). Saf.
 * @returns {{startDate?: string, endDate?: string}}
 */
export function parseDateRange(text) {
  if (!text) return {}
  const t = normalizeDateText(text)
  const tokens = dateTokens(t)
  const range = findPair(t, tokens) ?? findPartial(t)
  const { start, end } = resolveDates(range, cuedDates(tokens))
  // Yalnız AÇIKÇA hatalı yılları (mis-parse) ele; GEÇERLİ geçmiş tarih KORUNUR →
  // böylece süresi dolmuş kampanya "tarihsiz/Güncel" görünmez, expired filtresiyle
  // arşive taşınır.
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
// Birim sonrası harf/rakam gelmesin (\b ₺ gibi kelime-dışı karakterden sonra
// çalışmaz: "500 ₺ hediye" eşleşmiyordu). Her sayısal seçenek sol sınırlıdır:
// daha uzun bir sayının ortasından başlamaz ("Ekim 2026 500 TL" → "026 500 TL"
// değil; "1,5 Milyon TL" → "5 Milyon TL" değil). bin/milyon birim İSTER
// ("İlk 10 bin müşteriye" bir kişi sayısıdır, tutar değil).
const MLB = String.raw`(?<![\d.,])`
const METRIC_RE = new RegExp(
  [
    String.raw`%\s?\d{1,3}(?:[.,]\d+)?`,
    String.raw`${MLB}\d{1,3}(?:[.\s]\d{3})+(?:,\d+)?\s?(?:TL|₺|puan|mil)(?![\p{L}\d])`,
    String.raw`${MLB}\d{3,}(?:,\d+)?\s?(?:TL|₺)(?![\p{L}\d])`,
    String.raw`${MLB}(?:\d{1,3}(?:\.\d{3})+|\d{1,3}(?:[.,]\d{1,2})?)\s?(?:bin|milyon)\s?(?:TL|₺|puan|mil)(?![\p{L}\d])`,
  ].join('|'),
  'iu',
)

export function pickMetric(...texts) {
  const t = clean(texts.filter(Boolean).join(' '))
  const m = t.match(METRIC_RE)
  return m ? clean(m[0]) : undefined
}

// Gürültü kapları: çerez onayı, modal/popup, gezinme, üst-altbilgi.
const CONSENT_SELECTOR =
  '[class*="cookie"],[id*="cookie"],[class*="consent"],[id*="consent"],' +
  '[class*="cerez"],[id*="cerez"],[class*="gizlilik"]'
// İçerik (main/article) İÇİNDE de kesin gürültü: gezinme, yan kutu ("diğer
// kampanyalar" eski tarihleri taşır), diyalog/modal/popup, iz menüsü, onay kutusu.
const HARD_NOISE_SELECTOR =
  'nav,footer,aside,' +
  '[role="dialog"],[aria-modal="true"],[class*="modal"],[class*="popup"],' +
  `[class*="navbar"],[role="navigation"],[class*="breadcrumb"],${CONSENT_SELECTOR}`
// Yalnız içerik DIŞINDA gürültü: <article><header> kampanya başlığı/tarihidir,
// "tab-menu-content" / "banner-overlay" içerik bloğudur (#45).
const LAYOUT_NOISE_SELECTOR = 'header,[class*="menu"],[class*="overlay"]'
const NOISE_SELECTOR = `${LAYOUT_NOISE_SELECTOR},${HARD_NOISE_SELECTOR}`
const LAYOUT_TAGS = new Set(['html', 'body', 'main', 'article'])
// Gövde metninin neredeyse tamamını taşıyan kap gürültü değil SAYFA
// SARMALAYICISIDIR (ör. <div class="page-modal-wrap">) — silinmez. Eşik yüksek
// tutulur: uzun bir çerez banner'ı (AgeSA'da metnin ~%60'ı) yine atılmalı.
const WRAPPER_TEXT_RATIO = 0.9
// Blok/hücre öğeleri arasına boşluk: cheerio .text() kardeş öğeleri ayraçsız
// yapıştırır ("<li>BES2</li><li>1.07.2026</li>" → "BES21.07.2026" → 21 Temmuz).
const BLOCK_SELECTOR =
  'address,article,aside,blockquote,br,caption,dd,div,dl,dt,figcaption,figure,' +
  'footer,form,h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,option,p,pre,section,' +
  'table,tbody,td,tfoot,th,thead,tr,ul'

/** Gürültü mü? Sayfa sarmalayıcısı korunur. İçerik (main/article) İÇİNDE yalnız
 *  düzen eşleşmeleri (<header>, *menu*, *overlay*) korunur; aside/nav/dialog/
 *  modal/popup/breadcrumb/çerez orada da atılır. */
function isNoise($, el, bodyLen) {
  const tag = (el.tagName || '').toLowerCase()
  if (LAYOUT_TAGS.has(tag)) return false
  const $el = $(el)
  if ($el.find('main,article').length) return false
  if ($el.closest('main,article').length && !$el.is(HARD_NOISE_SELECTOR)) return false
  return clean($el.text()).length <= bodyLen * WRAPPER_TEXT_RATIO
}

/** Sayfa gövdesinin görünür metnini döndürür (tarih/LLM taraması için).
 *  Çerez onayı, modal/popup, gezinme ve üst-altbilgi gürültüsü ATILIR — yoksa
 *  bunlar metnin başını doldurup ana içeriği LLM penceresinin dışına itiyordu
 *  (ör. AgeSA çerez banner'ı kampanya metnini 5000+ karaktere kaydırıyordu).
 *  Ama <body class="menu-open"> ya da main'i saran "modal" sınıflı bir kap
 *  ASLA silinmez (eskiden tüm içerik gidip boş metin dönüyordu). Boş (yalnız
 *  boşluklu) bir <main> article/body'ye düşmeyi ENGELLEMEZ. */
export function bodyText(html) {
  const $ = cheerio.load(html)
  $('script,style,noscript,svg,template,iframe').remove()
  $(BLOCK_SELECTOR).after(' ')
  const bodyLen = clean($('body').text()).length || 1
  $(NOISE_SELECTOR)
    .filter((_, el) => isNoise($, el, bodyLen))
    .remove()
  const pick = (sel) => clean($(sel).text())
  return pick('main') || pick('article') || pick('body')
}
