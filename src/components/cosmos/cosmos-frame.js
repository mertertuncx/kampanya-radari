/* ============================================================
   Kampanya Evreni — tek kare çizimi: intro uçuşu + oto-dönüş + paralaks,
   shader zamanları, odak soluklaştırma, ping halkaları, pill projeksiyonu,
   tooltip takibi, bloom render. Görünür alan ölçüsü (`view`) resize'da
   güncellenir → kare başına getBoundingClientRect YOK. Kare kipi (zaman
   ilerler mi, geçiş anında mı oturur, bir kare daha mı) cosmos-motion.js'te.
   ============================================================ */

import { Vector3 } from 'three'
import { clamp } from './cosmos-model.js'
import { LINE_SEG, ATMO_SCALE } from './cosmos-bodies.js'
import { CAM_Z_START, CAM_Z_FINAL } from './cosmos-scene.js'
import { writePill } from './cosmos-overlay.js'
import { nodeScreenDisc, pxPerUnitAt, SAT_SCREEN_RADIUS_PX } from './cosmos-pick.js'
import { frameMode } from './cosmos-motion.js'

const INTRO_S = 2.2 // intro uçuşu süresi (s)
const AUTO_ROTATE_SPEED = 0.05 // rad/s
const PILL_MAX_SCALE = 1.18 * 1.12 // projectPills: en büyük ölçek × hover büyütmesi
const PILL_LIFT = 1.7 // projectPills: etiket merkezi gezegen merkezinin prad·1.7 px üstünde
const DISC_V3 = new Vector3() // hubDiscs projeksiyon tamponu (kare başına tahsis yok)

/**
 * @param {{ parts: object, state: object, view: {width:number,height:number},
 *   pills: Array, tooltip: object, connector: object, reduced: boolean,
 *   still?: boolean }} deps still = sürekli döngü yok (reduced ya da yazılım
 *   GPU); verilmezse `reduced` (eski davranış)
 * @returns {() => boolean} draw — `true`: geçiş sürüyor, bir kare daha (statik yol)
 */
export function createDrawFrame(deps) {
  const { parts, state, reduced } = deps
  const still = deps.still ?? reduced
  const { cam, group, composer } = parts
  const v3 = new Vector3()
  const clock = { lastT: performance.now(), elapsed: 0, drawn: false }
  const motion = { intro: reduced ? 1 : 0, pointerN: { x: 0, y: 0 }, tipF: 0 }

  return function draw() {
    const mode = frameMode({ reduced, still, intro: motion.intro, drawn: clock.drawn })
    const nowT = performance.now()
    const rawDt = Math.min((nowT - clock.lastT) / 1000, mode.maxDt)
    clock.lastT = nowT
    clock.drawn = true
    const dt = mode.live ? rawDt : 0
    clock.elapsed += dt
    const t = clock.elapsed

    if (mode.live) stepCamera(parts, state, motion, dt)
    cam.lookAt(0, 0, 0)
    updateClocks(parts, t, dt, reduced)
    applyDims(parts, state.filterId, mode.snap)
    group.updateMatrixWorld()
    updateRings(parts, { filterId: state.filterId, t, reduced, snap: mode.snap }, v3)
    projectPills(deps, v3)
    updateTooltip(deps, motion, v3, mode.snap)
    composer.render()
    return mode.again
  }
}

/** Intro uçuşu + oto-dönüş (hover/sürüklemede durur) + işaretçi paralaksı. */
function stepCamera({ cam, group }, state, motion, dt) {
  const hovering = !!state.hoverNode
  if (motion.intro < 1) {
    motion.intro = Math.min(1, motion.intro + dt / INTRO_S)
    const e = 1 - Math.pow(1 - motion.intro, 3)
    cam.position.z = CAM_Z_START + (CAM_Z_FINAL - CAM_Z_START) * e
  }
  if (!hovering && !state.dragging) {
    group.rotation.y += dt * AUTO_ROTATE_SPEED + state.vel.x
    group.rotation.x = clamp(group.rotation.x + state.vel.y, -1.0, 1.0)
    state.vel.x *= 0.94
    state.vel.y *= 0.94
  }
  const p = motion.pointerN
  p.x += ((hovering ? 0 : state.pointerT.x) - p.x) * 0.05
  p.y += ((hovering ? 0 : state.pointerT.y) - p.y) * 0.05
  cam.position.x = p.x * 6
  cam.position.y = -p.y * 4
}

/** Shader zamanları + gezegen öz-dönüşü. */
function updateClocks({ hubRefs, bgStars, haze, satMat, lineMat }, t, dt, reduced) {
  hubRefs.forEach((r) => {
    r.mat.uniforms.uTime.value = t
    if (!reduced) r.mesh.rotation.y += dt * r.spin
  })
  bgStars.mat.uniforms.uTime.value = t
  haze.mat.uniforms.uTime.value = t
  satMat.uniforms.uTime.value = t
  lineMat.uniforms.uTime.value = reduced ? 0 : t
}

/** Odak soluklaştırma hedefi: seçili hub vurgulu, diğerleri silik. */
const dimTarget = (filterId, slug) => (filterId ? (slug === filterId ? 1 : 0.18) : 1)

/** Yumuşak (ya da RM'de anında) yaklaş; değiştiyse true. */
function easeArray(arr, i, target, k) {
  const cur = arr[i]
  if (Math.abs(cur - target) <= 0.005) return false
  arr[i] = cur + (target - cur) * k
  return true
}

function applyDims({ hubRefs, sats, satGeo, lineGeo }, filterId, snap) {
  const k = snap ? 1 : 0.12
  hubRefs.forEach((r) => {
    const t = dimTarget(filterId, r.h.slug)
    r.mat.uniforms.uDim.value += (t - r.mat.uniforms.uDim.value) * k
    r.atmoMat.uniforms.uDim.value += (t - r.atmoMat.uniforms.uDim.value) * k
  })
  const da = satGeo.attributes.aDim
  let sChanged = false
  sats.forEach((s, i) => {
    const t = filterId ? (s.slug === filterId ? 1.2 : 0.12) : 1
    if (easeArray(da.array, i, t, k)) sChanged = true
  })
  if (sChanged) da.needsUpdate = true
  const la = lineGeo.attributes.aDim
  let lChanged = false
  let ptr = 0
  sats.forEach((s) => {
    const t = filterId ? (s.slug === filterId ? 1 : 0.06) : 1
    for (let j = 0; j <= LINE_SEG; j++) {
      if (easeArray(la.array, ptr, t, k)) lChanged = true
      ptr++
    }
  })
  if (lChanged) la.needsUpdate = true
}

/** Ping halkaları: billboard + animasyon (reduced'da gizli; statik yolda donuk). */
function updateRings({ rings, group, cam }, { filterId, t, reduced, snap }, v3) {
  rings.forEach((m) => {
    const r = m.userData.ref
    v3.copy(r.pos).applyMatrix4(group.matrixWorld)
    m.position.copy(v3)
    m.quaternion.copy(cam.quaternion)
    m.material.uniforms.uProg.value = reduced
      ? m.userData.off
      : (t * m.userData.speed + m.userData.off) % 1
    const td = reduced ? 0 : dimTarget(filterId, r.h.slug)
    m.material.uniforms.uDim.value += (td - m.material.uniforms.uDim.value) * (snap ? 1 : 0.1)
  })
}

/** Hub pill etiketlerinin 3D→2D projeksiyonu (yalnız değişen stiller yazılır). */
function projectPills({ parts, state, view, pills }, v3) {
  const { cam, group } = parts
  const { hoverNode, filterId } = state
  pills.forEach((pill) => {
    const r = pill.r
    v3.copy(r.pos).applyMatrix4(group.matrixWorld)
    const depth = cam.position.distanceTo(v3)
    v3.project(cam)
    const inFront = v3.z < 1
    const x = (v3.x * 0.5 + 0.5) * view.width
    const y = (-v3.y * 0.5 + 0.5) * view.height
    const sc = clamp(120 / depth, 0.7, 1.18)
    const op = inFront ? clamp((178 - depth) / 78, 0.55, 1) : 0
    const hot = !!(hoverNode && hoverNode.kind === 'hub' && hoverNode.ref === r)
    const dimmed = filterId && r.h.slug !== filterId
    writePill(
      pill,
      `translate(-50%, calc(-50% - ${(r.h.prad * PILL_LIFT).toFixed(0)}px)) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(hot ? sc * 1.12 : sc).toFixed(3)})`,
      (dimmed ? op * 0.25 : op).toFixed(2),
      hot ? '20' : String(Math.round(op * 10)),
      hot,
    )
  })
}

/** Hub etiketinin (pill) yarı ölçüleri — bir kez ölçülür (hover başına tek layout okuması). */
function pillHalfSize(pills, ref) {
  const pill = pills.find((p) => p.r === ref)
  if (!pill) return { w: 0, h: 0 }
  if (pill.half == null) pill.half = { w: pill.el.offsetWidth / 2, h: pill.el.offsetHeight / 2 }
  return { w: pill.half.w * PILL_MAX_SCALE, h: pill.half.h * PILL_MAX_SCALE }
}

/**
 * Düğümün ekrandaki "dokunulmaz" yarıçapı (px). Hub = atmosfer kabuğu ya da
 * üstündeki etiket: YANA yerleşimde (masaüstü) etiketin yarı GENİŞLİĞİ, kenara
 * yaslı kartta (dokunmatik — kart zaten tuval genişliğinde, yalnız dikey erim
 * önemli) etiketin DİKEY erimi (projectPills: merkez prad·1.7 px yukarıda).
 * Uydu = sabit pay.
 */
function nodeScreenRadius({ cam, worldPos, hoverNode, viewH, pills, docked }) {
  if (hoverNode.kind !== 'hub') return SAT_SCREEN_RADIUS_PX
  const depth = cam.position.distanceTo(worldPos)
  const { prad } = hoverNode.ref.h
  const planet = prad * ATMO_SCALE * pxPerUnitAt(cam, depth, viewH)
  const half = pillHalfSize(pills, hoverNode.ref)
  return Math.max(planet, docked ? prad * PILL_LIFT + half.h : half.w)
}

/**
 * Açık kart dışındaki görünür gezegenlerin ekran diskleri (atmosfer kabuğu
 * dahil) — dokunmatik kartın CTA bandı bunların üstüne yaslanmasın diye.
 * @returns {Array<{x:number, y:number, r:number}>}
 */
function hubDiscs(parts, view, exceptRef) {
  return parts.hubRefs.flatMap((ref) => {
    if (ref === exceptRef) return []
    const d = nodeScreenDisc(parts, view, { kind: 'hub', ref }, DISC_V3)
    return d.inFront ? [{ x: d.x, y: d.y, r: d.r }] : [] // kameranın arkası görünmez
  })
}

/** Tooltip takip + bağlayıcı çizgi + görünürlük geçişi (snap: tek karede hedefe). */
function updateTooltip({ parts, state, view, pills, tooltip, connector }, motion, v3, snap) {
  const { hoverNode } = state
  if (hoverNode) {
    const node = hoverNode.kind === 'hub' ? hoverNode.ref.pos : hoverNode.sat.vec
    v3.copy(node).applyMatrix4(parts.group.matrixWorld)
    const r = nodeScreenRadius({
      cam: parts.cam,
      worldPos: v3,
      hoverNode,
      viewH: view.height,
      pills,
      docked: tooltip.docked,
    })
    v3.project(parts.cam)
    const sx = (v3.x * 0.5 + 0.5) * view.width
    const sy = (-v3.y * 0.5 + 0.5) * view.height
    tooltip.setContent(hoverNode)
    const obstacles = tooltip.docked
      ? hubDiscs(parts, view, hoverNode.kind === 'hub' ? hoverNode.ref : null)
      : null
    const { ex, ey } = tooltip.place(sx, sy, r, view.width, view.height, obstacles)
    connector.update(sx, sy, ex, ey, motion.tipF)
  } else {
    tooltip.setContent(null)
  }
  const target = hoverNode ? 1 : 0
  motion.tipF += (target - motion.tipF) * (snap ? 1 : 0.2)
  tooltip.setFade(motion.tipF)
  if (motion.tipF < 0.02 && !hoverNode) connector.clear()
}
