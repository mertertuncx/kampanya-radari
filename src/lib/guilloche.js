/**
 * Guilloche — güvenlik baskısının (banknot, piyango bileti, çek) iç içe ince
 * çizgi desenleri. SAF ve DETERMİNİST: aynı tohum (kampanya id'si) her derlemede
 * aynı deseni üretir → her kampanyanın kendine özgü "filigranı" olur, rastgele
 * değildir. Çıktı yalnız SVG path `d` dizeleridir (DOM yok, I/O yok).
 */

const TAU = Math.PI * 2

/** FNV-1a 32-bit — kısa dizeden kararlı tohum. */
export function hashSeed(text) {
  let h = 0x811c9dc5
  const s = String(text ?? '')
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** mulberry32 — tohumlu, küçük, yeterince düzgün PRNG. */
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const r1 = (n) => Math.round(n * 10) / 10

function toPath(points, close = false) {
  if (!points.length) return ''
  const [first, ...rest] = points
  const body = rest.map(([x, y]) => `L${r1(x)} ${r1(y)}`).join('')
  return `M${r1(first[0])} ${r1(first[1])}${body}${close ? 'Z' : ''}`
}

/**
 * Yatay guilloche şeridi: faz kaydırılmış, iki frekanslı sinüs demeti.
 * @param {string} seedText
 * @param {{ width?: number, height?: number, lines?: number, step?: number }} [opts]
 * @returns {string[]} path d dizeleri (her biri tek çizgi)
 */
export function guillocheBand(seedText, { width = 320, height = 56, lines = 9, step = 4 } = {}) {
  const rand = rng(hashSeed(seedText))
  const k1 = (TAU / width) * (2 + Math.floor(rand() * 3)) // 2–4 ana dalga
  const k2 = (TAU / width) * (7 + Math.floor(rand() * 6)) // 7–12 ince dalga
  const p1 = rand() * TAU
  const p2 = rand() * TAU
  const drift = 0.35 + rand() * 0.5 // çizgiler arası faz kayması
  const mid = height / 2
  const a1 = height * 0.3
  const a2 = height * 0.11
  const paths = []
  for (let i = 0; i < lines; i++) {
    const phase = i * drift
    const pts = []
    for (let x = 0; x <= width; x += step) {
      const y = mid + a1 * Math.sin(k1 * x + p1 + phase) + a2 * Math.sin(k2 * x + p2 - phase * 2)
      pts.push([x, y])
    }
    paths.push(toPath(pts))
  }
  return paths
}

/**
 * Rozet: hipotrokoid ailesi (spirograf) — banknot köşe rozeti.
 * @param {string} seedText
 * @param {{ size?: number, curves?: number, samples?: number }} [opts]
 * @returns {string[]} kapalı path d dizeleri, (0,0)–(size,size) kutusunda
 */
export function guillocheRosette(seedText, { size = 200, curves = 3, samples = 480 } = {}) {
  const rand = rng(hashSeed(seedText))
  const c = size / 2
  const petals = 18 + Math.floor(rand() * 14) // 18–31 yaprak (ince rozet)
  const paths = []
  for (let k = 0; k < curves; k++) {
    // R/r = petals/(petals-1)… tam sayı oranları kapalı eğri verir (tek tur).
    const R = 1
    const r = R / petals
    const d = r * (5 + rand() * 4 + k * 1.5)
    const scale = (c * 0.94) / (R - r + d)
    const rot = rand() * TAU
    const pts = []
    for (let i = 0; i <= samples; i++) {
      const t = (i / samples) * TAU
      const x = (R - r) * Math.cos(t) + d * Math.cos(((R - r) / r) * t)
      const y = (R - r) * Math.sin(t) - d * Math.sin(((R - r) / r) * t)
      const xr = x * Math.cos(rot) - y * Math.sin(rot)
      const yr = x * Math.sin(rot) + y * Math.cos(rot)
      pts.push([c + xr * scale * (1 - k * 0.16), c + yr * scale * (1 - k * 0.16)])
    }
    paths.push(toPath(pts, true))
  }
  return paths
}

/**
 * Seri numarası — kampanya id'sinden 7 haneli, bilet üstü künye ("No 0482137").
 * Gerçek bir resmî numara DEĞİLDİR; yalnız kimlik özetidir (aynı id → aynı no).
 */
export function serialOf(seedText) {
  return String(hashSeed(seedText) % 10_000_000).padStart(7, '0')
}
