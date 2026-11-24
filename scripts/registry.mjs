/**
 * Yayın kaydı mantığı — kararlı id, firstSeen kaydı, arşiv, önceki veriden
 * taşıma. Saf (I/O yalnız `loadFirstSeen` ve `loadPrevPayload`'da), birim-test
 * edilebilir. fetch-campaigns.mjs'ten ayrıldı.
 */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { readJsonOr } from './core.mjs'
import { dedupeKey, slugify, sameEdition, periodsIntersect } from './dedupe.mjs'
import { shiftTrDate } from '../src/lib/tr-date.js'

// Önceki yayından taşınabilecek alanlar (kimlik/kaynak alanları taşınmaz).
const CARRY_FIELDS = [
  'startDate', 'endDate', 'reward', 'summary', 'metric', 'product', 'action', 'name', 'type',
]

const shortHash = (s) => createHash('sha1').update(String(s)).digest('hex').slice(0, 6)
const cmpStr = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0)
const isExpired = (c, today) => Boolean(c?.endDate && c.endDate < today)

/** Kampanyanın taban id'si (çakışma çözülmeden önce). */
export const baseId = (insurerSlug, title) => `${insurerSlug}-${slugify(title)}`

/**
 * Kararlı id ataması — SIRADAN BAĞIMSIZ. Aynı tabanı paylaşan kayıtların
 * HEPSİ kaynak URL'lerinden türeyen kısa hash'i alır (eskiden ilk gelen düz id'yi
 * kapıyordu; site listeyi yeniden sıralayınca iki kaydın id'si yer değiştiriyordu).
 * Saf: yeni kayıtlar döndürür.
 * @param {Array<{id:string, sourceUrl:string}>} list
 */
export function assignIds(list) {
  const byBase = new Map()
  for (const c of list) byBase.set(c.id, (byBase.get(c.id) ?? 0) + 1)
  const used = new Set()
  const sorted = [...list].sort((a, b) => cmpStr(a.sourceUrl, b.sourceUrl))
  const idOf = new Map()
  for (const c of sorted) {
    let id = byBase.get(c.id) > 1 ? `${c.id}-${shortHash(c.sourceUrl)}` : c.id
    for (let n = 2; used.has(id); n++) id = `${c.id}-${shortHash(c.sourceUrl)}-${n}`
    used.add(id)
    idOf.set(c, id)
  }
  return list.map((c) => ({ ...c, id: idOf.get(c) }))
}

/**
 * firstSeen kaydını okur. Dosya YOKSA soğuk başlangıç; VARSA ama bozuksa hata
 * fırlatır — bozuk kayıt "yok" sayılıp geçmiş sessizce ezilmesin.
 * @returns {Promise<{registry: object, isCold: boolean}>}
 */
export async function loadFirstSeen(path) {
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err?.code === 'ENOENT') return { registry: {}, isCold: true }
    throw err
  }
  const parsed = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`firstSeen kaydı geçersiz biçimde: ${path}`)
  }
  return { registry: parsed, isCold: false }
}

const MISSING = Symbol('missing')
const optionalList = (v) => v === undefined || Array.isArray(v)

/**
 * Önceki yayını okur — loadFirstSeen ile AYNI politika: dosya YOKSA null (soğuk
 * başlangıç); VARSA ama bozuk (merge-conflict işareti, yarım yazım) ya da yayın
 * biçiminde değilse FIRLATIR. Eskiden bozuk dosya "önceki veri yok" sayılıyor,
 * sayı/nitelik kapıları kapanıyor, taşıma devre dışı kalıyor ve 180 günlük arşiv
 * sessizce siliniyordu.
 * @returns {Promise<object|null>}
 */
export async function loadPrevPayload(path) {
  const parsed = await readJsonOr(path, MISSING)
  if (parsed === MISSING) return null
  const valid =
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    Array.isArray(parsed.campaigns) &&
    optionalList(parsed.archived) &&
    optionalList(parsed.pendingArchive)
  if (!valid) {
    throw new Error(
      `önceki yayın geçersiz biçimde: ${path} — dosyayı düzeltin (git) ya da silin (soğuk başlangıç)`,
    )
  }
  return parsed
}

/**
 * firstSeen kaydını günceller ve kayıtları damgalar. Saf.
 * - Soğuk başlangıçta tarihliler startDate ile tohumlanır; tarihsizler null.
 * - Sıcak kayıtta yeni görülen ya da `first` değeri null kalmış kayıt
 *   first=bugün alır (tarihsiz kampanyalar sonsuza dek firstSeen'siz kalmasın).
 * - `seen`'i `pruneDays` gündür güncellenmeyen girdi budanır.
 * @returns {{registry: object, list: Array}}
 */
export function stampFirstSeen(registry, list, today, { isCold = false, pruneDays = 90 } = {}) {
  const next = { ...registry }
  const stamped = list.map((c) => {
    const key = dedupeKey(c)
    const prev = next[key]
    const first = prev?.first ?? (isCold && !prev ? (c.startDate ?? null) : today)
    next[key] = { first, seen: today }
    return first ? { ...c, firstSeen: first } : c
  })
  const cutoff = shiftTrDate(today, -pruneDays)
  for (const [key, entry] of Object.entries(next)) {
    if (!entry?.seen || entry.seen < cutoff) delete next[key]
  }
  return { registry: next, list: stamped }
}

const stripInternal = (c) => {
  // eslint-disable-next-line no-unused-vars
  const { detailText, __perk, __enrichFailed, __enrichSkipped, ...rest } = c
  return rest
}

// Arşiv kimliği BASKI düzeyindedir: aynı dedupeKey'li iki kayıt ancak aynı
// baskıysa (sameEdition) tek girdidir — yeni gelen eskisini tazeler ama mevcut
// girdinin id'sini KORUR (arşiv id'si yapışkandır). Eskiden anahtar tek kimlikti;
// Ocak "Karne Hediyesi" Haziran baskısınca eziliyordu.
const sameArchiveEdition = (a, b) => dedupeKey(a) === dedupeKey(b) && sameEdition(a, b)
function upsertEdition(list, rec) {
  const i = list.findIndex((a) => sameArchiveEdition(a, rec))
  return i < 0 ? [...list, rec] : list.map((a, j) => (j === i ? { ...rec, id: a.id } : a))
}

// Canlı kayıt bu arşiv/bekleyen girdinin AYNI baskısı mı (uzatılmış kampanya)?
// Olumlu kanıt gerekir: KESİŞEN dönem. Tarihsiz canlı kayıt (aynı URL'de olsa
// bile) kanıt DEĞİLDİR — yinelenen "Karne Hediyesi" URL'sini korur; Haziran
// baskısı tarih vermezse Ocak girdisi arşivden kalıcı olarak siliniyordu.
const isLiveEditionOf = (liveRec, rec) =>
  sameArchiveEdition(liveRec, rec) && periodsIntersect(liveRec, rec) === true

// Zayıf eşleşme: aynı anahtar, etiket/dönem çatışması yok ama kesişme kanıtı da
// yok (canlı kayıt tarihsiz). Bekleyen girdi bu durumda arşivlenmez, BEKLETİLİR:
// kampanya hâlâ canlı görünürken "bitti" diye arşivde çıkmasın; canlı kayıt
// kaybolunca (bitişi geçmişse) arşive girer.
const mayBeLiveEditionOf = (liveRec, rec) =>
  sameArchiveEdition(liveRec, rec) && periodsIntersect(liveRec, rec) === null

const byEndUrlId = (a, b) =>
  cmpStr(a.endDate, b.endDate) || cmpStr(a.sourceUrl, b.sourceUrl) || cmpStr(a.id, b.id)

/**
 * Arşiv id'lerini canlı + arşiv BİRLİKTE tekil kılar (ön uç mergeArchive id'ye
 * göre tekilleştirir → çakışan arşiv kaydı görünmez oluyordu: 60 karakterde
 * kesilen slug, aynı adlı yeni baskı). Sıra: canlı id'ler → önceki arşivde AYNI
 * id + baskıyla bulunan (yapışkan) girdiler → yeni gelenler (en eski bitiş önce).
 * Çakışan ek alır; bir kez verilen arşiv id'si sonraki koşularda DEĞİŞMEZ (eskiden
 * canlı baskı arşive geçince eski baskının eki düşüp yenisine geçiyordu). Saf.
 * @param {object[]} [prevArchived] önceki yayının `archived` listesi
 */
export function uniqueArchiveIds(archived, live, prevArchived = []) {
  const used = new Set((live ?? []).map((c) => c.id))
  const isSticky = (c) => prevArchived.some((p) => p.id === c.id && sameArchiveEdition(p, c))
  const sticky = archived.filter(isSticky)
  const fresh = archived.filter((c) => !sticky.includes(c))
  const order = [...[...sticky].sort(byEndUrlId), ...[...fresh].sort(byEndUrlId)]
  const idOf = new Map()
  for (const c of order) {
    const salt = shortHash(`${c.sourceUrl}|${c.endDate}`)
    let id = used.has(c.id) ? `${c.id}-${salt}` : c.id
    for (let n = 2; used.has(id); n++) id = `${c.id}-${salt}-${n}`
    used.add(id)
    idOf.set(c, id)
  }
  return archived.map((c) => (idOf.get(c) === c.id ? c : { ...c, id: idOf.get(c) }))
}

// Önceki yayında olup bu koşuda canlı karşılığı OLMAYAN (ya da yalnız zayıf
// karşılığı olan) tarihli kayıtları arşive / bekleyene dağıtır. Saf.
function settleVanished(records, { liveList, today, archived, pending }) {
  let acc = { archived, pending }
  for (const c of records) {
    if (!c?.endDate || liveList.some((l) => isLiveEditionOf(l, c))) continue
    const defer = !isExpired(c, today) || liveList.some((l) => mayBeLiveEditionOf(l, c))
    acc = defer
      ? { ...acc, pending: upsertEdition(acc.pending, stripInternal(c)) }
      : { ...acc, archived: upsertEdition(acc.archived, stripInternal(c)) }
  }
  return acc
}

/**
 * Arşiv: önceki arşiv + önceki yayında olup bu koşuda KAYBOLAN ve süresi dolmuş
 * kayıtlar (sigortacılar biten kampanyayı genelde sayfadan siler) + bu koşuda
 * süresi dolanlar. Canlıda AYNI baskısı olan (kesişen dönemli, uzatılan) kayıt
 * arşivden ÇIKAR. Bitişi henüz gelmemişken kaybolanlar (son gününde ya da erken
 * kaldırılan, kaynağı bir koşu düşen) ve tarihsiz bir canlı kayıtla zayıf eşleşenler
 * `pending`de bekler; bitişleri geçip canlı karşılıkları da kalmayınca arşive
 * girer. `keepDays`'ten eski bitişler (arşiv ve bekleyen) budanır. Saf.
 * @returns {{archived: object[], pending: object[]}}
 */
export function buildArchive({ prev, expiredNow, live, today, keepDays = 180 }) {
  const cutoff = shiftTrDate(today, -keepDays)
  const liveList = live ?? []
  let archived = []
  for (const c of prev?.archived ?? []) {
    if (isExpired(c, today)) archived = upsertEdition(archived, stripInternal(c))
  }
  const vanished = [...(prev?.pendingArchive ?? []), ...(prev?.campaigns ?? [])]
  const settled = settleVanished(vanished, { liveList, today, archived, pending: [] })
  archived = (expiredNow ?? []).reduce((acc, c) => upsertEdition(acc, stripInternal(c)), settled.archived)
  const inWindow = (c) => c.endDate >= cutoff
  const kept = archived.filter((c) => inWindow(c) && !liveList.some((l) => isLiveEditionOf(l, c)))
  return {
    archived: uniqueArchiveIds(kept, liveList, prev?.archived ?? []),
    pending: settled.pending.filter(inWindow),
  }
}

// Bu koşuda detay verisi OLMAYAN kayıt: zenginleştirme başarısız (geçici 5xx)
// ya da bilerek atlandı (--no-enrich).
const needsCarry = (c) => Boolean(c.__enrichFailed || c.__enrichSkipped)

// Önceki yayında BUGÜN hâlâ geçerli ve bu kaydın AYNI baskısı olabilecek kaynak.
// Aday önce AYNI dedupeKey + aynı baskı olmalı (URL tek başına yetmez: yeniden
// kullanılan URL'deki "Yeni Hayat Kampanyası", "Eski BES"in ödülünü/bitişini
// alıyordu); adaylar arasında aynı kaynak URL önceliklidir, yoksa TEK aday
// (≥2 → belirsiz, taşıma yok). Süresi dolmuş/arşivlenmiş kayıt kaynak DEĞİLDİR:
// aynı adlı yeni baskıya eski bitiş tarihi + ödül taşınıp canlı kampanya arşive itiliyordu.
function findCarrySource(c, prevLive) {
  const key = dedupeKey(c)
  const candidates = prevLive.filter((o) => dedupeKey(o) === key && sameEdition(c, o))
  const byUrl = candidates.find((o) => o.sourceUrl === c.sourceUrl)
  if (byUrl) return byUrl
  return candidates.length === 1 ? candidates[0] : null
}

// Taşıma: yalnız BOŞ alanlar doldurulur — mergeInto'nun "uzun ödül kazanır"
// kuralı burada YANLIŞ olurdu (dünkü uzun ödül bugünkü taze ödülü ezerdi).
// --no-enrich ile atlanan kayıt kategorisini de alır: başlık-düzeyi kategori
// sezgiseldir; önceki yayınınki detay-otoriterdir ("Arkadaşını Getir" → hayat,
// `product: 'Akıllı Hayat'` taşıyıp 'bes' yazılmasın). Başarısız zenginleştirmede
// bu koşunun (detaydan gelebilen) kategorisi korunur. Saf.
function carryFrom(c, old) {
  const next = { ...c }
  for (const f of CARRY_FIELDS) if (!next[f] && old[f]) next[f] = old[f]
  return c.__enrichSkipped && old.category ? { ...next, category: old.category } : next
}

/**
 * Bu koşuda detay verisi OLMAYAN kayıtların boş alanlarını önceki yayındaki aynı
 * kampanyadan doldurur — geçici bir 5xx, dünkü tarihli/ödüllü kaydı tarihsiz ham
 * başlığa düşürmesin. Dolu alan ezilmez. Saf.
 * @param {string} today 'YYYY-MM-DD' (TR takvim günü) — süresi dolmuş kaynaklar elenir
 */
export function carryForward(list, prev, today) {
  if (typeof today !== 'string' || !today) {
    throw new TypeError('carryForward: today (YYYY-MM-DD) zorunlu')
  }
  const prevLive = (prev?.campaigns ?? []).filter((c) => c && !isExpired(c, today))
  let carried = 0
  const out = list.map((c) => {
    if (!needsCarry(c)) return c
    const old = findCarrySource(c, prevLive)
    if (!old) return c
    carried++
    return carryFrom(c, old)
  })
  return { list: out, carried }
}

/**
 * Aynı kaynağın ≥`minRepeat` kaydında BİREBİR aynı olan özet, kampanyaya özgü
 * değil site-geneli og:description'dır → kaldırılır (kart her kampanyada aynı
 * kurumsal cümleyi göstermesin). Saf.
 */
export function dropRepeatedSummaries(list, minRepeat = 3) {
  const counts = new Map()
  for (const c of list) {
    if (c.summary) {
      const k = `${c.insurerSlug}|${c.summary}`
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
  }
  return list.map((c) => {
    if (!c.summary || counts.get(`${c.insurerSlug}|${c.summary}`) < minRepeat) return c
    // eslint-disable-next-line no-unused-vars
    const { summary, ...rest } = c
    return rest
  })
}

/** Yayın çıktısı için iç alanları ayıklar. */
export const toPublic = (list) => list.map(stripInternal)
