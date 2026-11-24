/* ============================================================
   Kampanya Evreni — sahne veri modeli (SAF, three.js'siz).
   Gerçek veriyi (kampanyalar + EGM katılımcı/gönüllü BES fonu + Instagram nabzı)
   konstelasyon yapısına eşler: hub (sigortacı gezegeni) + uydu (kampanya).
   Konumlar düz {x,y,z} olarak üretilir; bileşen bunları THREE.Vector3'e çevirir.
   Uydurma yok: sosyal verisi olmayan firmada sparkline null döner (gizlenir).
   ============================================================ */

import { insurersOf, rewardAmount, isCurrent } from '../../lib/campaigns.js'
import {
  flattenPosts,
  filterByWindow,
  insurerMapFrom,
  socialAnchorMs,
  themeFrequency,
  WINDOW_DAYS,
} from '../../lib/social.js'
import { socialAccounts, socialGeneratedAt } from '../../data/social.js'
import { mergeCompanyRows } from '../../lib/official.js'
import { companyStats } from '../../data/official.js'
import { fundsByInsurer } from '../../data/funds.js'
import { TRACKED_INSURERS } from '../../data/insurers.js'

/* Tasarım tokenlarının (tokens.css OKLCH) sRGB karşılıkları — WebGL sayısal renk
 * ister. Tek doğruluk kaynağı tokens.css; orada değişirse buradaki eşleri
 * güncelleyin. Kategori renkleri = uydu (kampanya) sinyali; gezegen renkleri
 * AURORA_PAIRS'tan (marka kimliği, dekoratif). */
export const COLORS = {
  bes: '#6ce6f3',
  hayat: '#ff8c93',
  marka: '#c5a9ff',
  accent: '#c5a9ff',
  accent2: '#6ce6f3',
  hubLine: '#c5a9ff',
}
/* CATEGORY_LABELS ile aynı kanonik anahtar kümesi (bes/hayat/marka). Beklenmedik
 * bir kategori COLORS.accent'e (= marka moru) düşer → renk/etiket tutarlı kalır. */
const CAT_COLOR = {
  bes: COLORS.bes,
  hayat: COLORS.hayat,
  marka: COLORS.marka,
}

/* On-brand "Obsidian Aurora" gezegen renk çiftleri (koyu→parlak). Hub'lara
 * stabil sırayla (insurersOf ad-sıralı) atanır → her firma hep aynı renk. */
const AURORA_PAIRS = [
  ['#8a5cff', '#c5a9ff'],
  ['#1f9bd8', '#34dde5'],
  ['#d14fb8', '#ff8c93'],
  ['#5a7cff', '#9ab8ff'],
  ['#23c3c9', '#6ce6f3'],
  ['#b06cff', '#d996ee'],
  ['#ff6f9c', '#ffb3c1'],
  ['#3aa0ff', '#7fd8ff'],
  ['#2bd4c0', '#7ef0e0'],
  ['#9a6cff', '#c9b4ff'],
]

/** Sahne ölçeği (dünya birimi). */
const SPHERE_R = 26
const BODY_MIN = 5.0 // en küçük gezegen çapı
const BODY_SPAN = 10.0 // çap aralığı (min..min+span)
const BODY_GAMMA = 0.8 // büyüklük sıkıştırma (firma farkı dairesel olarak belirgin)
const SAT_MIN = 1.4 // en küçük uydu çapı
const SAT_SPAN = 3.2 // uydu çap aralığı (ödüle göre)
const DIST_TOP_N = 4 // tooltip dağılımlarında en çok kalem
const SPARK_BUCKETS = 12 // 45-gün nabız sparkline kova sayısı
const DAY_MS = 86400000

/**
 * Gerçek veriden konstelasyon modeli kurar.
 * Zaman iki saatle okunur: kampanya etkinliği (uydu = isCurrent) ZİYARET anına
 * (`now`) göre; sosyal "son N gün" penceresi ise sosyal GÖRÜNTÜNÜN derlenme anına
 * (socialAnchorMs) göre — görüntü pencereden eskiyse nabız katmanı boşalmasın.
 * @param {Array} campaigns canlı kampanya evreni
 * @param {Date} now
 * @returns {{ hubs:Array, sats:Array }}
 */
export function buildCosmosModel(campaigns, now) {
  const nowMs = now.getTime()
  const social = socialIndex(socialAnchorMs(socialGeneratedAt, nowMs), nowMs)
  const insurers = insurersOf(campaigns)
  const sizes = officialSizesFrom(companyStats, fundsByInsurer)
  const sizeMetricOf = officialSizeMetric(insurers, sizes)
  const hubs = insurers.map((ins, idx) =>
    hubOf(ins, { idx, total: insurers.length, sm: sizeMetricOf(ins.slug, ins.count) }, social, sizes),
  )
  // ---- Uydular: her hub'ın ŞU AN geçerli kampanyaları (ziyaret saati)
  const campaignsBySlug = groupCampaignsBySlug(campaigns)
  const activeAll = campaigns.filter((c) => isCurrent(c, now))
  const maxReward = Math.max(1, ...activeAll.map((c) => rewardAmount(c)))
  const sats = hubs.flatMap((hub) =>
    satellitesOf(
      hub,
      (campaignsBySlug.get(hub.slug) ?? []).filter((c) => isCurrent(c, now)),
      maxReward,
    ),
  )
  return { hubs, sats }
}

/** Sosyal sayımlar (slug → toplam / pencere-içi / gönderiler), görüntü çapasına
 *  göre + görüntünün TAZELİĞİ: çapa ziyaret gününden eskiyse pencere sonu tarihi
 *  (asOfMs) etiketlenir; pencere tümüyle geçmişte kaldıysa (live=false) "canlı
 *  etkinlik" çağrıştıran ping halkaları çizilmez — eski veri güncel görünmez. */
function socialIndex(socialMs, nowMs) {
  const lagMs = nowMs - socialMs
  const allPosts = flattenPosts(socialAccounts, insurerMapFrom(TRACKED_INSURERS))
  const recentPostBySlug = countBySlug(filterByWindow(allPosts, WINDOW_DAYS, socialMs))
  return {
    socialMs,
    totalPostBySlug: countBySlug(allPosts),
    recentPostBySlug,
    postsBySlug: groupBySlug(allPosts),
    maxRecent: Math.max(1, ...recentPostBySlug.values()),
    asOfMs: lagMs > DAY_MS ? socialMs : null,
    live: lagMs <= WINDOW_DAYS * DAY_MS,
  }
}

/**
 * Gezegen büyüklüğü = 0.5·katılımcı + 0.5·gönüllü BES fon büyüklüğü — İKİSİ DE
 * EGM (otoriter; tooltip'teki "Fon büyüklüğü" ve Resmî Veri bölümüyle aynı
 * temel). TEFAS fon toplamı (OKS dâhil, farklı ölçü) büyüklüğe KARIŞTIRILMAZ.
 * EGM verisi hiç yoksa kampanya sayısı.
 * @param {Array<{count:number}>} insurers
 * @param {{bySlug:Map<string,number>, voluntaryBySlug:Map<string,number>}} sizes
 * @returns {(slug:string, count:number) => number} 0..1
 */
export function officialSizeMetric(insurers, sizes) {
  const maxCount = Math.max(1, ...insurers.map((i) => i.count))
  const maxParticipants = Math.max(1, ...sizes.bySlug.values())
  const maxVoluntary = Math.max(1, ...sizes.voluntaryBySlug.values())
  const hasOfficialSize = sizes.bySlug.size > 0 || sizes.voluntaryBySlug.size > 0
  return (slug, count) => {
    if (!hasOfficialSize) return count / maxCount
    const p = (sizes.bySlug.get(slug) ?? 0) / maxParticipants
    const f = (sizes.voluntaryBySlug.get(slug) ?? 0) / maxVoluntary
    return clamp(0.5 * p + 0.5 * f, 0, 1)
  }
}

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v)

/**
 * Resmî büyüklük haritaları (slug → değer). Satırlar Resmî Veri bölümüyle AYNI
 * birleştiriciden (`mergeCompanyRows`) gelir → gönüllü BES fonu + sektör payı
 * ekrandaki "Fon büyüklüğü / Sektör payı" ile birebir aynıdır.
 * - bySlug: EGM gönüllü BES katılımcı
 * - voluntaryBySlug / shareBySlug: EGM gönüllü BES fon büyüklüğü (TL) + sektör payı (%)
 * - tefasBySlug: TEFAS fon toplamı (OKS dâhil; yalnız EGM değeri yoksa, AYRI etiketle)
 * @param {Array<object>} stats EGM companyStats
 * @param {Record<string, object>} byInsurer TEFAS byInsurer agregatı
 */
export function officialSizesFrom(stats, byInsurer) {
  const rows = mergeCompanyRows(stats, byInsurer, TRACKED_INSURERS, null)
  const mapOf = (field) =>
    new Map(rows.filter((r) => isFiniteNum(r[field])).map((r) => [r.slug, r[field]]))
  return {
    bySlug: mapOf('participants'),
    voluntaryBySlug: mapOf('voluntaryFund'),
    shareBySlug: mapOf('voluntaryShare'),
    tefasBySlug: mapOf('fundSize'),
  }
}

/**
 * Hub tooltip'inin fon istatistiği — etiket ve kaynak birlikte taşınır ki TEFAS
 * toplamı asla EGM etiketiyle ("Fon büyüklüğü") görünmesin.
 * @returns {{source:'egm', value:number, share:number|null}
 *   | {source:'tefas', value:number, share:null} | null}
 */
export function hubFundStat(slug, sizes) {
  if (sizes.voluntaryBySlug.has(slug)) {
    return {
      source: 'egm',
      value: sizes.voluntaryBySlug.get(slug),
      share: sizes.shareBySlug.get(slug) ?? null,
    }
  }
  if (sizes.tefasBySlug.has(slug)) {
    return { source: 'tefas', value: sizes.tefasBySlug.get(slug), share: null }
  }
  return null
}

/** Tek hub (sigortacı gezegeni). sm = 0..1 büyüklük metriği. */
function hubOf(ins, { idx, total, sm }, social, sizes) {
  const recent = social.recentPostBySlug.get(ins.slug) ?? 0
  const diam = BODY_MIN + Math.pow(sm, BODY_GAMMA) * BODY_SPAN
  const pair = AURORA_PAIRS[idx % AURORA_PAIRS.length]
  const ownPosts = social.postsBySlug.get(ins.slug) ?? []
  return {
    idx,
    slug: ins.slug,
    name: ins.insurer,
    short: brandLabel(ins.slug, ins.insurer),
    count: ins.count,
    participants: sizes.bySlug.get(ins.slug) ?? null,
    fundStat: hubFundStat(ins.slug, sizes),
    totalPosts: social.totalPostBySlug.get(ins.slug) ?? 0,
    recent,
    pulse: clamp(recent / social.maxRecent, 0, 1),
    pulseLive: social.live,
    pulseAsOfMs: social.asOfMs,
    diam,
    prad: diam / 2,
    colA: pair[0],
    colB: pair[1],
    accent: pair[1],
    pos: fibonacciPoint(idx, total, SPHERE_R),
    themeDist: themeFrequency(ownPosts, DIST_TOP_N),
    series: sparklineSeries(ownPosts, social.socialMs),
  }
}

/** Hub'ın aktif kampanyaları → çevresinde deterministik uydu bulutu. */
function satellitesOf(hub, active, maxReward) {
  const rnd = mulberry(seedFromStr(hub.slug))
  return active.map((c) => {
    const a = rnd() * 6.283
    const b = Math.acos(rnd() * 2 - 1)
    const dir = {
      x: Math.sin(b) * Math.cos(a),
      y: Math.sin(b) * Math.sin(a),
      z: Math.cos(b),
    }
    const dist = hub.prad * 1.55 + 1.2 + rnd() * hub.prad * 0.8
    const reward = rewardAmount(c)
    const rewardScore = clamp(reward / maxReward, 0, 1)
    return {
      hubIdx: hub.idx,
      slug: hub.slug,
      insurer: c.insurer,
      name: c.name || c.title || 'Kampanya',
      category: c.category,
      type: c.type,
      color: CAT_COLOR[c.category] || COLORS.accent,
      reward,
      rewardText: c.reward || '',
      endDate: c.endDate || null,
      size: SAT_MIN + Math.sqrt(rewardScore) * SAT_SPAN,
      pos: {
        x: hub.pos.x + dir.x * dist,
        y: hub.pos.y + dir.y * dist,
        z: hub.pos.z + dir.z * dist,
      },
    }
  })
}

/* ============================================================
   Saf yardımcılar
   ============================================================ */

const BRAND_BY_SLUG = new Map(TRACKED_INSURERS.map((i) => [i.slug, i.short]))

/** Hub etiketi: insurers.js `short`; yoksa tam adın ilk sözcüğü. */
function brandLabel(slug, name) {
  return BRAND_BY_SLUG.get(slug) || String(name).trim().split(/\s+/)[0]
}

/** Bir firmanın pencere-içi gönderilerini SPARK_BUCKETS kovaya böler (eski→yeni,
 * soldan sağa). Pencerede gönderi yoksa null (sparkline gizlenir → uydurma yok). */
function sparklineSeries(posts, nowMs) {
  const span = WINDOW_DAYS * DAY_MS
  const buckets = new Array(SPARK_BUCKETS).fill(0)
  let any = false
  for (const p of posts) {
    if (!p.timestamp) continue
    const ts = Date.parse(p.timestamp)
    if (Number.isNaN(ts)) continue
    const age = nowMs - ts
    if (age < 0 || age > span) continue
    const idx = Math.min(SPARK_BUCKETS - 1, Math.floor((1 - age / span) * SPARK_BUCKETS))
    buckets[idx] += 1
    any = true
  }
  return any ? buckets : null
}

/** Gönderileri slug'a göre sayar → Map(slug → adet). */
function countBySlug(posts) {
  const map = new Map()
  for (const p of posts) {
    if (!p.slug) continue
    map.set(p.slug, (map.get(p.slug) ?? 0) + 1)
  }
  return map
}

/** Gönderileri slug'a göre gruplar → Map(slug → posts[]). */
function groupBySlug(posts) {
  const map = new Map()
  for (const p of posts) {
    if (!p.slug) continue
    const arr = map.get(p.slug)
    if (arr) arr.push(p)
    else map.set(p.slug, [p])
  }
  return map
}

/** Kampanyaları insurerSlug'a göre gruplar → Map(slug → campaigns[]). */
function groupCampaignsBySlug(list) {
  const map = new Map()
  for (const c of list) {
    if (!c.insurerSlug) continue
    const arr = map.get(c.insurerSlug)
    if (arr) arr.push(c)
    else map.set(c.insurerSlug, [c])
  }
  return map
}

/** Fibonacci küre dağılımı — i. noktayı yarıçapı r küre yüzeyine dengeli koyar. */
function fibonacciPoint(i, total, r) {
  const golden = Math.PI * (3 - Math.sqrt(5))
  const y = 1 - (i / Math.max(1, total - 1)) * 2
  const radius = Math.sqrt(Math.max(0, 1 - y * y))
  const theta = golden * i
  return {
    x: Math.cos(theta) * radius * r,
    y: y * r,
    z: Math.sin(theta) * radius * r,
  }
}

/** Stabil string → 32-bit tohum (uydu bulutu deterministik kalsın). */
function seedFromStr(str) {
  let s = 7
  for (let i = 0; i < str.length; i++) s = (s + str.charCodeAt(i)) >>> 0
  return s
}

/** mulberry32 — deterministik PRNG (rastgele değil → her render aynı yerleşim). */
export function mulberry(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}
