/**
 * İçerik-düzeyi yinelenen kampanya birleştirme — saf, test edilebilir modül.
 *
 * Aynı kampanya bazen birden çok belge olarak yayımlanır (kampanya + "koşulları"
 * + "legal metin" + "ek fayda metni" PDF'leri) ya da aynı platformu paylaşan iki
 * tüzel şirkette birden görünür. URL'leri farklı olduğu için URL tekilleme bunları
 * yakalayamaz; başlıktan türetilen normalleştirilmiş anahtarla (aynı şirket
 * AİLESİ içinde) birleştirilir ve kanonik ürün sahibine atfedilir. Birleşme
 * BASKI (edition) içinde kalır: anahtarı paylaşan ama dönemi/ay etiketi ayrışan
 * kayıtlar ("Temmuz 2026" / "Ağustos 2026") ayrı kampanyadır.
 *
 * Birleşik kaydın alanları üç ROL'den gelir (bkz. mergeMembers):
 *  - kimlik (başlık, kaynak, şirket, id): kanonik şirket → en dolu belge;
 *  - dönem (startDate + endDate): bitişler çakışıyorsa EN GEÇ biten belge;
 *  - fayda (reward + metric): dönemle AYNI belgeden, paket olarak.
 *
 * fetch-campaigns.mjs buradan import eder; main() yan etkisi YOKTUR — birim
 * testleri modülü güvenle import edebilir.
 */

// Türkçe harfleri ASCII'ye katlar. Katlama küçük harfe çevirmeden ÖNCE yapılır:
// 'İ'.toLowerCase() → 'i' + U+0307 (birleşen nokta) üretir ve slug'da tireye
// dönüşüyordu ("İndirim" → "i-ndirim") — aynı kampanya büyük/küçük harf farkıyla
// ayrı anahtar alıyordu. Kalan aksanlar (é, â…) NFKD + işaret silme ile düşer.
const TR_FOLD = {
  ç: 'c', Ç: 'c', ğ: 'g', Ğ: 'g', ı: 'i', İ: 'i', I: 'i',
  ö: 'o', Ö: 'o', ş: 's', Ş: 's', ü: 'u', Ü: 'u',
}
const foldTr = (s) =>
  (s || '')
    .replace(/[çÇğĞıİIöÖşŞüÜ]/g, (ch) => TR_FOLD[ch])
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

const slugifyFull = (s) =>
  foldTr(s).replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

/** URL/id-dostu slug; `max` karakterde kesilir (kesik uçtaki tire atılır). */
export const slugify = (s, max = 60) => slugifyFull(s).slice(0, max).replace(/-+$/, '')

const MONTH_ORDER = [
  'ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz',
  'agustos', 'eylul', 'ekim', 'kasim', 'aralik',
]
const MONTH_TOKENS = new Set(MONTH_ORDER)

// Belge-türü/ay gürültüsü — başlık anahtarına girmez.
export const KEY_STOP = new Set([
  'kampanya', 'kampanyasi', 'kampanyalari', 'kampanyalar', 'kampanyanin',
  'kosullari', 'kosul', 'kosullar', 'kosullarinin',
  'cekilis', 'cekilisi', 'legal', 'metin', 'metni', 'metinleri',
  'ek', 'fayda', 'taahhutname', 'aydinlatma', 'sart', 'sartlar', 'sartlari',
  've', 'ile', 'tl',
  ...MONTH_TOKENS,
])

// ---- Başlık token'ları -------------------------------------------------------
// Sayısal ifade: önek (₺/%) + tam kısım (binlik gruplu ya da düz) + ondalık
// (virgül; % önekliyse nokta; öneksiz TEK haneli nokta: "1.5 kat") + sonek
// (tl/₺). "01.06" / "1.6.2026" noktalı tarih kalır (2 hane ya da ardından nokta).
// Harfe bitişik sayı ("3g") kelime token'ı kalır. Diğer her şey ayırıcıdır.
const TOKEN_RE =
  /(?:([₺%])\s*)?(\d{1,3}(?:[.,]\d{3})+(?!\d)|\d+)(?:(?:,|(?<=%\s*\d+)\.)(\d{1,2})(?!\d)|\.(\d)(?![.\d]))?(\s*(?:tl|₺)(?![a-z0-9]))?(?![a-z])|[a-z0-9]+/g

// Tutar/oran ('qty') ASLA tarih gürültüsü sayılmaz: "₺2.000" bir yıl, "%1,5" bir
// gün-ay çifti değildir (eskiden ikisi de anahtardan düşüp farklı kampanyalar
// birleşiyordu). Düz sayı 'num'; ondalık "1,5"/"1.5" → "1d5" (tek, sayı-dışı token).
function numberToken(m, sep) {
  const [, prefix, int, commaDec, dotDec, suffix] = m
  const dec = commaDec ?? dotDec
  const digits = int.replace(/[.,]/g, '')
  const isQty = Boolean(prefix || suffix || dec || digits !== int)
  return { text: dec ? `${digits}d${dec}` : digits, kind: isQty ? 'qty' : 'num', sep }
}

/** Başlığı {text, kind: word|num|qty, sep} token'larına böler; `sep`, önceki
 *  token ile arasındaki boşluksuz ayırıcıdır ("01.06" → '.', "2+1" → '+'). */
function tokenizeTitle(title) {
  const s = foldTr(title)
  const out = []
  let last = 0
  for (const m of s.matchAll(TOKEN_RE)) {
    const sep = s.slice(last, m.index).replace(/\s+/g, '')
    last = m.index + m[0].length
    out.push(m[2] === undefined ? { text: m[0], kind: 'word', sep } : numberToken(m, sep))
  }
  return out
}

// Ardından bu birimler gelen 19xx/20xx sayısı YIL değil tutardır ("2000 Mil").
const AMOUNT_UNITS = new Set(['mil', 'puan', 'bolpuan', 'parafpara', 'worldpuan', 'maxipuan', 'chip'])

const isYear = (t) => t?.kind === 'num' && /^(19|20)\d{2}$/.test(t.text)
const isUnit = (t) => t?.kind === 'word' && AMOUNT_UNITS.has(t.text)
/** Tek başına duran yıl (tutar birimi önünde değil). */
const isYearAt = (tokens, i) => isYear(tokens[i]) && !isUnit(tokens[i + 1])
const numVal = (t) => (t?.kind === 'num' ? Number(t.text) : NaN)
const isDay = (t) => numVal(t) >= 1 && numVal(t) <= 31
const isMonthNum = (t) => numVal(t) >= 1 && numVal(t) <= 12
const isMonthWord = (t) => t?.kind === 'word' && MONTH_TOKENS.has(t.text)
const DATE_SEPS = new Set(['.', '/', '-'])
const RANGE_SEPS = new Set(['-', '–', '—'])

// Gün → ay sırası (Türkçe): "15 Haziran" ya da aralık başı "5-30 Haziran".
// "Haziran 1 Ay Bizden"deki 1 ay ADINDAN SONRA gelir → tarih değil, kalır.
function isDayBeforeMonth(tokens, i) {
  const next = tokens[i + 1]
  if (isMonthWord(next) && next.sep === '') return true
  const after = tokens[i + 2]
  return isDay(next) && RANGE_SEPS.has(next.sep) && isMonthWord(after) && after.sep === ''
}

// Aynı tarih ayırıcısıyla (./-) bağlı ardışık düz sayı zincirleri ("01.06.2026").
function numericChains(tokens) {
  const chains = []
  let cur = []
  tokens.forEach((t, i) => {
    // Zincirin ayırıcısı ilk bağla belirlenir; sonraki bağlar aynı olmalı.
    const chainSep = cur.length > 1 ? tokens[cur[1]].sep : t.sep
    const links = cur.length > 0 && t.kind === 'num' && DATE_SEPS.has(t.sep) && t.sep === chainSep
    if (links) {
      cur = [...cur, i]
      return
    }
    if (cur.length >= 2) chains.push(cur)
    cur = t.kind === 'num' ? [i] : []
  })
  if (cur.length >= 2) chains.push(cur)
  return chains
}

// Gerçek bir sayısal tarih şekli mi: g.a.yyyy / yyyy-aa-gg, g.a / g/a, aa.yyyy.
// "2-3 Ay" ('-' ile yılsız çift) ve "2+1" ('+' zincir kurmaz) tarih DEĞİLDİR.
function isNumericDate(ts) {
  const [a, b, c] = ts
  if (ts.length === 3) {
    return (isDay(a) && isMonthNum(b) && isYear(c)) || (isYear(a) && isMonthNum(b) && isDay(c))
  }
  if (ts.length !== 2) return false
  if ((isMonthNum(a) && isYear(b)) || (isYear(a) && isMonthNum(b))) return true
  return b.sep !== '-' && isDay(a) && isDay(b) && (isMonthNum(a) || isMonthNum(b))
}

// Tarih gürültüsü token indeksleri: yıl, gün-ay, sayısal tarih zinciri.
// Kampanyayı AYIRT EDEN sayılar ("1 Ay Bizden" ≠ "3 Ay Bizden", "2+1" ≠ "3+1",
// "₺5.000" ≠ "₺10.000", "%1,5" ≠ "%2,5", "2000 Mil" ≠ "2026 Mil") anahtarda KALIR.
function dateNoiseIndices(tokens) {
  const noise = new Set()
  tokens.forEach((t, i) => {
    if (isYearAt(tokens, i) || (isDay(t) && isDayBeforeMonth(tokens, i))) noise.add(i)
  })
  for (const chain of numericChains(tokens)) {
    if (isNumericDate(chain.map((i) => tokens[i]))) chain.forEach((i) => noise.add(i))
  }
  return noise
}

// Başlığı, belge-türü/ay/tarih gürültüsünden arındırılmış bir anahtara indirger.
// Kesme (60 karakter) YAPILMAZ: uzun başlıklar 60. karakterden sonra ayrışabilir.
export function normalizeTitleKey(title) {
  const tokens = tokenizeTitle(title)
  const noise = dateNoiseIndices(tokens)
  const key = tokens
    .filter((t, i) => !noise.has(i) && !(t.kind === 'word' && KEY_STOP.has(t.text)))
    .map((t) => t.text)
    .join(' ')
  // Tüm kelimeler elendiyse (anlamsız anahtar) tam slug'a düş — yanlış birleşmeyi önler.
  return key.length >= 3 ? key : slugifyFull(title)
}

// ---- Baskı (edition) kimliği -------------------------------------------------
// Ay/yıl anahtardan düşer (belge kopyaları birleşsin diye) → aynı serinin AYRI
// baskıları ("Temmuz 2026" / "Ağustos 2026", Ocak/Haziran "Karne Hediyesi") aynı
// dedupeKey'i paylaşır. Baskıları tarih aralığı ve başlık etiketi ayırır.

function monthSpan(from, to) {
  const out = []
  for (let i = MONTH_ORDER.indexOf(from); ; i = (i + 1) % 12) {
    out.push(MONTH_ORDER[i])
    if (MONTH_ORDER[i] === to) return out
  }
}

// Aralığın bitiş ayı: "Haziran - Ağustos", "1 Ocak - 31 Mart",
// "Ocak 2026 - Mart 2026" (araya tek sayı girebilir). Aralık değilse null.
function rangeEndMonth(tokens, i) {
  const [n1, n2] = [tokens[i + 1], tokens[i + 2]]
  if (isMonthWord(n1) && RANGE_SEPS.has(n1.sep)) return n1.text
  const bridged =
    n1?.kind === 'num' && isMonthWord(n2) && (RANGE_SEPS.has(n1.sep) || RANGE_SEPS.has(n2.sep))
  return bridged ? n2.text : null
}

// Başlıktaki ay adları (aralıklar ara aylarla açılır) ve yıllar.
function editionLabel(title) {
  const tokens = tokenizeTitle(title)
  const months = new Set()
  const years = new Set()
  tokens.forEach((t, i) => {
    if (isYearAt(tokens, i)) years.add(t.text)
    if (!isMonthWord(t)) return
    const to = rangeEndMonth(tokens, i)
    for (const m of to ? monthSpan(t.text, to) : [t.text]) months.add(m)
  })
  return { months, years }
}

const disjoint = (a, b) => a.size > 0 && b.size > 0 && ![...a].some((x) => b.has(x))

/** İki başlığın ay/yıl etiketleri ayrışıyor mu ("Temmuz 2026" ≠ "Ağustos 2026").
 *  Etiketsiz başlık hiçbiriyle çatışmaz. */
export function labelsConflict(a, b) {
  const la = editionLabel(a?.title)
  const lb = editionLabel(b?.title)
  return disjoint(la.months, lb.months) || disjoint(la.years, lb.years)
}

const hasPeriod = (c) => Boolean(c?.startDate || c?.endDate)
const isFullyDated = (c) => Boolean(c?.startDate && c?.endDate)
const hasLabel = (c) => {
  const { months, years } = editionLabel(c?.title)
  return months.size > 0 || years.size > 0
}

/** Dönemler (eksik uç = açık uç) kesişiyor mu; en az birinde tarih yoksa null
 *  (kanıt yok). Tolerans YOK: ardışık aylık baskılar (07-31 / 08-01) ayrıktır. */
export function periodsIntersect(a, b) {
  if (!hasPeriod(a) || !hasPeriod(b)) return null
  const [as, ae] = [a.startDate || '0000-01-01', a.endDate || '9999-12-31']
  const [bs, be] = [b.startDate || '0000-01-01', b.endDate || '9999-12-31']
  return as <= be && bs <= ae
}

/** Aynı baskı olabilirler mi. İkisi de TAM tarihliyse (başlangıç + bitiş) yalnız
 *  tarihler karar verir — "Yılbaşı 2026" ile "Koşulları (Aralık 2025)" aynı
 *  dönemdeyse aynı baskıdır. Aksi halde etiket çatışmamalı ve dönemler ayrık
 *  olmamalı (açık uç tek başına kanıt sayılmaz). */
// TAM tarihli kaydın kapsadığı aylar (12+ ay → hepsi).
function periodMonths(c) {
  const out = new Set()
  let [y, m] = [Number(c.startDate.slice(0, 4)), Number(c.startDate.slice(5, 7))]
  const [ey, em] = [Number(c.endDate.slice(0, 4)), Number(c.endDate.slice(5, 7))]
  for (let n = 0; n < 12 && (y < ey || (y === ey && m <= em)); n++) {
    out.add(MONTH_ORDER[m - 1])
    m = m === 12 ? 1 : m + 1
    if (m === 1) y++
  }
  return out
}
const labelVsPeriod = (a, b) => isFullyDated(b) && disjoint(editionLabel(a?.title).months, periodMonths(b))
export function sameEdition(a, b) {
  const overlap = periodsIntersect(a, b)
  if (isFullyDated(a) && isFullyDated(b)) return overlap
  return overlap !== false && !labelsConflict(a, b) && !labelVsPeriod(a, b) && !labelVsPeriod(b, a)
}

// Aynı platformu paylaşan ayrı tüzel şirketlerde BİREBİR aynı adlı kampanyalar
// tek kayıtta toplanır ve KANONİK (asıl ürün sahibi) şirkete atfedilir.
// Türkiye Sigorta (hayat-dışı), BES kampanyalarını Türkiye Hayat ve Emeklilik ile
// aynen yayımlıyor → kanonik: turkiye-hayat (TS kopyaları onunla birleşir).
export const INSURER_FAMILY = { 'turkiye-sigorta': 'turkiye-hayat' }
export const familyOf = (slug) => INSURER_FAMILY[slug] || slug
export const isCanonicalInsurer = (slug) => !(slug in INSURER_FAMILY)

/**
 * Dedupe SONRASI hâlâ kanonik olmayan kollarda kalan kayıtları (ör. Türkiye Hayat
 * sayfası o koşuda alınamadığında Türkiye Sigorta'nın BES/hayat ikizleri; `id`
 * BİLEREK kaynak slug'ıyla kalır ki çalkalanmasın — dedupeKey zaten familyOf
 * kullandığından firstSeen/carryForward eşleşmesi değişmez) aile
 * kanoniğine taşır — insurerSlug kayıt defteri sözleşmesi bozulmasın. Saf.
 * @param {object[]} list
 * @param {Record<string, string>} nameBySlug  kanonik slug → resmî şirket adı
 */
export function canonicalizeFamily(list, nameBySlug) {
  return list.map((c) => {
    if (!c || isCanonicalInsurer(c.insurerSlug)) return c
    const slug = familyOf(c.insurerSlug)
    return { ...c, insurerSlug: slug, insurer: nameBySlug[slug] || c.insurer }
  })
}

// Veri eksiksizliği skoru — yinelenenler arasında "en dolu" kaydı seçmek için.
export function completenessScore(c) {
  let s = 0
  if (c.endDate) s += 3
  if (c.startDate) s += 1
  if (c.reward) s += Math.min(c.reward.length, 240) / 40
  if (c.summary) s += 1
  if (c.metric) s += 1
  if (c.product) s += 0.5
  if (c.action) s += 0.5
  if (c.name) s += 0.25
  return s
}

const GAP_FIELDS = [
  'startDate', 'endDate', 'reward', 'summary',
  'metric', 'product', 'action', 'name', 'type',
]

// Eksik alanları yedek kayıttan doldurur (çakışan içeriği EZMEZ); ödül ikisinde
// de varsa daha zengin (uzun) olanı, highlights'ı birleştirir. Saf: girdileri
// DEĞİŞTİRMEZ, birleşik YENİ kayıt döndürür. Yalnız AYNI dönemli belgeler için
// doğrudur — bitişleri çakışan belgeleri mergeMembers ayrı ele alır.
export function mergeInto(keep, drop) {
  const out = { ...keep }
  for (const f of GAP_FIELDS) {
    if (!out[f] && drop[f]) out[f] = drop[f]
  }
  if (out.reward && drop.reward && drop.reward.length > out.reward.length) {
    out.reward = drop.reward
  }
  if (drop.highlights?.length) {
    out.highlights = [...new Set([...(keep.highlights || []), ...drop.highlights])]
  }
  return out
}

/** Dedupe grup anahtarı — firstSeen kaydı da aynı anahtarı kullanır (kararlı:
 *  id/sourceUrl'in aksine LLM salınımından ve belge seçiminden etkilenmez). */
export const dedupeKey = (c) => `${familyOf(c.insurerSlug)}|${normalizeTitleKey(c.title)}`

// ---- Birleşme rolleri: kimlik / dönem / fayda --------------------------------

const DESCRIPTIVE_FIELDS = ['summary', 'product', 'action', 'name', 'type']
const BENEFIT_FIELDS = ['reward', 'metric']
const PERIOD_FIELDS = ['startDate', 'endDate']

// Yalnız tanımlayıcı alanların boşluklarını doldurur — dönem ve fayda (ödül/
// metrik) bazda kalır. Saf.
function mergeDescriptive(keep, drop) {
  const out = { ...keep }
  for (const f of DESCRIPTIVE_FIELDS) if (!out[f] && drop[f]) out[f] = drop[f]
  return out
}

const pick = (src, fields) =>
  Object.fromEntries(fields.filter((f) => src?.[f]).map((f) => [f, src[f]]))
const omit = (obj, fields) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !fields.includes(k)))
const endOf = (c) => c.endDate || ''

/** Bilinen bitiş tarihleri birbirinden farklı mı (uzatma / eski dönem PDF'i). */
export const endsConflict = (members) =>
  new Set(members.map((m) => m.endDate).filter(Boolean)).size > 1

/**
 * Aynı baskının belgelerini tek kayda indirir; `ranked[0]` KİMLİK kaydıdır.
 * - Bitişler çakışmıyorsa: boşluk doldurma (mergeInto) — eksik tarih de dolar.
 * - Çakışıyorsa: DÖNEM en geç biten belgeden (başlangıcı yoksa ilk bilinen
 *   başlangıç); ödül+metrik PAKETİ dönem belgesinden, onda yoksa paketi olan ilk
 *   belgeden. "Uzun ödül kazanır" UYGULANMAZ — eski dönemin ödülü uzatılmış
 *   kampanyanın kartına karışmaz; kanonik kimlik eski bitişle kampanyayı gizlemez.
 * Saf: yeni kayıt döndürür.
 */
export function mergeMembers(ranked) {
  const [keep, ...rest] = ranked
  if (!endsConflict(ranked)) return rest.reduce(mergeInto, keep)
  const period = ranked.reduce((a, b) => (endOf(b) > endOf(a) ? b : a))
  const benefit = [period, ...ranked].find((m) => BENEFIT_FIELDS.some((f) => m[f]))
  const startDate = period.startDate || ranked.find((m) => m.startDate)?.startDate
  const base = omit(rest.reduce(mergeDescriptive, keep), [...BENEFIT_FIELDS, ...PERIOD_FIELDS])
  return { ...base, ...pick({ startDate, endDate: period.endDate }, PERIOD_FIELDS), ...pick(benefit, BENEFIT_FIELDS) }
}

// ============================================================
// Anlamsal ikinci geçiş — AYNI kampanyanın FARKLI sözcüklerle ifade edilmiş
// ikilileri (ör. VakıfBank "Bir Taksit Bizden" = Türkiye Hayat "Bir Ay Bizden").
// Başlık-bazlı dedupeKey bunları yakalayamaz (farklı başlık). Burada deterministik
// BLOKLAMA aday kümeleri üretir; LLM tahkimi (llm.mjs sameCampaignBatch) hangilerinin
// gerçekten aynı olduğunu söyler; applySemanticMerge aynı rol modeliyle birleştirir.
// ============================================================

const MS_DAY = 86_400_000
const dateMs = (d) => (d ? Date.parse(`${d}T00:00:00Z`) : NaN)

/** İki kaydın [startDate,endDate] aralıkları `dayTol` gün toleransla örtüşüyor mu.
 *  En az birinde hiç tarih yoksa false (zayıf eşleşmeye blok açmayız). */
export function datesOverlap(a, b, dayTol = 5) {
  const as = dateMs(a.startDate ?? a.endDate)
  const ae = dateMs(a.endDate ?? a.startDate)
  const bs = dateMs(b.startDate ?? b.endDate)
  const be = dateMs(b.endDate ?? b.startDate)
  if (Number.isNaN(as) || Number.isNaN(bs)) return false
  const tol = dayTol * MS_DAY
  return as <= be + tol && bs <= ae + tol
}

/** Anlamsal birleşmeye aday olabilir mi: AYNI dedupeKey'li ikili başlık-dedupe
 *  tarafından BİLEREK ayrılmış ayrı baskıdır; ayrı baskı da (sameEdition değil)
 *  aday olamaz — aksi halde LLM'in "aynı" yanıtı Temmuz/Ağustos'u yeniden birleştirirdi. */
const semanticPair = (a, b) => dedupeKey(a) !== dedupeKey(b) && sameEdition(a, b)

// Bir gruptaki bağlı bileşenler (kenar: `linked(a, b)`), ≥2 üyeli olanlar.
function components(g, linked) {
  const seen = new Set()
  const out = []
  for (let i = 0; i < g.length; i++) {
    if (seen.has(i)) continue
    const comp = [i]
    seen.add(i)
    for (let qi = 0; qi < comp.length; qi++) {
      for (let v = 0; v < g.length; v++) {
        if (!seen.has(v) && linked(g[comp[qi]], g[v])) {
          seen.add(v)
          comp.push(v)
        }
      }
    }
    if (comp.length >= 2) out.push(comp.map((idx) => g[idx]))
  }
  return out
}

/** Aday kümeleri: aynı `familyOf(insurerSlug)` + aynı `category` grubunda,
 *  tarih-örtüşen ve aynı baskı olabilen (bağlı bileşen) ≥2 kayıt. LLM yalnız bu
 *  küçük kümeleri tahkim eder (yanlış-pozitif + maliyet sınırlı). Saf. */
export function blockCandidates(list, { dayTol = 5 } = {}) {
  const groups = new Map()
  for (const c of list) {
    const k = `${familyOf(c.insurerSlug)}|${c.category}`
    groups.set(k, [...(groups.get(k) ?? []), c])
  }
  const linked = (a, b) => datesOverlap(a, b, dayTol) && semanticPair(a, b)
  return [...groups.values()].flatMap((g) => (g.length < 2 ? [] : components(g, linked)))
}

// Banka-kanalı host'ları — birleşmede sigortacının KENDİ sayfası (banka değil)
// baz alınır ki resmî ad/başlık kalsın. src/lib/channels.js BANK_CHANNELS ile hizalı.
const BANK_HOSTS = new Set([
  'akbank.com', 'isbank.com.tr', 'vakifbank.com.tr', 'teb.com.tr',
  'turkiyefinans.com.tr', 'yapikredi.com.tr', 'ing.com.tr', 'kuveytturk.com.tr',
  'fibabanka.com.tr', 'ziraatbank.com.tr', 'qnb.com.tr', 'paraf.com.tr',
])
const isBankChannel = (c) => BANK_HOSTS.has((c.sourceName || '').replace(/^www\./, ''))

// Birleşmede baz kayıt sırası: kanonik şirket → sigortacının kendi sayfası → en dolu.
function mergeRankCmp(a, b) {
  const ac = isCanonicalInsurer(a.insurerSlug) ? 1 : 0
  const bc = isCanonicalInsurer(b.insurerSlug) ? 1 : 0
  if (ac !== bc) return bc - ac
  const ao = isBankChannel(a) ? 0 : 1
  const bo = isBankChannel(b) ? 0 : 1
  if (ao !== bo) return bo - ao
  return completenessScore(b) - completenessScore(a)
}

// Çakışan grupları ([A,B] ve [B,C]) bağlı bileşenlere indirger (union-find) —
// aksi halde A→B birleşip sonra B→C'ye atılınca A'dan gelen alanlar kayboluyordu.
function connectedGroups(list, sameGroups) {
  const members = new Set(list)
  const parent = new Map()
  const find = (x) => {
    let r = x
    while (parent.get(r) !== r) r = parent.get(r)
    return r
  }
  for (const group of sameGroups || []) {
    const uniq = [...new Set(group)].filter((c) => c && members.has(c))
    for (const c of uniq) if (!parent.has(c)) parent.set(c, c)
    for (let i = 1; i < uniq.length; i++) parent.set(find(uniq[i]), find(uniq[0]))
  }
  const comps = new Map()
  for (const c of parent.keys()) {
    const root = find(c)
    if (!comps.has(root)) comps.set(root, [])
    comps.get(root).push(c)
  }
  return [...comps.values()].filter((g) => g.length >= 2)
}

// Bileşenin HER çifti anlamsal olarak birleşebilir mi (geçişlilik A~B~C ile ayrı
// baskı A ve C'yi birleştirmesin). Şüphede AYRI kalır: fazla birleşme kampanya gizler.
const allSemanticPairs = (comp) =>
  comp.every((a, i) => comp.slice(i + 1).every((b) => semanticPair(a, b)))

/** LLM'in AYNI olduğunu onayladığı kayıt gruplarını (`sameGroups`: kayıt dizileri)
 *  birleştirir; kimlik kaydını mergeRankCmp seçer, alanları mergeMembers'ın rol
 *  modeli belirler. Ayrı baskı içeren bileşen birleşmez. Saf: girdi listesi/
 *  kayıtları değişmez; birleşik kayıt baz kaydın liste konumunda yer alır. */
export function applySemanticMerge(list, sameGroups) {
  const replace = new Map()
  const drop = new Set()
  for (const comp of connectedGroups(list, sameGroups).filter(allSemanticPairs)) {
    const ranked = [...comp].sort(mergeRankCmp)
    replace.set(ranked[0], mergeMembers(ranked))
    for (const d of ranked.slice(1)) drop.add(d)
  }
  if (!drop.size) return { list, removed: 0 }
  const out = list.filter((c) => !drop.has(c)).map((c) => replace.get(c) ?? c)
  return { list: out, removed: drop.size }
}

// ---- Başlık-anahtarı birleşmesi (baskı farkındalıklı) -----------------------

// Zayıf baskı sinyali: bitişi ve ay/yıl etiketi OLMAYAN kayıt (tarihsiz ya da
// yalnız başlangıçlı). Açık ucu "sonsuz" değil "bilinmiyor"dur: yalnız ona
// bakılırsa sonraki HER baskıyla kesişir (Temmuz'un başlangıç-tarihli koşulları
// Ağustos baskısına girip onun kimliğini/ödülünü alıyordu). Güçlülerden sonra yerleşir.
const isWeak = (c) => !c.endDate && !hasLabel(c)
const contains = (c, day) =>
  (c.startDate || '0000-01-01') <= day && day <= (c.endDate || '9999-12-31')
const editionEnd = (c) => c.endDate || c.startDate || ''
const cmpStr = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0)
// En geç biten önce; eşitlikte kaynak URL → başlık (girdi sırasından bağımsız).
const byEditionEndDesc = (a, b) =>
  cmpStr(editionEnd(b), editionEnd(a)) || cmpStr(a.sourceUrl, b.sourceUrl) || cmpStr(a.title, b.title)
// Zayıflar: önce başlangıç tarihliler (yeni → eski), sonra tarihsizler — tarihsiz
// belge baskı kümesinin TAMAMINI görüp belirsizliği doğru tespit etsin.
const weakOrder = (a, b) =>
  Number(!a.startDate) - Number(!b.startDate) || byEditionEndDesc(a, b)
const clusterEnd = (cl) => cl.members.map(editionEnd).reduce((x, y) => (y > x ? y : x), '')

/**
 * Zayıf kaydı yerleştirir: uyumlu tek baskıya (ya da başlangıcını İÇEREN tek
 * baskıya) tam üye olur; hiçbiriyle uyumsuzsa yeni baskıdır (eylülde başlayan
 * yeni sayfa); birden çok aday arasında belirsizse en güncel adaya yalnız
 * tanımlayıcı alan veren `floater` olur. Saf: yeni küme listesi döndürür.
 */
function placeWeak(clusters, w) {
  const fits = clusters.filter((cl) => cl.members.every((m) => sameEdition(m, w)))
  if (!fits.length) return [...clusters, { members: [w], floaters: [] }]
  const homes = w.startDate ? fits.filter((cl) => cl.members.some((m) => contains(m, w.startDate))) : []
  const home = fits.length === 1 ? fits[0] : homes.length === 1 ? homes[0] : null
  const target = home ?? fits.reduce((a, b) => (clusterEnd(b) > clusterEnd(a) ? b : a))
  return clusters.map((cl) => {
    if (cl !== target) return cl
    return home ? { ...cl, members: [...cl.members, w] } : { ...cl, floaters: [...cl.floaters, w] }
  })
}

/**
 * Bir anahtar grubunu BASKILARA böler. Dönemleri ayrık ya da ay/yıl etiketi
 * ayrışan kayıtlar AYRI kampanyadır (eskiden Temmuz baskısı Ağustos'unkini
 * yutuyor, canlı kart ya kayboluyor ya da başka dönemin ödülünü taşıyordu).
 * Güçlü kayıtlar (bitiş ya da etiket taşıyan) açgözlü kümelenir: en geç biten
 * önce, kayıt TÜM üyeleriyle uyumlu ilk kümeye girer. Zayıflar sonra placeWeak ile.
 * @returns {Array<{members: object[], floaters: object[]}>}
 */
export function splitEditions(group) {
  const strong = group.filter((c) => !isWeak(c)).sort(byEditionEndDesc)
  const weak = group.filter(isWeak).sort(weakOrder)
  let clusters = []
  for (const c of strong) {
    const home = clusters.find((cl) => cl.members.every((m) => sameEdition(m, c)))
    clusters = home
      ? clusters.map((cl) => (cl === home ? { ...cl, members: [...cl.members, c] } : cl))
      : [...clusters, { members: [c], floaters: [] }]
  }
  return weak.reduce(placeWeak, clusters)
}

// Kimlik sırası: kanonik şirket → (bitişler çakışıyorsa) EN GEÇ biten (uzatılmış
// kampanyanın güncel belgesi kartın bağlantısı olsun) → en dolu.
function editionRankCmp(endConflict) {
  return (a, b) => {
    const ac = isCanonicalInsurer(a.insurerSlug) ? 1 : 0
    const bc = isCanonicalInsurer(b.insurerSlug) ? 1 : 0
    if (ac !== bc) return bc - ac
    if (endConflict && a.endDate !== b.endDate) return cmpStr(endOf(b), endOf(a))
    return completenessScore(b) - completenessScore(a)
  }
}

function mergeEdition({ members, floaters }) {
  const ranked = [...members].sort(editionRankCmp(endsConflict(members)))
  return floaters.reduce(mergeDescriptive, mergeMembers(ranked))
}

// Aynı şirket ailesi + normalleştirilmiş başlık anahtarına sahip kayıtları, AYNI
// BASKI içinde birleştirir. Saf: girdi kayıtları değişmez.
export function dedupeCampaigns(list) {
  const groups = new Map()
  for (const c of list) {
    const key = dedupeKey(c)
    groups.set(key, [...(groups.get(key) ?? []), c])
  }
  const out = []
  for (const group of groups.values()) {
    for (const edition of splitEditions(group)) out.push(mergeEdition(edition))
  }
  return { list: out, removed: list.length - out.length }
}
