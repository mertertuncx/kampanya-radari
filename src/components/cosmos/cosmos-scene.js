/* ============================================================
   Kampanya Evreni — renderer + sahne montajı + bloom composer + atma.
   Tek giriş: createCosmosRenderer (başarısızsa null → çağıran statik
   geri düşüşe geçer) ve buildCosmosScene (tüm gövdeler + kamera + composer).
   disposeCosmosScene yaratılan HER GPU kaynağını bırakır (StrictMode çift
   mount + yeniden kurulumlarda sızıntı yok — doğrulanmış temizlik korunur).
   ============================================================ */

import {
  ACESFilmicToneMapping,
  Group,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import {
  buildHubs,
  buildSatellites,
  buildLinks,
  buildRings,
  buildBgStars,
  buildHaze,
} from './cosmos-bodies.js'

/* ---- Sahne sabitleri (dünya birimi) ---- */
const CAM_FOV = 42
export const CAM_Z_START = 210 // intro uçuşu başlangıcı
export const CAM_Z_FINAL = 120 // yerleşik kamera mesafesi (bant yüksekliğine göre)
const LIGHT_DIR = [0.66, 0.46, 0.58] // gezegen aydınlatma yönü
/* Bloom (UnrealBloom) — sinematik-dengeli ayar (intensity prop'u yok). */
const BLOOM = { strength: 0.62, radius: 1.0, threshold: 0.82 }
/* DPR tavanı: dokunmatik/mobilde düşük (bloom çok-geçişli → piksel maliyeti ×5). */
const MAX_DPR_FINE = 2
const MAX_DPR_COARSE = 1.25

/** Cihaz DPR'ı, işaretçi tipine göre tavanlı (bloom çok-geçişli → piksel maliyeti). */
export function cosmosPixelRatio(coarse) {
  return Math.min(coarse ? MAX_DPR_COARSE : MAX_DPR_FINE, window.devicePixelRatio || 1)
}

/**
 * WebGL renderer'ı kurar. Bağlam oluşturulamazsa (GPU kara listesi, sürücü
 * hatası, bağlam sınırı) null döner — çağıran statik posteri gösterir.
 * @param {{ coarse: boolean, width: number, height: number }} opts
 * @returns {WebGLRenderer|null}
 */
export function createCosmosRenderer({ coarse, width, height }) {
  let renderer
  try {
    renderer = new WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
  } catch {
    return null // bağlam yok → statik geri düşüş (çağıran onFail)
  }
  // Üretimde shader tanılama sorguları (getProgramInfoLog vb.) kapalı: her
  // programın ilk kullanımında bağlantıyı SENKRON bekletiyordu.
  renderer.debug.checkShaderErrors = import.meta.env.DEV
  renderer.setPixelRatio(cosmosPixelRatio(coarse))
  renderer.setSize(width, height, false)
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.outputColorSpace = SRGBColorSpace
  renderer.domElement.className = 'cosmos__canvas'
  return renderer
}

/**
 * Tüm 3D sahneyi modelden kurar.
 * @param {{ model: object, renderer: WebGLRenderer, reduced: boolean,
 *   coarse: boolean, width: number, height: number }} opts
 */
export function buildCosmosScene({ model, renderer, reduced, coarse, width, height }) {
  const pixelRatio = renderer.getPixelRatio()
  const light = new Vector3(...LIGHT_DIR).normalize()

  const scene = new Scene()
  const cam = new PerspectiveCamera(CAM_FOV, width / height, 0.1, 1000)
  cam.position.set(0, 0, reduced ? CAM_Z_FINAL : CAM_Z_START)
  const group = new Group()
  group.rotation.x = -0.11
  scene.add(group)

  const bgStars = buildBgStars(pixelRatio, coarse ? 130 : 260)
  scene.add(bgStars.points)
  const haze = buildHaze()
  scene.add(haze.mesh)

  const hubRefs = buildHubs(group, model.hubs, { light, coarse })
  const satellites = buildSatellites(group, model.sats, pixelRatio)
  const links = buildLinks(group, satellites.sats, hubRefs)
  const pings = buildRings(scene, hubRefs)
  const composer = buildComposer(renderer, scene, cam)

  return {
    renderer,
    scene,
    cam,
    group,
    bgStars,
    haze,
    hubRefs,
    hubMeshes: hubRefs.map((r) => r.mesh),
    ...satellites,
    ...links,
    ...pings,
    composer,
  }
}

function buildComposer(renderer, scene, cam) {
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, cam))
  composer.addPass(
    new UnrealBloomPass(new Vector2(1, 1), BLOOM.strength, BLOOM.radius, BLOOM.threshold),
  )
  composer.addPass(new OutputPass())
  return composer
}

/** Yeni boyuta uyarla (renderer + composer + kamera + nokta-boyutu DPR'ı). */
export function resizeCosmosScene(parts, width, height) {
  const { renderer, composer, cam, satMat, bgStars } = parts
  renderer.setSize(width, height, false)
  composer.setSize(width, height)
  cam.aspect = width / height
  cam.updateProjectionMatrix()
  satMat.uniforms.uPR.value = renderer.getPixelRatio()
  bgStars.mat.uniforms.uPR.value = renderer.getPixelRatio()
}

/** DPR değişti (HiDPI ekrana taşıma / yakınlaştırma): renderer + composer +
 *  nokta-boyutu uniform'ları yeni oranla yeniden boyutlanır (bulanık 1x kalmaz). */
export function setCosmosPixelRatio(parts, pixelRatio, width, height) {
  parts.renderer.setPixelRatio(pixelRatio)
  parts.composer.setPixelRatio(pixelRatio)
  resizeCosmosScene(parts, width, height)
}

/**
 * Tüm shader programlarını ANA İŞ PARÇACIĞINI KİLİTLEMEDEN derler
 * (renderer.compileAsync → KHR_parallel_shader_compile). Sahne + bloom
 * geçişleri render target'a çizildiği için derleme o hedef bağlıyken yapılır
 * (program anahtarı — ton eşleme/çıkış renk uzayı — gerçek kullanımla aynı
 * olsun, yoksa ilk karede yine senkron derlenir). OutputPass hariç: tanımları
 * ilk render'da kurulur; tek küçük program.
 * @returns {Promise<unknown>} tüm programlar kullanıma hazır olunca çözülür
 */
export function precompileCosmos({ renderer, scene, cam, composer }) {
  if (typeof renderer.compileAsync !== 'function') return Promise.resolve()
  const quad = new PlaneGeometry(2, 2)
  const passScene = new Scene()
  composer.passes
    .filter((pass) => !pass.isOutputPass)
    .flatMap(passMaterials)
    .forEach((material) => passScene.add(new Mesh(quad, material)))
  const previousTarget = renderer.getRenderTarget()
  renderer.setRenderTarget(composer.readBuffer)
  try {
    // compileAsync programları SENKRON kurar, yalnız hazır olmayı bekler →
    // hedef geri alınmadan önce tüm programlar doğru anahtarla oluşmuştur.
    return Promise.all([
      renderer.compileAsync(scene, cam),
      renderer.compileAsync(passScene, cam),
    ]).finally(() => quad.dispose())
  } finally {
    renderer.setRenderTarget(previousTarget)
  }
}

/** Bir post-process geçişinin sahip olduğu materyaller (tekil + dizi alanları). */
function passMaterials(pass) {
  return Object.values(pass)
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .filter((value) => value?.isMaterial)
}

/** Sahnenin yarattığı TÜM GPU kaynaklarını bırakır + tuvali DOM'dan söker. */
export function disposeCosmosScene(parts) {
  parts.hubRefs.forEach((r) => {
    r.mesh.geometry.dispose()
    r.mat.dispose()
    r.atmo.geometry.dispose()
    r.atmoMat.dispose()
  })
  parts.bgStars.geo.dispose()
  parts.bgStars.mat.dispose()
  parts.haze.mesh.geometry.dispose()
  parts.haze.mat.dispose()
  parts.satGeo.dispose()
  parts.satMat.dispose()
  parts.lineGeo.dispose()
  parts.lineMat.dispose()
  parts.ringGeo.dispose()
  parts.rings.forEach((m) => m.material.dispose())
  // EffectComposer.dispose() pass'leri ATMAZ → UnrealBloom/OutputPass'in
  // render target + materyallerini elle at (yoksa her yeniden-kurulumda sızar).
  parts.composer.passes.forEach((p) => p.dispose?.())
  parts.composer.dispose?.()
  disposeRenderer(parts.renderer)
}

/** Renderer + bağlamı bırak, tuvali sök (sahne kurulamadan önce de güvenli). */
export function disposeRenderer(renderer) {
  const canvas = renderer.domElement
  renderer.dispose()
  renderer.forceContextLoss?.()
  if (canvas.parentNode) canvas.parentNode.removeChild(canvas)
}
