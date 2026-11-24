/* ============================================================
   Hero "Pulse Nebula" — imperatif montaj. Sahne (yıldız + nabız), renderer,
   işaretçi paralaksı ve render döngüsü. Döngü yalnız sekme görünür + tuval
   GERÇEKTEN ekranda + WebGL bağlamı sağlam + shader'lar derlenmişken kare ister
   (render-loop.js). `animate` false (yazılım rasterleştirici, webgl-support.js):
   sürekli döngü ve işaretçi paralaksı yok — İLK kare (animasyonlu yolun ilk
   karesiyle aynı) çizilir, döngü park eder; yalnız boyut/DPR değişiminde
   yeniden çizer. Renderer kurulamazsa / bağlam kaybolursa / render fırlatırsa
   tuval söner ve altındaki CSS poster (masthead__aurora, LCP) görünür kalır —
   sessiz ama görsel olarak zarif geri düşüş. Temizlik her GPU kaynağını bırakır.
   ============================================================ */

import { Scene, PerspectiveCamera, WebGLRenderer } from 'three'
import {
  createRenderLoop,
  bindVisibilityGates,
  bindContextLoss,
  watchPixelRatio,
} from '../../motion/render-loop.js'
import { readSocialPulse, buildStarLayer, buildPulseLayer } from './aurora-layers.js'

// Nabız dalgası ritmi (saniye). İki-vuruşlu "kalp atışı" hissi shaderda.
const HEARTBEAT_PERIOD = 4.2
const MAX_DT = 0.05
/* DPR tavanı: dokunmatikte düşük (ek yük yalnız süs için). */
const MAX_DPR_FINE = 2
const MAX_DPR_COARSE = 1.5
const noop = () => {}

const pixelRatioFor = (coarse) =>
  Math.min(coarse ? MAX_DPR_COARSE : MAX_DPR_FINE, window.devicePixelRatio || 1)

function createRenderer(pixelRatio) {
  try {
    const renderer = new WebGLRenderer({ alpha: true, antialias: false })
    // Üretimde shader tanılama sorguları kapalı (ilk kullanımda senkron bekletir).
    renderer.debug.checkShaderErrors = import.meta.env.DEV
    renderer.setPixelRatio(pixelRatio)
    renderer.setClearColor(0x000000, 0)
    const canvas = renderer.domElement
    canvas.className = 'aurora-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    return renderer
  } catch {
    return null // bağlam yok → CSS poster kalır
  }
}

/** Kare başına: nabız zarfı, katman dönüşleri, paralaks kamera, render. */
function createDraw({ renderer, scene, camera, stars, pulseLayer, pointer }) {
  const clock = { last: performance.now(), t: 0 }
  const cam = { x: 0, y: 0 }
  return (now) => {
    const dt = Math.min(MAX_DT, Math.max(0, (now - clock.last) * 0.001))
    clock.last = now
    clock.t += dt
    // Nabız zarfı: dönemsel "kalp atışı" (0..1 testere benzeri faz).
    const phase = (clock.t % HEARTBEAT_PERIOD) / HEARTBEAT_PERIOD
    stars.mat.uniforms.uTime.value = clock.t
    stars.mat.uniforms.uPulse.value = phase
    // Gerçek 3D otomatik dönüş — derinliği açığa çıkarır
    stars.points.rotation.y += dt * 0.07
    stars.points.rotation.x += dt * 0.022
    if (pulseLayer) {
      pulseLayer.mat.uniforms.uTime.value = clock.t
      pulseLayer.mat.uniforms.uPulse.value = phase
      // Nabız katmanı hafifçe farklı dönsün → katman ayrımı (paralaks derinlik)
      pulseLayer.points.rotation.y += dt * 0.05
      pulseLayer.points.rotation.x += dt * 0.018
    }
    // Pointer-parallax: kamerayı hedefe yumuşakça yaklaştır + merkeze bak
    cam.x += (pointer.x * 26 - cam.x) * 0.04
    cam.y += (-pointer.y * 18 - cam.y) * 0.04
    camera.position.x = cam.x
    camera.position.y = cam.y
    camera.lookAt(0, 0, 0)
    renderer.render(scene, camera)
  }
}

/** Pointer parallax hedefi (pencere-geneli, -1..1; kamera kare içinde yumuşakça izler). */
function trackPointer(pointer) {
  const onMove = (e) => {
    pointer.x = (e.clientX / window.innerWidth - 0.5) * 2
    pointer.y = (e.clientY / window.innerHeight - 0.5) * 2
  }
  window.addEventListener('pointermove', onMove, { passive: true })
  return () => window.removeEventListener('pointermove', onMove)
}

/**
 * Shader'ları paralel derle (KHR_parallel_shader_compile); bitene dek
 * `compiling` kapısı ilk kareyi tutar. Kurulum fırlatırsa kapı açılır: gerçek
 * hata ilk render'da onError → poster yolundan raporlanır.
 * @returns {Promise<void>} derleme bitince (başarılı ya da değil) çözülür
 */
function warmShaders({ renderer, scene, camera }, loop, isAlive) {
  loop.setGate('compiling', true)
  const open = () => {
    if (isAlive()) loop.setGate('compiling', false)
  }
  let ready
  try {
    ready = renderer.compileAsync ? renderer.compileAsync(scene, camera) : Promise.resolve()
  } catch {
    ready = Promise.resolve()
  }
  return ready.then(open, open)
}

/** Katmanların GPU kaynaklarını + renderer'ı bırakır. */
function disposeAurora(renderer, layers) {
  layers.forEach((layer) => {
    layer.geo.dispose()
    layer.mat.dispose()
  })
  renderer.dispose()
  renderer.forceContextLoss()
}

/** Sahne + kamera + katmanlar (yıldız + varsa nabız). */
function buildStage({ intensity, pixelRatio }) {
  const pulse = readSocialPulse()
  const scene = new Scene()
  const camera = new PerspectiveCamera(58, 1, 1, 600)
  camera.position.set(0, 0, 150)
  const stars = buildStarLayer({ intensity, engagementGain: pulse.engagementGain, pixelRatio })
  scene.add(stars.points)
  const pulseLayer = buildPulseLayer({ pulse, intensity, pixelRatio })
  if (pulseLayer) scene.add(pulseLayer.points)
  const layers = pulseLayer ? [stars, pulseLayer] : [stars]
  return { scene, camera, stars, pulseLayer, layers }
}

/** Kap boyutu (ResizeObserver) + DPR değişimi (RO ateşlenmez) izleme; temizlik döner. */
function bindSizing(mount, { renderer, camera, layers, loop, coarse }) {
  const resize = () => {
    const w = mount.clientWidth || 1
    const h = mount.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(mount)
  resize()
  const unwatchDpr = watchPixelRatio(() => {
    const next = pixelRatioFor(coarse)
    renderer.setPixelRatio(next)
    layers.forEach((layer) => {
      layer.mat.uniforms.uPixelRatio.value = next
    })
    resize()
    loop.requestDraw()
  })
  return () => {
    ro.disconnect()
    unwatchDpr()
  }
}

/** Sürekli (ya da statik: tek kare + park) döngü; ilk GERÇEK karede biniş
 *  (hero.css `.aurora-canvas.is-in`) — derleme sürerken boş tuval belirmez. */
function createAuroraLoop(canvas, drawFrame, continuous) {
  let shown = false
  return createRenderLoop({
    render: (now) => {
      drawFrame(now)
      if (shown) return
      shown = true
      canvas.classList.add('is-in')
    },
    continuous,
    onError: () => canvas.classList.remove('is-in'),
  })
}

/**
 * @param {HTMLElement} mount .aurora-mount
 * @param {{ intensity: number, coarse: boolean, animate?: boolean }} opts
 *   intensity 0..1; animate = sürekli döngü + paralaks (varsayılan true)
 * @returns {() => void} temizlik
 */
export function mountAurora(mount, { intensity, coarse, animate = true }) {
  const pixelRatio = pixelRatioFor(coarse)
  const renderer = createRenderer(pixelRatio)
  if (!renderer) return noop
  const canvas = renderer.domElement
  const stage = buildStage({ intensity, pixelRatio })
  const { scene, camera, layers } = stage
  mount.appendChild(canvas)

  const pointer = { x: 0, y: 0 }
  // Statik yolda paralaks dinleyicisi yok (pointer {0,0} kalır = ilk kare kamerası).
  const unbindPointer = animate ? trackPointer(pointer) : noop
  let alive = true
  const loop = createAuroraLoop(canvas, createDraw({ renderer, ...stage, pointer }), animate)
  const compiled = warmShaders({ renderer, scene, camera }, loop, () => alive)
  const unbindSizing = bindSizing(mount, { renderer, camera, layers, loop, coarse })
  loop.requestDraw()
  const unbindVisibility = bindVisibilityGates(mount, loop)
  const unbindContext = bindContextLoss(canvas, loop, {
    onLost: () => canvas.classList.remove('is-in'),
    onRestored: () => canvas.classList.add('is-in'),
  })

  return () => {
    alive = false
    loop.stop()
    unbindSizing()
    unbindVisibility()
    unbindContext()
    unbindPointer()
    canvas.remove()
    // GPU kaynakları derleme yoklaması bitince bırakılır (atılmış materyali
    // yoklayan compileAsync fırlatmasın).
    compiled.then(() => disposeAurora(renderer, layers))
  }
}
