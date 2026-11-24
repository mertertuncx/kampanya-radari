/**
 * LLM çıktısı doğrulayıcıları — saf, ağ yok, birim-test edilebilir.
 *
 * Structured outputs FORMAT garantisi verir, İÇERİK garantisi vermez: tarih
 * bandı/takvim, uzunluk, enum ve — en önemlisi — "uydurma yok" sözleşmesi
 * (sayılar kaynak metinde geçmeli) burada uygulanır.
 */

// Geçerli kabul edilen tarih bandı (bunun dışı arşiv/hatalı sayılır).
const MIN_YEAR = 2024
const MAX_YEAR = 2031

/** 'YYYY-MM-DD' ve takvimde var olan gün (2026-02-31 → undefined). */
export function validIso(v) {
  if (typeof v !== 'string') return undefined
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim())
  if (!m) return undefined
  const [y, mo, d] = [+m[1], +m[2], +m[3]]
  if (y < MIN_YEAR || y > MAX_YEAR) return undefined
  const dt = new Date(Date.UTC(y, mo - 1, d))
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return undefined
  return `${m[1]}-${m[2]}-${m[3]}`
}

// Sıfır-genişlikli karakterler (U+200B..U+200D, U+FEFF) — başlıklarda görünmez çöp.
const ZERO_WIDTH = new RegExp('[\u200B-\u200D\uFEFF]', 'g')

/**
 * Metni temizler (işaretleme karakterleri, boşluk, sıfır-genişlikli karakterler)
 * ve `max`'ta kelime sınırında keser. `min` altı → undefined.
 */
export function cleanStr(v, max, min = 3) {
  if (typeof v !== 'string') return undefined
  // `<`/`>` at: modelin metinden kopyalayabileceği işaretlemeyi etkisizleştir.
  const s = v
    .replace(ZERO_WIDTH, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (s.length < min) return undefined
  if (s.length <= max) return s
  // Sınırı aşarsa: kelime ortasından kesme — son boşluğa kadar al, "…" ekle.
  const cut = s.slice(0, max)
  const sp = cut.lastIndexOf(' ')
  const trimmed = sp > max * 0.6 ? cut.slice(0, sp) : cut
  return trimmed.replace(/[\s.,;:–—-]+$/, '') + '…'
}

const REWARD_MAX = 130 // bunu aşan ödül kısaltılır
const REWARD_CUT = 110 // kısaltmada bakılan pencere
// Modelin kendisinin yazdığı sondaki üç nokta (istem yasaklar ama gelebilir).
const TRAILING_ELLIPSIS = /\s*(?:…|\.{3,})$/

const MIN_ITEM_CUT = 50 // kalem sınırı bundan önceyse kelime sınırında kesilir
const countOf = (s, ch) => s.split(ch).length - 1

// Pencereyi SON tam kalemde keser. ") " sınırında ")" KORUNUR (eskiden dilim ")"
// öncesinde bitiyordu → "AirPods Max (10 adet vb." gibi kapanmamış parantez).
function cutAtItem(s) {
  const cut = s.slice(0, REWARD_CUT)
  const sep = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '))
  const paren = cut.lastIndexOf(') ')
  if (Math.max(sep, paren) > MIN_ITEM_CUT) return paren > sep ? cut.slice(0, paren + 1) : cut.slice(0, sep)
  const endsOnWord = /\s/.test(s[REWARD_CUT] ?? ' ')
  return endsOnWord ? cut : cut.replace(/\s+\S*$/, '')
}

/**
 * Ödül metnini güvenli sınırda TAM bir ifadeyle tutar: "…" ile yarıda kesmek
 * yerine SON tam kalemde (virgül/noktalı virgül/parantez) kesip "vb." ekler.
 * Kesilme UZUNLUKLA belirlenir — modelin yazdığı sondaki "…" kesilme sayılmaz
 * (eskiden "İlk prim ₺2.500 hediye…" → son kelime silinip "İlk prim ₺2.500 vb.").
 * Kesim parantez İÇİNDE kaldıysa "vb." parantezi kapatır ("(10 adet, siyah vb.)").
 */
export function shortenReward(v) {
  const full = cleanStr(v, Infinity)
  if (!full) return full
  const s = full.replace(TRAILING_ELLIPSIS, '')
  if (s.length < 3) return undefined
  if (s.length <= REWARD_MAX) return s
  const base = cutAtItem(s).replace(/[\s,;:–—(-]+$/, '')
  return base + (countOf(base, '(') > countOf(base, ')') ? ' vb.)' : ' vb.')
}

const ACTION_MONTHS =
  'ocak|şubat|subat|mart|nisan|mayıs|mayis|haziran|temmuz|ağustos|agustos|eylül|eylul|ekim|kasım|kasim|aralık|aralik'
// Tarihe kesmeyle bağlanan hâl eki ("2026'ya", "Haziran'a", "30.06.2026'dan").
const DATE_SUFFIX = "(?:['’]\\p{L}+)?"
// Tarihin önündeki sınır sözü ("en geç 30 Haziran'a kadar") — tarihle birlikte gider.
const DATE_PREFIX = '(?:\\ben\\s+(?:geç|son)\\s+)?'
// Tarihi izleyen zaman edatı — tarihle BİRLİKTE gider, yoksa "'ya kadar …" artığı kalıyordu.
// Edat zinciri de tek parça: "boyunca ve sonrasında", "tarihinden önce", "yılı sonuna kadar".
const POSTPOS_WORD =
  '(?:sonuna kadar|kadar|itibaren|itibarıyla|itibariyle|arasında|arası|boyunca|içinde|öncesinde|sonrasında|önce|sonra)'
const DATE_POSTPOS =
  `(?:\\s+tarih\\p{L}*)?(?:\\s+yıl\\p{L}*)?(?:\\s+${POSTPOS_WORD})?` +
  '(?:\\s+(?:ve|veya)\\s+(?:sonrası(?:nda)?|öncesi(?:nde)?))?'
// Günlü tarih: "30 Haziran 2026'ya kadar", "5-30 Haziran 2026 arasında", yılsız "30 Haziran'a kadar".
const DAY_MONTH_RE = new RegExp(
  `${DATE_PREFIX}\\b\\d{1,2}(?:\\s*[-–—]\\s*\\d{1,2})?\\s+(?:${ACTION_MONTHS})\\p{L}*(?:\\s+20\\d{2})?${DATE_SUFFIX}${DATE_POSTPOS}`,
  'giu',
)
// Günsüz ay: "Nisan ayı boyunca", "Haziran ayında", "Mart ayına kadar", "Haziran 2026'dan sonra",
// "Kasım'ın sonuna kadar", "Haziran sonuna kadar". Grup 2 = GÜÇLÜ işaret (yıl / "ayı…" / kesme eki).
const MONTH_ONLY_RE = new RegExp(
  `${DATE_PREFIX}(?<![\\p{L}\\d])(${ACTION_MONTHS})(?!\\p{L})((?:\\s+20\\d{2})?(?:\\s+ay[ıi]\\p{L}*)?${DATE_SUFFIX})${DATE_POSTPOS}`,
  'giu',
)
// Ay adıyla yazılan CİNS isimler: "belirli aralık içinde" (zaman aralığı), ekim (tarım), ocak.
// Güçlü işaret yoksa YALNIZ büyük harfle ("Aralık içinde") tarih sayılır — eskiden
// "Belirli aralık içinde katkı yap" → "Belirli katkı yap" oluyordu.
const NOUN_MONTHS = new Set(['ocak', 'ekim', 'aralık', 'aralik'])
const isLowerInitial = (w) => w[0] === w[0].toLocaleLowerCase('tr')
function monthOnly(m, month, strong) {
  if (m.trimEnd().endsWith(month)) return m // ardında işaret yok: yalın ay adı ("Haziran Kampanyası")
  if (!strong && NOUN_MONTHS.has(month.toLocaleLowerCase('tr')) && isLowerInitial(month)) return m
  return ' '
}
const DATE_RULES = [
  [DAY_MONTH_RE, ' '],
  [MONTH_ONLY_RE, monthOnly],
  // "30.06.2026'ya kadar"
  [new RegExp(`${DATE_PREFIX}\\b\\d{1,2}[./]\\d{1,2}[./]20\\d{2}\\b${DATE_SUFFIX}${DATE_POSTPOS}`, 'giu'), ' '],
  // Yıl: yalnız bağımsız, kampanya-makul yıl (2020-2039); "₺2050"/"2050 TL" gibi TUTAR
  // ve "2000 puan" gibi miktar korunur.
  [new RegExp(`(?<![₺\\d.,])\\b20[23]\\d\\b(?!\\s*(?:TL|₺|lira)|[.,]\\d)${DATE_SUFFIX}${DATE_POSTPOS}`, 'giu'), ' '],
]

/**
 * Action metninden tarih ifadelerini temizler (tarihler ayrı alanda gösterilir).
 * Tarihe bağlı hâl eki/edat da gider; temizlik kırık parça bırakırsa (kesmeyle
 * başlayan metin) eylem DÜŞER — bozuk cümle yayınlanmaz.
 */
export function stripDates(s) {
  if (!s) return s
  const stripped = DATE_RULES.reduce((acc, [re, rep]) => acc.replace(re, rep), s)
  const t = stripped
    .replace(/(?:^|\s)[-–—](?=\s|$)/g, ' ') // aralıktan artan yalnız tire
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;])/g, '$1')
    .trim()
    .replace(/^[,.;:–—-]+\s*/, '')
    .replace(/^(?:ile|ve|veya)\s+/i, '')
    .replace(/[\s.,;:–—-]+$/, '')
  if (/^['’]/.test(t)) return undefined
  return t.length >= 3 ? t : undefined
}

// — Kampanya türü — analiz çıktısı bu anahtarlarla sınırlanır —
export const TYPES = new Set([
  'ek-katki', 'cekilis', 'hediye', 'indirim', 'tavsiye',
  'hosgeldin', 'taksit', 'sadakat', 'diger',
])

/**
 * Tür enum kilidi. Boş/yok → undefined (çağıran mevcut türü EZMEZ — eskiden
 * null 'diger'e dönüp gerçek türün üzerine yazıyordu); tanımsız değer → 'diger'.
 */
export function validType(v) {
  const t = String(v ?? '').toLowerCase().trim()
  if (!t) return undefined
  return TYPES.has(t) ? t : 'diger'
}

const CATS = new Set(['bes', 'hayat', 'marka', 'diger'])
export const isCategory = (c) => CATS.has(c)

/** Detaydan gelen kategori; geçersiz/boşsa undefined (mevcut sınıflandırma kalır). */
export function validCategory(v) {
  const c = String(v || '').toLowerCase().trim()
  return CATS.has(c) ? c : undefined
}

// Eylem metninde tutar/oran olmamalı (koşul ayrıntısıdır, eylem değil). Tutara
// bağlı karşılaştırma ("üzeri/üstü/altı") ve ölçü ("tutarında/tutarda") da gider —
// eskiden "Ayda 3.000 TL üzeri katkı yap" → "Ayda üzeri katkı yap" kalıyordu.
// "katkı payı" YALNIZ araç hâlinde ("katkı payıyla", "katkı payı ile") tutara aittir;
// yalın hâli fiilin NESNESİDİR ("… katkı payı öde") ve korunur.
const AMOUNT_MULT = '(?:b[iİıI]n|m[iİıI]lyon|m[iİıI]lyar)'
const ACTION_AMOUNT = new RegExp(
  '\\s*(?:(?:en az|en fazla|minimum|maksimum|asgari|azami|aylık|toplam)\\s+)?' +
    '(?:' +
    [
      `₺\\s*\\d[\\d.,]*(?:\\s*${AMOUNT_MULT})?`,
      `\\d[\\d.,]*\\s*${AMOUNT_MULT}(?:\\s*(?:TL|₺|lira))?`,
      '\\d[\\d.,]*\\s*(?:TL|₺|lira)',
      '%\\s*\\d+(?:[.,]\\d+)?',
      'yüzde\\s+\\d+(?:[.,]\\d+)?',
    ].join('|') +
    ")(?:['’]?[a-zçğıöşü]*)?" +
    '(?:\\s+(?:ve\\s+)?(?:üzeri|üstü|altı)(?:nde|nda)?)?' +
    '(?:\\s+(?:katkı pay[ıi](?:nız)?(?:y?la|\\s+ile)|tutar(?:ın)?da|değerinde))?(?:\\s+ile)?',
  'gi',
)
// ≤16 kelime OLDUĞU GİBİ kalır (HEAD davranışı; 15 kelimelik gerçek eylem "… kartı ile öde"
// 14'e kesilince fiilini yitiriyordu); daha uzunu 14 kelimede kesilir.
const ACTION_KEEP_WORDS = 16
const ACTION_CUT_WORDS = 14

/**
 * action güvenlik ağı: emir-kipi tek eylem, KISA, tutar/tarih içermez. Boş/çok
 * kısaysa undefined; ACTION_KEEP_WORDS'ü aşarsa ACTION_CUT_WORDS'te keser (sarkan
 * bağlaç "… belirlemek ve" bırakılmaz).
 */
export function validAction(v) {
  if (typeof v !== 'string') return undefined
  const s = v.replace(ACTION_AMOUNT, ' ').replace(/\s{2,}/g, ' ').trim()
  if (s.length < 4) return undefined
  const words = s.split(/\s+/)
  if (words.length <= ACTION_KEEP_WORDS) return s
  return words
    .slice(0, ACTION_CUT_WORDS)
    .join(' ')
    .replace(/[\s.,;:–—-]+$/, '')
    .replace(/\s+(?:ve|veya|ile|ya da)$/i, '')
}

// — "Uydurma yok" doğrulaması: sayılar kaynak metinde geçmeli —

const MULT = { bin: 1e3, milyon: 1e6, milyar: 1e9 }
const GROUNDING_MIN = 10 // altı kontrol dışı ("6 ay", "3 taksit")

// Binlik ayırıcı YALNIZ '.' (boşluk komşu tablo hücrelerini yapıştırıyordu);
// grup ardından rakam gelemez ("30.06.2026" → 30 · 6 · 2026, "06202" değil).
const NUM_RE = /(?<!\d)(\d{1,3}(?:\.\d{3})+(?!\d)|\d+)(?:,(\d+))?/g
// Çarpanlı tutar: "100 bin", "1,5 milyon", "1.5 MİLYON", "2.500 bin", "bin'e/milyonluk".
const MULT_RE =
  /(?<!\d)(\d{1,3}(?:\.\d{3})+(?!\d)|\d+)(?:[.,](\d{1,2})(?!\d))?\s*(b[iı]n|m[iı]lyon|m[iı]lyar)(?:['’]?\p{L}{0,4})?(?!\p{L})/gu
// Yalnız KAYNAK tarafında (cömert): başka yazım biçimleri.
const LENIENT_RES = [
  /(?<!\d)(\d+)\.(\d{1,2})(?!\d)/g, // "12.5" (noktalı ondalık)
  /(?<!\d)(\d{1,3}(?:[ \u00A0\u202F]\d{3})+)(?!\d)/g, // "2 500" (boşluk binlik)
  /(?<!\d)(\d{1,3}(?:,\d{3})+)(?![\d,])/g, // "2,500" (İngilizce binlik)
]

// İngilizce binlik "5,000" / "1,000,000": ÇIKTI tarafında da TAM SAYI (eskiden ','
// hep ondalık okunuyordu → "₺5,000" = 5 → GROUNDING_MIN altı → uydurma denetimden kaçıyordu).
const COMMA_GROUPED_RE = /(?<![\d.,])(\d{1,3}(?:,\d{3})+)(?!\d|[.,]\d)/g
// Bileşik tutar "2 bin 500 TL" = 2.500 (eskiden {2000, 500} → doğru "₺2.500" düşüyordu).
// Para birimi şart: "100 bin 12 ay" gibi komşu sayılar birleştirilmez.
const COMPOUND_RE = /(?<![\d.,])(\d{1,3})\s*b[iı]n\s+(\d{1,3})(?=\s*(?:tl\b|₺|lira))/gu

const norm = (v) => Math.round(v * 100) / 100
const toNum = (int, dec) => norm(parseFloat(`${int.replace(/\./g, '')}.${dec ?? 0}`))
const lowerTr = (text) => String(text ?? '').toLocaleLowerCase('tr')
const multValue = (_, int, dec, word) => norm(toNum(int, dec) * MULT[word.replace('ı', 'i')])
const compoundValue = (_, thousands, rest) => Number(thousands) * 1000 + Number(rest)
const groupedValue = (_, digits) => Number(digits.replace(/,/g, ''))

// Eşleşmeleri değerine çevirip kümeye ekler; metinden SİLER ki parçalar ("100 bin"
// → 100, "5,000" → 5 · 0) ayrıca sayılmasın. Kalan metni döndürür.
function take(text, re, valueOf, out) {
  return text.replace(re, (...m) => {
    out.add(valueOf(...m))
    return ' '
  })
}
const takeMultiplied = (text, out) => take(text, MULT_RE, multValue, out)

/**
 * Metindeki sayıları DEĞER kümesi olarak döndürür (Set<number>): "2.500" → 2500,
 * "2.500,00" → 2500, "1,5 MİLYON" → 1500000, "5,000" → 5000, "2 bin 500 TL" → 2500,
 * "30.06.2026" → {30, 6, 2026}.
 */
export function numbersIn(text) {
  const out = new Set()
  const noCompound = take(lowerTr(text), COMPOUND_RE, compoundValue, out)
  const rest = take(takeMultiplied(noCompound, out), COMMA_GROUPED_RE, groupedValue, out)
  for (const m of rest.matchAll(NUM_RE)) out.add(toNum(m[1], m[2]))
  return out
}

// Kaynak kümesi numbersIn'in ÜST kümesidir: ondalığın tam kısmı ("2.500,50" →
// 2500 de), noktalı ondalık, boşluk/virgül binlik, bileşik "2 bin 500" (parçaları da) kabul edilir.
function sourceNumbers(text) {
  const out = new Set()
  const lower = lowerTr(text)
  for (const m of lower.matchAll(COMPOUND_RE)) out.add(compoundValue(...m))
  const rest = takeMultiplied(lower, out)
  for (const m of rest.matchAll(NUM_RE)) {
    out.add(toNum(m[1], m[2]))
    if (m[2]) out.add(toNum(m[1]))
  }
  const [dotDec, ...grouped] = LENIENT_RES
  for (const m of rest.matchAll(dotDec)) out.add(toNum(m[1], m[2]))
  for (const re of grouped) for (const m of rest.matchAll(re)) out.add(toNum(m[1].replace(/[^\d]/g, '')))
  return out
}

/**
 * Çıktı metnindeki ≥10 her sayı kaynak metinde de geçiyor mu? (Küçük sayılar —
 * "6 ay", "3 taksit" — bağlamla doğrulanamayacak kadar yaygın; kontrol dışı.)
 * Karşılaştırma DEĞERLE yapılır; çıktıdaki "₺100 bin" yalnız 100.000 olarak denetlenir.
 */
export function isGrounded(output, source) {
  if (!output) return true
  const src = sourceNumbers(source)
  for (const n of numbersIn(output)) {
    if (n >= GROUNDING_MIN && !src.has(n)) return false
  }
  return true
}

// — Sayım bağlamı: "12 firma", "30 kampanyanın", "18 tanesi", "8 emeklilik şirketi",
// "kampanya sayısı 31", "Garanti BBVA Emeklilik (15)". Sayımlar KESİN olgudur; ISO bitiş
// tarihlerindeki gün (≤31) ya da bir ödül rakamı bir sayımı "dayanaklı" kılmamalı.
const COUNT_NOUN = '(?:firma|şirket|sigortacı|kurum|kuruluş|kampanya|tane|adet)'
const COUNT_ADJ = '(?:yeni|aktif|farklı|ayrı|güncel|toplam|sigorta|emeklilik)'
const COUNT_RES = [
  new RegExp(`(?<![\\d.,₺%])(\\d+)(?:['’]\\p{L}+)?\\s+(?:${COUNT_ADJ}\\s+)?${COUNT_NOUN}`, 'gu'),
  new RegExp(`${COUNT_NOUN}\\p{L}*\\s+sayısı\\s+(\\d+)(?![\\d.,])`, 'gu'),
  /\((\d{1,3})\)/g,
]

/** Metindeki SAYIM bağlamlı sayılar (Set<number>) — eşik YOK: "9 firma" de sayımdır. */
export function countsIn(text) {
  const t = lowerTr(text)
  return new Set(COUNT_RES.flatMap((re) => [...t.matchAll(re)].map((m) => Number(m[1]))))
}

/** Çıktıdaki her sayım `allowed` (JS'te hesaplanmış kesin sayımlar) içinde mi? */
export function countsGrounded(output, allowed) {
  for (const n of countsIn(output)) if (!allowed.has(n)) return false
  return true
}

const words = (s) =>
  new Set(
    String(s ?? '')
      .toLocaleLowerCase('tr')
      .split(/[^\p{L}\d]+/u)
      .filter((w) => w.length > 2),
  )

/**
 * Özet ödülü tekrar ediyorsa (kelimelerinin ≥%70'i ödülde de var) undefined —
 * kartta aynı cümle iki kez okunmasın (sözleşme: summary reward'ı tekrar etmez).
 */
export function dedupeSummary(summary, reward, threshold = 0.7) {
  if (!summary || !reward) return summary
  const sw = words(summary)
  if (!sw.size) return summary
  const rw = words(reward)
  const shared = [...sw].filter((w) => rw.has(w)).length
  return shared / sw.size >= threshold ? undefined : summary
}
