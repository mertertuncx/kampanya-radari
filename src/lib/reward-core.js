/**
 * ₺ ödül tutarı okuma — TEK KAYNAK. Hem ön yüz (`src/lib/campaigns.js`
 * `rewardAmount`) hem boru hattı (`scripts/reward.mjs` → genel özetin
 * `topReward`'ı) bunu kullanır; böylece Masthead'in "en yüksek ödül" readout'u
 * ile AI özetinin iddiası yapısal olarak aynı sayıya dayanır.
 *
 * Okuma:
 * - Yalnız ₺/TL/lira'ya iliştirilmiş sayılar okunur. mil/puan/% → 0 (₺ ile
 *   kıyaslanamaz: "500.000 mil" 100.000 TL'den cömert DEĞİLDİR).
 * - Türkçe biçim: binlik '.', ondalık ',' ("1.250,50 TL" → 1250.5). Çarpandan
 *   önce 1–2 haneli ondalık noktayla da yazılabilir ("1.5 milyon TL").
 * - Sayı daha uzun bir sayının ortasından BAŞLAMAZ ("₺1.5" → 0).
 * - Metin tr-küçük harfe indirilip ı→i katlanır ("1 MILYON TL", "500 LIRA").
 *
 * ROL MODELİ — her ₺ tutarının tek bir rolü vardır; yalnız `reward` rolündekiler
 * en yüksek ödüle aday olur:
 *   reward    müşteriye verilen fayda ("₺500 hediye", "₺3.500 ek katkı payı",
 *             "₺250 alışveriş çeki", "₺500 prim iadesi")
 *   threshold koşul/eşik ("en az ₺1.000", "₺5.000 birikime", "₺1.000 ve üzeri",
 *             "20.000 TL için", "200.000 TL-499.999 TL için 100.000 ek mil")
 *   cost      müşterinin ödediği ("₺9.900 prim", "9.900 TL fiyat", "3 taksit",
 *             "…Sigortası 9.900 TL'ye")
 *   coverage  sigorta kapsamı ("₺200.000 teminatlı")
 * Rol, tutarın KENDİ cümleciğinden (virgül, ; ( ) [ ] |, satır/cümle sonu ya da
 * komşu ₺ tutarıyla sınırlı) şu sırayla belirlenir (`ownRole`):
 *   1. tutarın ARDINDAKİ ilk rol sözcüğü (LEXICON);
 *   2. önünde "en az / minimum / asgari / min." → threshold;
 *   3. ÖNÜNDEKİ en yakın reward/cost/coverage sözcüğü ("Vefat teminatı 500.000 TL");
 *      öndeki eşik sözcüğü önceki tutarı niteler ("₺1.000 katkıya ₺100") → sayılmaz;
 *   4. cümlecik yönelme ekiyle bitiyorsa ("…9.900 TL'ye") → cost (fiyat);
 *   5. aksi halde reward (alan zaten `reward` alanıdır).
 * Aralık/alternatif ayracıyla ("₺10.000-₺15.000", "2.500 TL ile 25.000 TL",
 * "'den … 'e", "veya") sonraki tutara bağlanan tutar ONUN rolünü alır.
 * Saf ve bağımlılıksız.
 */

const NUM = String.raw`(?<![\d.,])(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d{1,3}[.,]\d{1,2}(?=\s*(?:milyon|bin)(?![\p{L}\d]))|\d+(?:,\d+)?)(?![.,]?\d)`
const MULT = String.raw`(?:\s*(milyon|bin)(?![\p{L}\d]))?`
const AMOUNT_RE = new RegExp(
  String.raw`₺\s*${NUM}${MULT}|${NUM}${MULT}\s*(?:tl|₺|lira)(?![\p{L}\d])`,
  'gu',
)
const MULTIPLIER = { bin: 1_000, milyon: 1_000_000 }

// Cümlecik sınırı: virgül (ondalık virgül değil), ; ( ) [ ] | satır sonu, cümle
// sonu noktası — kısaltma noktası ("min.", "maks.", "vb.") cümle bitirmez.
// ':' sınır DEĞİL ("Vefat teminatı: 500.000 TL").
const CLAUSE_BREAK = /,(?!\d)|[;()[\]|\n]|(?<!(?<!\p{L})(?:min|maks|max|vb|vs|örn|bkz))\.(?=\s|$)/gu

// Rol sözlüğü — KATLANMIŞ metne (ı yok) uygulanır. Aynı konumda listede ÖNCE
// gelen kazanır → bileşik ödül adları ("prim iadesi", "ek katkı", "alışveriş
// çeki") genel eşik/maliyet sözcüklerinden önce durur. İç gruplar yakalamasızdır.
const LEXICON = [
  ['reward', String.raw`prim\p{L}*\s*(?:iade|deste[gğ]|hediye|indirim|bizden|[öo]d[üu]l)`],
  ['reward', String.raw`ek\s+katk|katki\p{L}*\s*(?:pay\p{L}*\s*)?(?:deste[gğ]|hediye|iade|bizden)`],
  [
    'reward',
    String.raw`(?:ali[şs]veri[şs]|harcama|transfer|aktarim|limitli)\s+(?:hediye|iade|[çc]ek|kupon|bonus|[öo]d[üu]l)`,
  ],
  ['reward', String.raw`(?:taksit|fiyat|[üu]cret)\p{L}*\s+(?:tutar\p{L}*\s+)?(?:iade|indirim|hediye|bizden|deste[gğ]|[öo]d[üu]l)`],
  ['coverage', String.raw`teminat(?!siz)`],
  ['cost', String.raw`prim|taksit|fiyat|[üu]cret(?!siz)`],
  [
    'threshold',
    String.raw`(?:[üu]zeri|[üu]st[üu])(?:nde(?:ki)?)?(?!\p{L})|i[çc]in(?!\p{L})|katki|birikim|harcama|ali[şs]veri[şs]|kredi(?!\s*kart)|limit|transfer|[öo]deyen|(?:aktar|yatir)(?!il(?:ir|acak))`,
  ],
  // ₺ dışı ödül miktarı (mil/puan): önündeki ₺ tutarı o ödülün koşuludur.
  ['threshold', String.raw`(?<!(?:(?<!\p{L})ve|\+)\s*[\d.,]*)\d\s*(?:ek\s+)?(?:mil(?!y)|\p{L}*puan)`],
  ['reward', String.raw`hediye|iade|[öo]d[üu]l|[çc]ek(?!im)|ikramiye|bonus|nakit|indirim|kazan|bizden|kupon`],
]
const KEYWORD_SOURCE = LEXICON.map(([, src]) => String.raw`(?<!\p{L})(${src})`).join('|')
const KEYWORD_RE = new RegExp(KEYWORD_SOURCE, 'gu')
// İlk eşleşme için durumsuz (global olmayan) kopya — paylaşılan lastIndex yok.
const KEYWORD_FIRST = new RegExp(KEYWORD_SOURCE, 'u')

const MIN_PREFIX = /(?<!\p{L})(?:en az|minimum|asgari|en d[üu][şs][üu]k|min\.)(?:\s+\p{L}+){0,2}\s*$/u
// Cümlecik tutarın yönelme ekiyle bitiyor: "Sağlık Sigortası 9.900 TL'ye" = fiyat.
const PRICE_TAIL = /^['’]y?[ae]\s*$/u
// Sonraki tutara aralık/alternatif ayracıyla bağlı: "₺10.000-", "2.500 TL ile",
// "1.500 TL'den", "10.000 TL veya".
const RANGE_LINK = /^\s*(?:['’](?:de|da|te|ta)n|[-–—/]|ila|ile|veya|ya da)\s*$/u

/** Metni rol sözlüğünün beklediği biçime indirir (tr-küçük harf, ı→i). */
function foldCase(text) {
  return String(text).toLocaleLowerCase('tr').replace(/ı/g, 'i')
}

/** Eşleşen sözlük girdisinin rolü. */
function roleOf(match) {
  const index = match.slice(1).findIndex((g) => g !== undefined)
  return LEXICON[index][0]
}

/** Tutarın ardındaki İLK rol sözcüğünün rolü (yoksa null). */
function firstRole(after) {
  const m = KEYWORD_FIRST.exec(after)
  return m ? roleOf(m) : null
}

/** Tutarın önündeki EN YAKIN reward/cost/coverage sözcüğünün rolü (yoksa null). */
function lastRole(before) {
  return [...before.matchAll(KEYWORD_RE)]
    .map(roleOf)
    .filter((r) => r !== 'threshold')
    .pop() ?? null
}

/** Metindeki ₺ tutarları (konum + ham sayı + çarpan). */
function amountSpans(lower) {
  return [...lower.matchAll(AMOUNT_RE)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    raw: m[1] ?? m[3],
    mult: m[2] ?? m[4] ?? '',
  }))
}

/** Her tutarın cümlecik sınırları: komşu tutar ve CLAUSE_BREAK ile kesilir. */
function clauseBounds(lower, spans) {
  const breaks = [...lower.matchAll(CLAUSE_BREAK)].map((b) => b.index)
  return spans.map((s, i) => {
    const prevEnd = i > 0 ? spans[i - 1].end : 0
    const nextStart = i + 1 < spans.length ? spans[i + 1].start : lower.length
    const before = breaks.filter((b) => b < s.start).pop()
    const after = breaks.find((b) => b >= s.end)
    return {
      start: Math.max(prevEnd, before === undefined ? 0 : before + 1),
      end: Math.min(nextStart, after === undefined ? lower.length : after),
    }
  })
}

/** Tutarın kendi cümleciğinden rolü (bkz. dosya başı, adım 1–5). */
function ownRole(lower, span, clause, inRange = false) {
  const before = lower.slice(clause.start, span.start)
  const after = lower.slice(span.end, clause.end)
  return (
    firstRole(after) ??
    (MIN_PREFIX.test(before) ? 'threshold' : null) ??
    lastRole(before) ??
    (!inRange && PRICE_TAIL.test(after) ? 'cost' : 'reward')
  )
}

/** Tüm tutarların rolleri; aralık ayracıyla bağlı tutar sonrakinin rolünü alır. */
function amountRoles(lower, spans) {
  const clauses = clauseBounds(lower, spans)
  const linked = spans.map((span, i) =>
    spans[i + 1] !== undefined &&
    clauses[i].end === spans[i + 1].start &&
    RANGE_LINK.test(lower.slice(span.end, clauses[i].end)))
  const headOf = (i) => (i > 0 && linked[i - 1] ? headOf(i - 1) : i)
  return spans.reduceRight((roles, span, i) => {
    if (linked[i]) return [roles[0], ...roles]
    const head = headOf(i)
    const clause = { start: clauses[head].start, end: clauses[i].end }
    return [ownRole(lower, span, clause, head < i), ...roles]
  }, [])
}

/** Ham sayı + çarpan → TL (kuruşa yuvarlı). "1.5"/"1,5" + çarpan ondalıktır. */
function toAmount(raw, mult) {
  const factor = MULTIPLIER[mult] ?? 1
  const n = factor > 1 && /^\d{1,3}[.,]\d{1,2}$/.test(raw)
    ? parseFloat(raw.replace(',', '.'))
    : parseFloat(raw.replace(/\./g, '').replace(',', '.'))
  return Math.round(n * factor * 100) / 100
}

/**
 * Metindeki her ₺ tutarı ve rolü (metin sırasıyla). Rol modelinin denetimi ve
 * testi için dışa açıktır.
 * @param {string|undefined|null} text
 * @returns {Array<{amount:number, role:'reward'|'threshold'|'cost'|'coverage'}>}
 */
export function rewardRoles(text) {
  if (!text) return []
  const lower = foldCase(text)
  const spans = amountSpans(lower)
  const roles = amountRoles(lower, spans)
  return spans.map((s, i) => ({ amount: toAmount(s.raw, s.mult), role: roles[i] }))
}

/**
 * Ödül metnindeki en yüksek ₺ ödül tutarını döndürür (yoksa 0).
 * @param {string|undefined|null} text
 * @returns {number}
 */
export function rewardAmountFromText(text) {
  return rewardRoles(text)
    .filter((a) => a.role === 'reward' && Number.isFinite(a.amount))
    .reduce((max, a) => Math.max(max, a.amount), 0)
}

/**
 * Listedeki en yüksek ₺ ödüllü kampanyayı (insurer + tutar + ad + tür + ham
 * ödül metni) döndürür; ₺ tutarlı ödül yoksa null. Eşitlikte `insurer|ad`
 * leksikografik sırasına göre kararlı seçer → girdi sırasından bağımsız,
 * deterministik çıktı.
 * @param {Array<{insurer?:string,name?:string,title?:string,type?:string,reward?:string}>} list
 * @returns {{insurer:string,amount:number,name:string,type:string,reward:string}|null}
 */
export function pickTopReward(list) {
  let top = null
  for (const c of list ?? []) {
    const amount = rewardAmountFromText(c.reward)
    if (amount <= 0) continue
    const name = c.name || c.title || ''
    const key = `${c.insurer || ''}|${name}`
    const better =
      !top ||
      amount > top.amount ||
      (amount === top.amount && key < `${top.insurer}|${top.name}`)
    if (better) {
      top = {
        insurer: c.insurer || '',
        amount,
        name,
        type: c.type || 'diger',
        reward: c.reward || '',
      }
    }
  }
  return top
}
