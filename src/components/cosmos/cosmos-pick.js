/* ============================================================
   Kampanya Evreni — işaretçi isabet testi (raycast) + düğüm kimliği.
   ============================================================ */

import { Raycaster, Vector2, Vector3 } from 'three'
import { ATMO_SCALE } from './cosmos-bodies.js'

/** Raycast eşiği — uydu Points'i için sıkı (yanlış-hover yok). */
const SAT_PICK_THRESHOLD = 1.6
/** Uydu nokta sprite'ının ekrandaki yaklaşık yarıçapı (px). */
export const SAT_SCREEN_RADIUS_PX = 8

/** Dünya birimi → ekran px (kameradan `depth` uzaklıkta, görünür alan yüksekliği viewH). */
export const pxPerUnitAt = (cam, depth, viewH) =>
  viewH / (2 * depth * Math.tan((cam.fov * Math.PI) / 360))

/**
 * Düğümün tuval koordinatlarında (px) ekran diski: hub = atmosfer kabuğu dahil
 * gezegen, uydu = sabit sprite payı. Son karenin grup matrisiyle izdüşürülür.
 * @param {{ cam: import('three').PerspectiveCamera, group: import('three').Group }} parts
 * @param {{ width:number, height:number }} view
 * @param {{kind:'hub', ref:{pos:Vector3, h:{prad:number}}}|{kind:'sat', sat:{vec:Vector3}}} node
 * @param {Vector3} [out] projeksiyon tamponu (kare başına tahsis olmasın)
 * @returns {{ x:number, y:number, r:number, inFront:boolean }}
 */
export function nodeScreenDisc({ cam, group }, view, node, out = new Vector3()) {
  out.copy(node.kind === 'hub' ? node.ref.pos : node.sat.vec).applyMatrix4(group.matrixWorld)
  const depth = cam.position.distanceTo(out)
  out.project(cam)
  return {
    x: (out.x * 0.5 + 0.5) * view.width,
    y: (-out.y * 0.5 + 0.5) * view.height,
    r:
      node.kind === 'hub'
        ? node.ref.h.prad * ATMO_SCALE * pxPerUnitAt(cam, depth, view.height)
        : SAT_SCREEN_RADIUS_PX,
    inFront: out.z < 1,
  }
}

/**
 * Hover düğümünün kararlı kimliği (tooltip içeriği yalnız bu değişince yenilenir).
 * @param {{kind:'hub', ref:{h:{slug:string}}}|{kind:'sat', sat:{slug:string,name:string}}|null} hit
 * @returns {string|null}
 */
export function hitKey(hit) {
  if (!hit) return null
  return hit.kind === 'hub' ? `h${hit.ref.h.slug}` : `s${hit.sat.slug}-${hit.sat.name}`
}

/**
 * Ekran noktasının (istemci px) altındaki en yakın hub/uyduyu bulan seçici.
 * Kap dikdörtgeni çağırandan gelir (önbellekli — kare başına layout okuması yok).
 * @param {{ cam: import('three').Camera, hubMeshes: Array, hubRefs: Array,
 *   satPoints: import('three').Points, sats: Array }} parts
 * @returns {(clientX:number, clientY:number, rect:DOMRect) => object|null}
 */
export function createPicker({ cam, hubMeshes, hubRefs, satPoints, sats }) {
  const raycaster = new Raycaster()
  raycaster.params.Points = { threshold: SAT_PICK_THRESHOLD }
  const ndc = new Vector2()
  return (clientX, clientY, rect) => {
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(ndc, cam)
    const ph = raycaster.intersectObjects(hubMeshes, false)
    const planet = ph.length ? hubRefs[ph[0].object.userData.hubIdx] : null
    const si = raycaster.intersectObject(satPoints, false)
    const sat = si.length ? sats[si[0].index] : null
    if (planet && sat) {
      return ph[0].distance < si[0].distance
        ? { kind: 'hub', ref: planet }
        : { kind: 'sat', sat }
    }
    if (planet) return { kind: 'hub', ref: planet }
    if (sat) return { kind: 'sat', sat }
    return null
  }
}
