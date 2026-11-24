/**
 * TEFAS fon satırı birleştirme + yayın paketleri — saf, birim-test edilebilir.
 * fetch-funds.mjs'ten ayrıldı.
 *
 * Neden: TEFAS bazı günler bir şirketin TÜM fonları için getiri/yatırımcıyı 0
 * döndürüyor (kaynak boşluğu — 2026-07-07'de Anadolu Hayat/MetLife/AgeSA/Allianz/
 * BNP'nin 81 fonu). Bu sıfırlar GERÇEK değil; ekranda "%0 getiri" olarak sahte
 * sayı gösteriyordu. Kural: tümü-sıfır getiri, 0 büyüklük ve 0 yatırımcı EKSİK
 * VERİDİR → önceki yayından (yaşı sınırlı, işaretli) taşınır; taşınamazsa null
 * (bilinmiyor) — asla 0. İki alan aynı kuralla işler: biri null'a çekilip
 * diğerinin 0'ı yayınlanmaz.
 *
 * Taşıma işaretleri: `carried` (taşınan alan grupları), `carriedFrom` (grup →
 * değerin GERÇEK kaynak günü; zincirleme taşımada ilk taşındığı gün) ve geriye
 * dönük `carriedAsOf` (= en eski kaynak günü). Yaş her grup için kendi kaynak
 * gününden ölçülür. Yayın seviyesinde `carriedCount` + `oldestCarriedAsOf`.
 */
import { groupFundsByInsurer, sortFundsByReturn, matchCompanyToSlug } from '../src/lib/official.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import { trDayIndex } from '../src/lib/tr-date.js'

export const RETURN_KEYS = ['r1a', 'r3a', 'r6a', 'ytd', 'r1y', 'r3y', 'r5y']
export const MAX_CARRY_DAYS = 30
/** Fonların bundan fazlası taşınmış alanla yayınlanacaksa koşu şüphelidir (kaynak kesintisi). */
export const MAX_CARRIED_RATIO = 0.3
const SHIP_TOP = 18
const COUNT_FIELDS = ['fundSize', 'investors']
const CARRY_KEYS = new Set(['carried', 'carriedFrom', 'carriedAsOf'])

/** Getiri alanlarının hepsi 0/null mı? (kaynak boşluğu imzası) */
export const hasNoReturns = (f) => RETURN_KEYS.every((k) => !f?.[k])

const positive = (v) => typeof v === 'number' && v > 0

/** prev satırındaki bir alan grubunun değerinin GERÇEK kaynak günü. */
function originOf(prev, field, prevAsOf) {
  if (!prev?.carried?.includes(field)) return prevAsOf ?? null
  // Eski (tek carriedAsOf'lu) satırlar: grup başına gün yok → satırın günü.
  return prev.carriedFrom?.[field] ?? prev.carriedAsOf ?? prevAsOf ?? null
}

/** Grup taşınabilir mi? Evet ise kaynak günü, değilse null. */
function carryOrigin(prev, field, { today, prevAsOf, maxCarryDays }) {
  if (!prev) return null
  const origin = originOf(prev, field, prevAsOf)
  if (!origin) return null
  const age = trDayIndex(today) - trDayIndex(origin)
  return age >= 0 && age <= maxCarryDays ? origin : null
}

/** Taşıma işaretlerini satıra yazar (yoksa temizler). Saf. */
function withCarryMarks(row, carriedFrom) {
  const clean = Object.fromEntries(Object.entries(row).filter(([k]) => !CARRY_KEYS.has(k)))
  const carried = Object.keys(carriedFrom)
  if (!carried.length) return clean
  const carriedAsOf = Object.values(carriedFrom).sort()[0]
  return { ...clean, carried, carriedFrom: { ...carriedFrom }, carriedAsOf }
}

/**
 * Taze TEFAS satırını önceki satırla birleştirir. Saf.
 * @param {object} fresh   bu koşunun satırı (getiriler + büyüklük/yatırımcı)
 * @param {object|undefined} prev  önceki yayındaki aynı kodlu satır
 * @param {{today:string, prevAsOf?:string, maxCarryDays?:number}} opts
 * @returns {{row: object, carried: string[]}}
 */
export function mergeFundRow(fresh, prev, { today, prevAsOf, maxCarryDays = MAX_CARRY_DAYS }) {
  const ctx = { today, prevAsOf, maxCarryDays }
  const row = { ...fresh }
  const carriedFrom = {}
  // 0/eksik büyüklük ve yatırımcı: taşı ya da null — ASLA 0 (gerçek 0 ile
  // kaynak boşluğu ayırt edilemez; ikisi de "bilinmiyor").
  for (const field of COUNT_FIELDS) {
    if (positive(row[field])) continue
    const origin = carryOrigin(prev, field, ctx)
    const carry = Boolean(origin) && positive(prev[field])
    row[field] = carry ? prev[field] : null
    if (carry) carriedFrom[field] = origin
  }
  if (hasNoReturns(row)) {
    const origin = carryOrigin(prev, 'returns', ctx)
    const source = origin && !hasNoReturns(prev) ? prev : null
    for (const k of RETURN_KEYS) row[k] = source ? (source[k] ?? null) : null
    if (source) carriedFrom.returns = origin
  }
  return { row: withCarryMarks(row, carriedFrom), carried: Object.keys(carriedFrom) }
}

/** EGM meta alınamadıysa kurucu/slug/segment önceki satırdan (unvan eşlemesi yanıltıcı). */
export function fallbackMeta(row, prev) {
  if (!prev) return row
  const out = { ...row }
  for (const k of ['slug', 'founder', 'portfolioManager', 'segment', 'faiz', 'expenseRatio']) {
    if (prev[k] !== undefined && prev[k] !== null) out[k] = prev[k]
  }
  return out
}

/**
 * EGM fon meta + gider oranı uygular. Saf.
 * Kurucu (founder) otoriterdir: fon UNVANINDAKİ ürün sözcükleri (KATILIM/ALTIN…)
 * yanlış eşlemeye yol açıyordu. Meta raporu yoksa/fonu içermiyorsa önceki satırın
 * eşlemesi; gider oranı (FIGK) raporu boşsa/fonu içermiyorsa/değer okunamadıysa
 * önceki satırın gider oranı korunur (eskiden meta varken sessizce düşüyordu).
 * @param {object} row
 * @param {{meta: Map|null, figk: Map|null}|null} egm
 * @param {object|undefined} prev
 */
export function applyMeta(row, egm, prev) {
  const m = egm?.meta?.get(row.code)
  const base = m
    ? {
        ...row,
        segment: m.segment,
        faiz: m.faiz,
        founder: m.founder,
        portfolioManager: m.portfolioManager,
        ...(m.founder ? { slug: matchCompanyToSlug(m.founder, TRACKED_INSURERS) } : {}),
      }
    : fallbackMeta(row, prev)
  const fg = egm?.figk?.get(row.code)
  if (typeof fg === 'number') return { ...base, expenseRatio: fg }
  return typeof prev?.expenseRatio === 'number' ? { ...base, expenseRatio: prev.expenseRatio } : base
}

/**
 * Taşıma oranı sağlık kapısı: fonların çoğu önceki yayından taşınmış alanla
 * yayınlanacaksa TEFAS büyük olasılıkla kesintidedir (sıfırlar "başarılı"
 * yanıt olarak geldiği için detay-hata kapısı bunu görmez) — 30 güne kadar
 * eski değerler bugünün tarihiyle yayınlanmasın. Saf.
 * @returns {string|null} red nedeni; sağlıklıysa null
 */
export function carriedGate({ count, carriedCount }, maxRatio = MAX_CARRIED_RATIO) {
  if (!count || carriedCount / count <= maxRatio) return null
  return (
    `fonların ${carriedCount}/${count}'inde TEFAS alanı önceki yayından taşınırdı ` +
    `(eşik %${Math.round(maxRatio * 100)}) — kaynak kesintisi şüphesi (--allow-partial ile zorla)`
  )
}

/**
 * Yayın kapısı (fetch-funds main'indeki bağlama saf ve test edilebilir):
 * `--allow-partial` bilinçli zorlamadır; yoksa taşıma oranı kapısı uygulanır.
 * @param {{count:number, carriedCount:number}} tablePayload  buildFundPayloads çıktısı
 * @returns {string|null} red nedeni; yazılabilirse null
 */
export function fundsPublishBlock(tablePayload, { allowPartial = false } = {}) {
  return allowPartial ? null : carriedGate(tablePayload)
}

/**
 * Bu koşunun TEFAS taban satırlarını + detaylarını önceki yayınla birleştirir ve
 * EGM meta uygular. Saf. `details[i]` = `base[i]`in detayı (hatalıysa `{ error }`).
 * @param {Array<object>} base  toBase satırları (getiriler + kimlik)
 * @param {Array<object>} details  fonBilgiGetir sonuçları
 * @param {{meta: Map|null, figk: Map|null}|null} egm
 * @param {{asOf?:string, funds?:Array}|null} prevTable  önceki tablo yayını
 * @param {string} today  TR takvim günü (YYYY-MM-DD)
 */
export function buildRows(base, details, egm, prevTable, today) {
  const prevByCode = new Map((prevTable?.funds ?? []).map((r) => [r.code, r]))
  return base.map((f, i) => {
    const d = details[i]?.error ? {} : (details[i] ?? {})
    const fresh = { ...f, category: d.category || f.category, fundSize: d.fundSize ?? null, investors: d.investors ?? null }
    const prev = prevByCode.get(f.code)
    const merged = mergeFundRow(fresh, prev, { today, prevAsOf: prevTable?.asOf })
    return applyMeta(merged.row, egm, prev)
  })
}

/** Taşınan satırların en eski kaynak günü (yoksa null). */
const oldestCarried = (funds) =>
  funds.map((f) => f.carriedAsOf).filter(Boolean).sort()[0] ?? null

/**
 * Tüm satırlardan iki yayın paketini üretir (deterministik sıra). Saf.
 * @returns {{payload: object, tablePayload: object}}
 */
export function buildFundPayloads(rows, { generatedAt, asOf, source }) {
  const funds = [...rows].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
  const byInsurer = groupFundsByInsurer(funds)
  const totalFundSize = funds.reduce((s, f) => s + (f.fundSize || 0), 0)
  const totalInvestors = funds.reduce((s, f) => s + (f.investors || 0), 0)
  // İstemciye yalnız gösterilebilir üst dilim: her dönem için top-N (FundPerformance).
  const keep = new Set()
  for (const p of ['r1y', 'r3y', 'r5y']) {
    for (const f of sortFundsByReturn(funds, p).slice(0, SHIP_TOP)) keep.add(f.code)
  }
  const shipped = funds.filter((f) => keep.has(f.code))
  const carriedCount = funds.filter((f) => f.carried?.length).length
  const oldestCarriedAsOf = oldestCarried(funds)
  return {
    payload: {
      generatedAt,
      asOf,
      count: funds.length,
      shippedCount: shipped.length,
      matched: funds.filter((f) => f.slug).length,
      carriedCount,
      oldestCarriedAsOf,
      totals: { fundSize: totalFundSize, investors: totalInvestors },
      funds: shipped,
      byInsurer,
      source,
    },
    tablePayload: { generatedAt, asOf, count: funds.length, carriedCount, oldestCarriedAsOf, funds, source },
  }
}
