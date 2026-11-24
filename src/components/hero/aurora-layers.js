/* ============================================================
   Hero "Pulse Nebula" — parçacık katmanları.
     1) YILDIZLAR — seyrek, iri, parlak çekirdekli ayrık yıldızlar (sis DEĞİL).
     2) NABIZ     — sosyal pencerenin gerçek Instagram gönderilerini temsil eden,
                    tona göre renklenen, yörüngede süzülen akış parçacıkları.
   Ortak "nabız dalgası" (uPulse) iki katmanı yarıçapa göre dışa titreşimle
   aydınlatır. Sosyal veri yoksa nabız katmanı hiç kurulmaz (uydurma yok).
   ============================================================ */

import { BufferGeometry, BufferAttribute, Points, ShaderMaterial, AdditiveBlending, Color } from 'three'
import { socialAccounts, socialGeneratedAt } from '../../data/social.js'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import { insurerMapFrom, socialAnchorMs, windowPosts } from '../../lib/social.js'
import { STAR_VERT, STAR_FRAG, PULSE_VERT, PULSE_FRAG } from './aurora-shaders.js'

// Obsidyen aurora paleti — yıldız çekirdek renkleri (lila / camgöbeği / magenta).
const STAR_PALETTE = [
  new Color(0.66, 0.46, 0.98), // lila
  new Color(0.42, 0.86, 0.98), // camgöbeği
  new Color(0.92, 0.5, 0.96), // magenta
]
// Ton kovasına göre nabız parçacık rengi: pozitif → teal · nötr → lila · kampanya → gül.
const PULSE_COLORS = {
  positive: new Color(0.4, 0.94, 0.86),
  neutral: new Color(0.72, 0.56, 1.0),
  campaign: new Color(1.0, 0.42, 0.74),
}
// Pozitif sayılan tonlar (anlam taşıyan, parlak sinyal). Diğerleri nötr.
const POSITIVE_TONES = new Set(['kutlama', 'duygusal', 'sponsorluk', 'farkındalık'])

// ---- Yıldız katmanı: SEYREK + İRİ + PARLAK (sis değil, ayrık orblar) ----
const STAR_TOTAL = 460 // seyrek → çekirdekler birbirine karışıp wash olmaz
const STAR_SIZE = 58 // iri taban: yakın yıldızlar belirgin boyutlu
const RADIUS = 60
const FLATTEN_Z = 0.5 // z'yi bas → disk/nebula hissi (yassı küre)
const MIN_ACTIVE = 0.32 // intensity 0 olsa bile taban yoğunluk kalsın

// ---- Nabız katmanı ----
const PULSE_MAX = 360 // üst sınır (toplam ≤ ~820 parçacık → tek-çift draw, 60fps)
const PULSE_MIN = 28 // sosyal veri varsa görünür bir taban akış
const PULSE_SIZE = 46
const PULSE_RING_MIN = 30
const PULSE_RING_MAX = 74

const LAYER_MATERIAL = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: AdditiveBlending,
}

/**
 * Sosyal pencereden dürüst bir özet. Pencere sosyal GÖRÜNTÜNÜN derlenme anına
 * sabitlenir (socialAnchorMs) — görüntü pencereden eskiyse katman boşalmasın.
 * @returns {{ recentCount:number, buckets:{positive:number,neutral:number,campaign:number},
 *   engagementGain:number }}
 */
export function readSocialPulse(nowMs = Date.now()) {
  const anchor = socialAnchorMs(socialGeneratedAt, nowMs)
  const posts = windowPosts(socialAccounts, insurerMapFrom(TRACKED_INSURERS), anchor)
  const buckets = { positive: 0, neutral: 0, campaign: 0 }
  let likeSum = 0
  for (const p of posts) {
    const a = p.analysis || {}
    if (a.isCampaign) buckets.campaign += 1
    else if (a.tone && POSITIVE_TONES.has(a.tone)) buckets.positive += 1
    else buckets.neutral += 1
    likeSum += Math.min(p.likeCount || 0, 2000)
  }
  const recentCount = posts.length
  // Ortalama etkileşim → 0..1 yumuşak kazanç (alan canlılığını hafifçe yükseltir).
  const avgLikes = recentCount ? likeSum / recentCount : 0
  return { recentCount, buckets, engagementGain: Math.min(1, avgLikes / 600) }
}

/** ~3 parçacık/gönderi, taban + tavan ile sınırlı; veri yoksa 0 → katman kurulmaz. */
function pulseCountFor(recentCount) {
  if (recentCount <= 0) return 0
  return Math.max(PULSE_MIN, Math.min(PULSE_MAX, Math.round(recentCount * 3.1)))
}

// Ton kovalarını (oransal) parçacık dizisine paylaştırır — gerçek dağılım = renk dağılımı.
function bucketKeyForIndex(i, count, buckets) {
  const total = buckets.positive + buckets.neutral + buckets.campaign || 1
  const slot = (i / count) * total
  if (slot < buckets.campaign) return 'campaign'
  if (slot < buckets.campaign + buckets.positive) return 'positive'
  return 'neutral'
}

function geometryFrom(attrs) {
  const geo = new BufferGeometry()
  Object.entries(attrs).forEach(([name, [arr, size]]) => {
    geo.setAttribute(name, new BufferAttribute(arr, size))
  })
  return geo
}

/** Yıldız katmanı. intensity 0..1, pixelRatio = renderer DPR. */
export function buildStarLayer({ intensity, engagementGain, pixelRatio }) {
  const ratio = MIN_ACTIVE + (1 - MIN_ACTIVE) * intensity
  const n = Math.max(1, Math.round(STAR_TOTAL * ratio))
  const pos = new Float32Array(n * 3)
  const colors = new Float32Array(n * 3)
  const scales = new Float32Array(n)
  const phases = new Float32Array(n)
  const radii = new Float32Array(n)
  for (let i = 0; i < n; i += 1) {
    // Küre içinde düzgün hacim dağılımı (cbrt → merkeze yığılma yok)
    const rNorm = Math.cbrt(Math.random())
    const r = RADIUS * rNorm
    const theta = Math.acos(2 * Math.random() - 1)
    const phi = 2 * Math.PI * Math.random()
    const sinTheta = Math.sin(theta)
    pos.set([r * sinTheta * Math.cos(phi), r * sinTheta * Math.sin(phi), r * Math.cos(theta) * FLATTEN_Z], i * 3)
    const base = STAR_PALETTE[(Math.random() * STAR_PALETTE.length) | 0]
    const bright = 0.7 + Math.random() * 0.5
    colors.set([base.r * bright, base.g * bright, base.b * bright], i * 3)
    // Boyut: çoğu orta, az sayıda iri çekirdek (cubic → güçlü kontrast)
    scales[i] = 0.6 + Math.pow(Math.random(), 3) * 2.6
    phases[i] = Math.random() * Math.PI * 2
    radii[i] = rNorm
  }
  const geo = geometryFrom({
    position: [pos, 3],
    aColor: [colors, 3],
    aScale: [scales, 1],
    aPhase: [phases, 1],
    aRadius: [radii, 1],
  })
  const mat = new ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uSize: { value: STAR_SIZE },
      uIntensity: { value: 0.6 + intensity * 0.5 + engagementGain * 0.15 },
      uPulse: { value: 0 },
    },
    ...LAYER_MATERIAL,
  })
  return { geo, mat, points: new Points(geo, mat) }
}

/** Bir nabız parçacığının öznitelikleri (i. indeks). */
function pulseParticle(i, count, buckets) {
  const key = bucketKeyForIndex(i, count, buckets)
  const col = PULSE_COLORS[key]
  const bright = 0.85 + Math.random() * 0.35
  const ring = PULSE_RING_MIN + Math.random() * (PULSE_RING_MAX - PULSE_RING_MIN)
  // Yörünge hızı: dış halkalar daha yavaş (gerçekçi); rastgele yön
  const dir = Math.random() < 0.5 ? -1 : 1
  return {
    color: [col.r * bright, col.g * bright, col.b * bright],
    radius: ring,
    norm: (ring - PULSE_RING_MIN) / (PULSE_RING_MAX - PULSE_RING_MIN),
    speed: dir * (0.05 + Math.random() * 0.09) * (PULSE_RING_MIN / ring),
    phase: Math.random() * Math.PI * 2,
    z: (Math.random() - 0.5) * RADIUS * FLATTEN_Z * 1.4,
    // Kampanya sinyalleri biraz daha iri/parlak (önem)
    scale: (key === 'campaign' ? 1.15 : 0.8) + Math.random() * 0.7,
  }
}

/** Nabız katmanı — yalnız gerçek sosyal veri varsa (yoksa null). */
export function buildPulseLayer({ pulse, intensity, pixelRatio }) {
  const n = pulseCountFor(pulse.recentCount)
  if (n <= 0) return null
  const arr = (k) => new Float32Array(n * k)
  const a = { pos: arr(3), col: arr(3), scale: arr(1), radius: arr(1), speed: arr(1), phase: arr(1), z: arr(1), norm: arr(1) }
  for (let i = 0; i < n; i += 1) {
    const p = pulseParticle(i, n, pulse.buckets)
    a.col.set(p.color, i * 3)
    a.scale[i] = p.scale
    a.radius[i] = p.radius
    a.speed[i] = p.speed
    a.phase[i] = p.phase
    a.z[i] = p.z
    a.norm[i] = p.norm
  }
  const geo = geometryFrom({
    position: [a.pos, 3], // sabit (yörünge shaderda)
    aColor: [a.col, 3],
    aScale: [a.scale, 1],
    aRadius: [a.radius, 1],
    aSpeed: [a.speed, 1],
    aPhase: [a.phase, 1],
    aZ: [a.z, 1],
    aNorm: [a.norm, 1],
  })
  const mat = new ShaderMaterial({
    vertexShader: PULSE_VERT,
    fragmentShader: PULSE_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uSize: { value: PULSE_SIZE },
      uIntensity: { value: 0.7 + intensity * 0.4 + pulse.engagementGain * 0.25 },
      uPulse: { value: 0 },
    },
    ...LAYER_MATERIAL,
  })
  return { geo, mat, points: new Points(geo, mat) }
}
