/**
 * Rakamdan sonra gelen Türkçe ekler — saf yardımcı.
 *
 * Ek, sayının OKUNUŞUNUN son sözcüğüne göre ünlü uyumu alır: 6 "altı" → 6'sı,
 * 8 "sekiz" → 8'i, 10 "on" → 10'u, 14 "on dört" → 14'ü. Eskiden metinler sabit
 * "'i" yazıyordu ("6'i aktif", "2'i kampanya") — dilbilgisel olarak yanlıştı.
 */

// Son okunan sözcüğün 3. tekil iyelik eki ("-(s)I").
const ONES = ['', "'i", "'si", "'ü", "'ü", "'i", "'sı", "'si", "'i", "'u"]
const TENS = ['', "'u", "'si", "'u", "'ı", "'si", "'ı", "'i", "'i", "'ı"]

/**
 * 3. tekil iyelik eki: "N'i/N'sı/N'u/N'ü …" (ör. "6'sı aktif").
 * @param {number} n  tam sayı (negatif/ondalık → mutlak tam kısmı)
 * @returns {string} sayı + ek (ör. "6'sı")
 */
export function withPossessive(n) {
  const abs = Math.trunc(Math.abs(Number(n) || 0))
  return `${n}${possessiveSuffix(abs)}`
}

function possessiveSuffix(abs) {
  if (abs === 0) return "'ı" // sıfır
  if (abs % 10 !== 0) return ONES[abs % 10]
  if (abs % 100 !== 0) return TENS[(abs % 100) / 10]
  if (abs % 1000 !== 0) return "'ü" // yüz
  if (abs % 1_000_000 !== 0) return "'i" // bin
  return "'u" // milyon / milyar
}

// Son okunan sözcüğün sesbilimi: kalın ünlü mü (a/ı/o/u), ünlüyle mi biter,
// sert (ötümsüz) ünsüzle mi biter (ç/f/h/k/p/s/ş/t → -ten/-tan).
const W = (back, vowelEnd, voiceless) => ({ back, vowelEnd, voiceless })
const ONES_SOUND = [
  W(true, false, false), // sıfır
  W(false, false, false), // bir
  W(false, true, false), // iki
  W(false, false, true), // üç
  W(false, false, true), // dört
  W(false, false, true), // beş
  W(true, true, false), // altı
  W(false, true, false), // yedi
  W(false, false, false), // sekiz
  W(true, false, false), // dokuz
]
const TENS_SOUND = [
  null,
  W(true, false, false), // on
  W(false, true, false), // yirmi
  W(true, false, false), // otuz
  W(true, false, true), // kırk
  W(false, true, false), // elli
  W(true, false, true), // altmış
  W(false, false, true), // yetmiş
  W(false, false, false), // seksen
  W(true, false, false), // doksan
]

function soundOf(abs) {
  if (abs === 0) return ONES_SOUND[0]
  if (abs % 10 !== 0) return ONES_SOUND[abs % 10]
  if (abs % 100 !== 0) return TENS_SOUND[(abs % 100) / 10]
  if (abs % 1000 !== 0) return W(false, false, false) // yüz
  if (abs % 1_000_000 !== 0) return W(false, false, false) // bin
  return W(true, false, false) // milyon / milyar
}

/** Metnin SONUNDAKİ tam sayı (ör. "31 Ara 2026" → 2026); yoksa null. */
function trailingNumber(text) {
  const m = /(\d[\d.]*)\s*$/.exec(String(text))
  return m ? Number(m[1].replace(/\./g, '')) : null
}

/**
 * Yönelme eki ("-(y)A"): "31 Ara 2026'ya", "15 Eki 2025'e". Metnin son
 * sayısına göre çekilir; sayı yoksa metin olduğu gibi döner.
 * @param {string|number} text
 */
export function withDative(text) {
  const n = trailingNumber(text)
  if (n == null) return String(text)
  const s = soundOf(Math.trunc(n))
  const vowel = s.back ? 'a' : 'e'
  return `${text}'${s.vowelEnd ? 'y' : ''}${vowel}`
}

/**
 * Ayrılma eki ("-DAn"): "1 Haz 2026'dan", "3 Mar 2025'ten".
 * @param {string|number} text
 */
export function withAblative(text) {
  const n = trailingNumber(text)
  if (n == null) return String(text)
  const s = soundOf(Math.trunc(n))
  return `${text}'${s.voiceless ? 't' : 'd'}${s.back ? 'an' : 'en'}`
}

/**
 * İyelik + belirtme eki: "N'ini/N'sını/N'unu/N'ünü" (ör. "14'ünü izliyoruz").
 * @param {number} n
 * @returns {string}
 */
export function withPossessiveAccusative(n) {
  const base = withPossessive(n)
  const vowel = base.slice(-1)
  return `${base}n${vowel}`
}
