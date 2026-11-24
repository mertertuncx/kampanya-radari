/* ============================================================
   Kampanya Evreni — three.js gövde kurucuları (hub gezegenleri, uydular,
   akan bağlantı çizgileri, sosyal nabız ping halkaları, arka plan yıldızları,
   hacimsel sis). Her kurucu yarattığı geometri/materyali döndürür; atma işi
   cosmos-scene.js disposeCosmosScene'de tek yerde yapılır.
   ============================================================ */

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  LineSegments,
  Mesh,
  PlaneGeometry,
  Points,
  SphereGeometry,
  Vector3,
} from 'three'
import { COLORS, mulberry } from './cosmos-model.js'
import {
  makePlanetMaterial,
  makeAtmosphereMaterial,
  makeSatelliteMaterial,
  makeLineMaterial,
  makeRingMaterial,
  makeBgStarMaterial,
  makeHazeMaterial,
} from './cosmos-shaders.js'

/** Bağlantı çizgisi alt-bölüm sayısı (akış için). */
export const LINE_SEG = 18
/** Atmosfer kabuğu yarıçapı / gezegen yarıçapı (görünür gezegen diski bu kadar). */
export const ATMO_SCALE = 1.2
const BG_STAR_PALETTE = ['#c5a9ff', '#9ab8ff', '#6ce6f3', '#d996ee']

/** sRGB hex → doğrusal Color (shader'lar doğrusal uzayda çalışır). */
export const toLinear = (hex) => new Color(hex).convertSRGBToLinear()

/**
 * Hub gezegenleri (prosedürel shader + atmosfer) → group'a eklenir.
 * @returns {Array<{h:object,pos:Vector3,mesh:Mesh,mat:ShaderMaterial,
 *   atmo:Mesh,atmoMat:ShaderMaterial,spin:number}>}
 */
export function buildHubs(group, hubs, { light, coarse }) {
  const seg = coarse ? 32 : 48
  const atmoSeg = coarse ? 16 : 32
  return hubs.map((h) => {
    const pos = new Vector3(h.pos.x, h.pos.y, h.pos.z)
    const mat = makePlanetMaterial({
      colA: toLinear(h.colA),
      colB: toLinear(h.colB),
      light,
      seed: h.idx * 3.13 + 1.7,
    })
    const mesh = new Mesh(new SphereGeometry(h.prad, seg, seg), mat)
    mesh.position.copy(pos)
    mesh.rotation.y = h.idx * 1.3
    mesh.renderOrder = 1
    mesh.userData = { hubIdx: h.idx }
    group.add(mesh)
    const atmoMat = makeAtmosphereMaterial({
      col: toLinear(h.colB).lerp(toLinear(COLORS.accent), 0.25),
      light,
    })
    const atmo = new Mesh(
      new SphereGeometry(h.prad * ATMO_SCALE, atmoSeg, atmoSeg),
      atmoMat,
    )
    atmo.position.copy(pos)
    atmo.renderOrder = 2
    group.add(atmo)
    return { h, pos, mesh, mat, atmo, atmoMat, spin: 0.03 + (h.idx % 5) * 0.012 }
  })
}

/** Kampanya uyduları — tek Points (renk = kategori, boyut = ödül). */
export function buildSatellites(group, modelSats, pixelRatio) {
  const sats = modelSats.map((s) => ({
    ...s,
    vec: new Vector3(s.pos.x, s.pos.y, s.pos.z),
  }))
  const pos = new Float32Array(sats.length * 3)
  const colArr = new Float32Array(sats.length * 3)
  const size = new Float32Array(sats.length)
  const dim = new Float32Array(sats.length).fill(1)
  const tmp = new Color()
  sats.forEach((s, i) => {
    pos.set([s.vec.x, s.vec.y, s.vec.z], i * 3)
    tmp.copy(toLinear(s.color))
    colArr.set([tmp.r, tmp.g, tmp.b], i * 3)
    size[i] = s.size
  })
  const satGeo = new BufferGeometry()
  satGeo.setAttribute('position', new BufferAttribute(pos, 3))
  satGeo.setAttribute('aColor', new BufferAttribute(colArr, 3))
  satGeo.setAttribute('aSize', new BufferAttribute(size, 1))
  satGeo.setAttribute('aDim', new BufferAttribute(dim, 1))
  const satMat = makeSatelliteMaterial(pixelRatio)
  const satPoints = new Points(satGeo, satMat)
  satPoints.renderOrder = 5
  group.add(satPoints)
  return { sats, satGeo, satMat, satPoints }
}

/** Hub→uydu bağlantı çizgileri (alt-bölünmüş; shader boyunca ışık akar). */
export function buildLinks(group, sats, hubRefs) {
  const n = sats.length * (LINE_SEG + 1)
  const pos = new Float32Array(n * 3)
  const colArr = new Float32Array(n * 3)
  const param = new Float32Array(n)
  const seedArr = new Float32Array(n)
  const dim = new Float32Array(n).fill(1)
  const index = []
  const hubCol = toLinear(COLORS.hubLine)
  const tmp = new Color()
  let vp = 0
  sats.forEach((s, si) => {
    const a = hubRefs[s.hubIdx].pos
    const b = s.vec
    const sc = toLinear(s.color)
    const start = vp
    for (let j = 0; j <= LINE_SEG; j++) {
      const tt = j / LINE_SEG
      pos.set([a.x + (b.x - a.x) * tt, a.y + (b.y - a.y) * tt, a.z + (b.z - a.z) * tt], vp * 3)
      tmp.copy(hubCol).lerp(sc, tt)
      colArr.set([tmp.r, tmp.g, tmp.b], vp * 3)
      param[vp] = tt
      seedArr[vp] = si * 0.137
      vp++
    }
    for (let j = 0; j < LINE_SEG; j++) index.push(start + j, start + j + 1)
  })
  const lineGeo = new BufferGeometry()
  lineGeo.setAttribute('position', new BufferAttribute(pos, 3))
  lineGeo.setAttribute('aColor', new BufferAttribute(colArr, 3))
  lineGeo.setAttribute('aParam', new BufferAttribute(param, 1))
  lineGeo.setAttribute('aSeed', new BufferAttribute(seedArr, 1))
  lineGeo.setAttribute('aDim', new BufferAttribute(dim, 1))
  lineGeo.setIndex(index)
  const lineMat = makeLineMaterial()
  const lines = new LineSegments(lineGeo, lineMat)
  lines.renderOrder = 0
  group.add(lines)
  return { lineGeo, lineMat }
}

/** Ping halkaları — yalnız pencere-içi gönderisi olan firma (sahneye, billboard).
 *  Sosyal görüntünün penceresi tümüyle geçmişteyse (pulseLive=false) HİÇ çizilmez:
 *  atan halka "şu an etkin" der, aylar önceki görüntü için bu yanıltıcı olur. */
export function buildRings(scene, hubRefs) {
  const ringGeo = new PlaneGeometry(2, 2)
  const ringCol = toLinear(COLORS.accent2)
  const rings = []
  hubRefs.forEach((r) => {
    if (r.h.recent <= 0 || !r.h.pulseLive) return
    const nr = Math.max(1, Math.min(2, Math.round(r.h.pulse * 2.4)))
    for (let k = 0; k < nr; k++) {
      const m = new Mesh(ringGeo, makeRingMaterial(ringCol))
      const span = r.h.prad * 2.95
      m.scale.set(span, span, 1)
      m.renderOrder = 4
      m.userData = { ref: r, off: k / nr, speed: 0.24 + r.h.pulse * 0.18 }
      scene.add(m)
      rings.push(m)
    }
  })
  return { ringGeo, rings }
}

/** Arka plan yıldız alanı (procedural, deterministik) — küre kabuğunda. */
export function buildBgStars(pixelRatio, n = 260) {
  const pos = new Float32Array(n * 3)
  const colArr = new Float32Array(n * 3)
  const size = new Float32Array(n)
  const c = new Color()
  const rnd = mulberry(20451) // deterministik: her kurulumda aynı gökyüzü
  for (let i = 0; i < n; i++) {
    let x, y, z, dd
    do {
      x = rnd() * 2 - 1
      y = rnd() * 2 - 1
      z = rnd() * 2 - 1
      dd = x * x + y * y + z * z
    } while (dd > 1 || dd < 0.04)
    const inv = (130 + rnd() * 150) / Math.sqrt(dd)
    pos.set([x * inv, y * inv, z * inv], i * 3)
    c.copy(toLinear(BG_STAR_PALETTE[Math.floor(rnd() * BG_STAR_PALETTE.length)]))
    const b = 0.2 + rnd() * 0.45
    colArr.set([c.r * b, c.g * b, c.b * b], i * 3)
    size[i] = 0.8 + rnd() * 2.2
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('aColor', new BufferAttribute(colArr, 3))
  geo.setAttribute('aSize', new BufferAttribute(size, 1))
  const mat = makeBgStarMaterial(pixelRatio)
  const points = new Points(geo, mat)
  points.renderOrder = -2
  return { geo, mat, points }
}

/** Hacimsel sis düzlemi (kümenin arkasında). */
export function buildHaze() {
  const mat = makeHazeMaterial()
  const mesh = new Mesh(new PlaneGeometry(680, 560), mat)
  mesh.position.z = -140
  mesh.renderOrder = -3
  return { mesh, mat }
}
