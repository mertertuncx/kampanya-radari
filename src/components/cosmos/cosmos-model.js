/* ============================================================
   Kampanya Evreni — sahne veri modeli (SAF, three.js'siz).
   Gerçek veriyi (kampanyalar + EGM katılımcı + TEFAS fon + Instagram nabzı)
   konstelasyon yapısına eşler: hub (sigortacı gezegeni) + uydu (kampanya).
   Konumlar düz {x,y,z} olarak üretilir; bileşen bunları THREE.Vector3'e çevirir.
   Uydurma yok: sosyal verisi olmayan firmada sparkline null döner (gizlenir).
   ============================================================ */

import { insurersOf, rewardAmount, isCurrent } from '../../lib/campaigns.js'
import {
  flattenPosts,
  filterByWindow,
  insurerMapFrom,
  themeFrequency,
  WINDOW_DAYS,
} from '../../lib/social.js'
import { socialAccounts } from '../../data/social.js'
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
export const CAT_COLOR = {
  bes: COLORS.bes,
  hayat: COLORS.hayat,
  marka: COLORS.marka,
}

/* On-brand "Obsidian Aurora" gezegen renk çiftleri (koyu→parlak). Hub'lara
 * stabil sırayla (insurersOf ad-sıralı) atanır → her firma hep aynı renk. */
export const AURORA_PAIRS = [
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
export const SPHERE_R = 26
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
 * @param {Array} campaigns tüm kampanya evreni
 * @param {Date} now
 * @returns {{ hubs:Array, sats:Array, maxRecent:number }}
 */
export function buildCosmosModel(campaigns, now) {
  const nowMs = now.getTime()

  // ---- Sosyal sayımlar (slug → toplam / pencere-içi / gönderiler)
  const allPosts = flattenPosts(socialAccounts, insurerMapFrom(TRACKED_INSURERS))
  const recentPosts = filterByWindow(allPosts, WINDOW_DAYS, nowMs)
  const totalPostBySlug = countBySlug(allPosts)
  const recentPostBySlug = countBySlug(recentPosts)
  const postsBySlug = groupBySlug(allPosts)

  // ---- Kampanya sayımları
  const campaignsBySlug = groupCampaignsBySlug(campaigns)
  const insurers = insurersOf(campaigns)
  const maxCount = Math.max(1, ...insurers.map((i) => i.count))
  const activeAll = campaigns.filter((c) => isCurrent(c, now))
  const maxReward = Math.max(1, ...activeAll.map((c) => rewardAmount(c)))

  // ---- Gezegen büyüklüğü = 0.5·katılımcı + 0.5·fon (otoriter EGM/TEFAS verisi)
  const participantsBySlug = new Map(
    companyStats
      .filter((c) => typeof c.participants === 'number')
      .map((c) => [c.slug, c.participants]),
  )
  const fundSizeBySlug = new Map(
    Object.entries(fundsByInsurer)
      .filter(([, v]) => typeof v?.fundSize === 'number')
      .map(([slug, v]) => [slug, v.fundSize]),
  )
  const maxParticipants = Math.max(1, ...participantsBySlug.values())
  const maxFundSize = Math.max(1, ...fundSizeBySlug.values())
  const hasOfficialSize = participantsBySlug.size > 0 || fundSizeBySlug.size > 0
  const sizeMetricOf = (slug, count) => {
    if (!hasOfficialSize) return count / maxCount
    const p = (participantsBySlug.get(slug) ?? 0) / maxParticipants
    const f = (fundSizeBySlug.get(slug) ?? 0) / maxFundSize
    return clamp(0.5 * p + 0.5 * f, 0, 1)
  }

  const maxRecent = Math.max(1, ...recentPostBySlug.values())
  const N = insurers.length

  const hubs = insurers.map((ins, idx) => {
    const sm = sizeMetricOf(ins.slug, ins.count)
    const recent = recentPostBySlug.get(ins.slug) ?? 0
    const diam = BODY_MIN + Math.pow(sm, BODY_GAMMA) * BODY_SPAN
    const pair = AURORA_PAIRS[idx % AURORA_PAIRS.length]
    const ownPosts = postsBySlug.get(ins.slug) ?? []
    return {
      idx,
      slug: ins.slug,
      name: ins.insurer,
      short: brandLabel(ins.slug, ins.insurer),
      count: ins.count,
      participants: participantsBySlug.get(ins.slug) ?? null,
      fund: fundSizeBySlug.get(ins.slug) ?? null,
      totalPosts: totalPostBySlug.get(ins.slug) ?? 0,
      recent,
      pulse: clamp(recent / maxRecent, 0, 1),
      diam,
      prad: diam / 2,
      colA: pair[0],
      colB: pair[1],
      accent: pair[1],
      pos: fibonacciPoint(idx, N, SPHERE_R),
      themeDist: themeFrequency(ownPosts, DIST_TOP_N),
      series: sparklineSeries(ownPosts, nowMs),
    }
  })

  // ---- Uydular: her hub'ın AKTİF kampanyaları, çevresinde deterministik bulut
  const sats = []
  hubs.forEach((hub) => {
    const active = (campaignsBySlug.get(hub.slug) ?? []).filter((c) =>
      isCurrent(c, now),
    )
    const rnd = mulberry(seedFromStr(hub.slug))
    active.forEach((c) => {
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
      sats.push({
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
      })
    })
  })

  return { hubs, sats, maxRecent }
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
function mulberry(seed) {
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
