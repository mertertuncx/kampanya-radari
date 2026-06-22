import { useEffect, useRef } from 'react'
import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  BufferGeometry,
  BufferAttribute,
  Points,
  ShaderMaterial,
  AdditiveBlending,
  Color,
} from 'three'
import { socialAccounts } from '../../data/social.js'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import { flattenPosts, filterByWindow, insurerMapFrom, WINDOW_DAYS } from '../../lib/social.js'
import './hero.css'

// ─────────────────────────────────────────────────────────────────────────────
// PULSE NEBULA — "Sosyal Nabız" ile canlı bir sinyal evreni.
//
// İki katman:
//   1) YILDIZLAR  — seyrek, iri, parlak çekirdekli ayrık yıldızlar (sis DEĞİL).
//   2) NABIZ       — son penceredeki gerçek Instagram gönderilerini temsil eden,
//                    tona göre renklenen, yörüngede süzülen parlak akış parçacıkları.
// Ortak bir "nabız dalgası" (uPulse) her iki katmanı yarıçapa göre dışa doğru
// titreşimle aydınlatır — gerçek "nabız" ritmi.
// ─────────────────────────────────────────────────────────────────────────────

// Obsidyen aurora paleti — yıldız çekirdek renkleri (lila / camgöbeği / magenta).
const STAR_PALETTE = [
  new Color(0.66, 0.46, 0.98), // lila
  new Color(0.42, 0.86, 0.98), // camgöbeği
  new Color(0.92, 0.5, 0.96), // magenta
]

// Ton kovasına göre nabız parçacık rengi (obsidyen aurora ile uyumlu).
// pozitif → teal/cyan · nötr → lila · kampanya → magenta/gül.
const PULSE_COLORS = {
  positive: new Color(0.4, 0.94, 0.86), // teal-camgöbeği
  neutral: new Color(0.72, 0.56, 1.0), // lila
  campaign: new Color(1.0, 0.42, 0.74), // magenta-gül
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

// Nabız dalgası ritmi (saniye). İki-vuruşlu "kalp atışı" hissi shaderda.
const HEARTBEAT_PERIOD = 4.2

/**
 * Sosyal pencereden dürüst bir özet türetir. Veri yoksa zarifçe boş döner →
 * çağıran kampanya-yalnız yıldız alanına düşer (hata yok).
 * @returns {{ recentCount:number, buckets:{positive:number,neutral:number,campaign:number},
 *   engagementGain:number }}
 */
function readSocialPulse() {
  const insurerMap = insurerMapFrom(TRACKED_INSURERS)
  const posts = filterByWindow(flattenPosts(socialAccounts, insurerMap), WINDOW_DAYS)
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
  const engagementGain = Math.min(1, avgLikes / 600)
  return { recentCount, buckets, engagementGain }
}

/**
 * Nabız parçacık sayısını gerçek gönderi sayısına göre ölçekler (üst sınırlı).
 * Veri yoksa 0 → katman hiç kurulmaz.
 */
function pulseCountFor(recentCount) {
  if (recentCount <= 0) return 0
  // ~3 parçacık/gönderi, taban + tavan ile sınırlı (akış yoğun ama performanslı).
  return Math.max(PULSE_MIN, Math.min(PULSE_MAX, Math.round(recentCount * 3.1)))
}

// Ton kovalarını (oransal) bir nabız parçacık dizisine paylaştırır — gerçek
// dağılımı renk dağılımına yansıtır (uydurma sayım yok).
function bucketKeyForIndex(i, count, buckets) {
  const total = buckets.positive + buckets.neutral + buckets.campaign || 1
  const slot = (i / count) * total
  if (slot < buckets.campaign) return 'campaign'
  if (slot < buckets.campaign + buckets.positive) return 'positive'
  return 'neutral'
}

// ─── Yıldız shader'ı: perspektif boyut + derinlik düşüşü + nabız dalgası ───
const STAR_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uPulse;        // 0..1 nabız zarfı
  attribute float aScale;
  attribute float aPhase;
  attribute float aRadius;     // normalize yarıçap (0..1) — dalga gecikmesi için
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vFog;
  varying float vBeat;
  void main() {
    vColor = aColor;
    vec3 pos = position;
    // Parçacık başına yumuşak yörünge salınımı (canlılık)
    float drift = uTime * 0.32 + aPhase;
    pos.x += sin(drift) * 1.3;
    pos.y += cos(drift * 0.8) * 1.3;
    pos.z += sin(drift * 0.6) * 1.3;

    // Nabız dalgası: merkezden dışa yarıçapa göre gecikmeli geçen halka
    float wave = sin((uPulse * 6.2831853) - aRadius * 5.0);
    float beat = smoothstep(0.55, 1.0, wave);  // keskin tepe → "atış" hissi
    vBeat = beat;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Perspektif boyut: yakın = büyük, uzak = küçük; nabızda hafif şişme
    float size = uSize * aScale * (1.0 + beat * 0.35);
    gl_PointSize = size * uPixelRatio * (140.0 / -mvPosition.z);

    // Derinlik sisi: uzaktaki yıldızlar sönümlenir (3D derinlik okunur)
    vFog = smoothstep(-280.0, -40.0, mvPosition.z);
  }
`

// Sıkı parlak çekirdek (disk) + küçük yumuşak hâle → ayrık YILDIZ, wash değil.
const STAR_FRAG = /* glsl */ `
  precision highp float;
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vFog;
  varying float vBeat;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    // İki bölgeli düşüş: sıkı parlak disk (0..0.16) + ince hâle (0.16..0.5)
    float core = 1.0 - smoothstep(0.0, 0.16, d);
    float halo = (1.0 - smoothstep(0.16, 0.5, d)) * 0.32;
    float shape = core + halo;
    float bright = 1.0 + vBeat * 1.1;          // nabızda parla
    float alpha = shape * vFog * uIntensity * bright;
    vec3 col = vColor * (0.75 + core * 0.9) * bright;
    gl_FragColor = vec4(col, alpha);
  }
`

// ─── Nabız shader'ı: yörüngede dönen, akış-çizgili (comet) parçacıklar ───
const PULSE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uPulse;
  attribute float aScale;
  attribute float aRadius;     // yörünge yarıçapı (dünya birimi)
  attribute float aSpeed;      // yörünge hızı (işaretli → iki yön)
  attribute float aPhase;      // başlangıç açısı
  attribute float aZ;          // disk içi z konumu
  attribute float aNorm;       // normalize yarıçap (0..1) dalga için
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vFog;
  varying float vBeat;
  void main() {
    vColor = aColor;
    // Yavaş yörünge — sinyal akışı
    float ang = aPhase + uTime * aSpeed;
    vec3 pos = vec3(cos(ang) * aRadius, sin(ang) * aRadius, aZ);

    float wave = sin((uPulse * 6.2831853) - aNorm * 5.0);
    float beat = smoothstep(0.5, 1.0, wave);
    vBeat = beat;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float size = uSize * aScale * (1.0 + beat * 0.5);
    gl_PointSize = size * uPixelRatio * (150.0 / -mvPosition.z);
    vFog = smoothstep(-280.0, -40.0, mvPosition.z);
  }
`

// Nabız parçacığı: yıldızdan daha parlak ve daha geniş hâle (canlı sinyal).
const PULSE_FRAG = /* glsl */ `
  precision highp float;
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vFog;
  varying float vBeat;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = 1.0 - smoothstep(0.0, 0.12, d);
    float halo = (1.0 - smoothstep(0.12, 0.5, d)) * 0.5;
    float shape = core + halo;
    float bright = 1.15 + vBeat * 1.4;
    float alpha = shape * vFog * uIntensity * bright;
    vec3 col = vColor * (0.85 + core * 0.7) * bright;
    gl_FragColor = vec4(col, alpha);
  }
`

/**
 * Hero "Pulse Nebula" — gerçek 3D parçacık evreni (three.js Points). Seyrek+iri
 * parlak yıldız katmanı (ayrık orblar) + Sosyal Nabız'dan beslenen, tona göre
 * renklenen yörünge akış katmanı. Ortak nabız dalgası (uPulse) her iki katmanı
 * yarıçapa göre dışa titreşimle aydınlatır ("nabız" ritmi). Sürekli yavaş
 * otomatik dönüş (derinlik açığa çıkar) + pointer-parallax. Parçacık yoğunluğu
 * hem `intensity` hem gerçek sosyal gönderi sayısına bağlıdır. Sosyal veri yoksa
 * zarifçe kampanya-yalnız yıldız alanına düşer.
 *
 * LAZY yüklenir; yalnız AuroraBackdrop (reduced-motion DEĞİL + WebGL var +
 * ekran>480 + viewport-yakın + idle) mount eder. Canvas aria-hidden/odaklanamaz;
 * DPR≤2; sekme gizlenince RAF durur; cleanup'ta dispose + forceContextLoss.
 * LCP ASLA canvas değil (poster LCP).
 *
 * @param {{ intensity?: number }} props
 */
export default function AuroraField({ intensity = 0.6 }) {
  const mountRef = useRef(null)

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    const clampedIntensity = Math.min(1, Math.max(0, intensity))

    // ---- Sosyal nabız özeti (dürüst; veri yoksa boş) ----
    const pulse = readSocialPulse()

    // ---- Yıldız sayısı: intensity + etkileşim kazancı ----
    const ratio = MIN_ACTIVE + (1 - MIN_ACTIVE) * clampedIntensity
    const starCount = Math.max(1, Math.round(STAR_TOTAL * ratio))

    // ---- Sahne + kamera ----
    const scene = new Scene()
    const camera = new PerspectiveCamera(58, 1, 1, 600)
    camera.position.set(0, 0, 150)

    // ═══ KATMAN 1: YILDIZLAR ═══
    const starPos = new Float32Array(starCount * 3)
    const starColors = new Float32Array(starCount * 3)
    const starScales = new Float32Array(starCount)
    const starPhases = new Float32Array(starCount)
    const starRadii = new Float32Array(starCount)

    for (let i = 0; i < starCount; i += 1) {
      // Küre içinde düzgün hacim dağılımı (cbrt → merkeze yığılma yok)
      const rNorm = Math.cbrt(Math.random())
      const r = RADIUS * rNorm
      const theta = Math.acos(2 * Math.random() - 1)
      const phi = 2 * Math.PI * Math.random()
      const sinTheta = Math.sin(theta)
      starPos[i * 3] = r * sinTheta * Math.cos(phi)
      starPos[i * 3 + 1] = r * sinTheta * Math.sin(phi)
      starPos[i * 3 + 2] = r * Math.cos(theta) * FLATTEN_Z

      // Renk: paletten seç + parlaklık varyasyonu
      const base = STAR_PALETTE[(Math.random() * STAR_PALETTE.length) | 0]
      const bright = 0.7 + Math.random() * 0.5
      starColors[i * 3] = base.r * bright
      starColors[i * 3 + 1] = base.g * bright
      starColors[i * 3 + 2] = base.b * bright

      // Boyut: çoğu orta, az sayıda iri çekirdek (cubic → güçlü kontrast)
      starScales[i] = 0.6 + Math.pow(Math.random(), 3) * 2.6
      starPhases[i] = Math.random() * Math.PI * 2
      starRadii[i] = rNorm
    }

    const starGeo = new BufferGeometry()
    starGeo.setAttribute('position', new BufferAttribute(starPos, 3))
    starGeo.setAttribute('aColor', new BufferAttribute(starColors, 3))
    starGeo.setAttribute('aScale', new BufferAttribute(starScales, 1))
    starGeo.setAttribute('aPhase', new BufferAttribute(starPhases, 1))
    starGeo.setAttribute('aRadius', new BufferAttribute(starRadii, 1))

    const pixelRatio = Math.min(2, window.devicePixelRatio || 1)
    const starMat = new ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uSize: { value: STAR_SIZE },
        uIntensity: { value: 0.6 + clampedIntensity * 0.5 + pulse.engagementGain * 0.15 },
        uPulse: { value: 0 },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    })

    const stars = new Points(starGeo, starMat)
    scene.add(stars)

    // ═══ KATMAN 2: NABIZ (sosyal akış) — yalnız gerçek veri varsa ═══
    const pulseCount = pulseCountFor(pulse.recentCount)
    let pulseGeo = null
    let pulseMat = null
    let pulsePoints = null

    if (pulseCount > 0) {
      const pPos = new Float32Array(pulseCount * 3) // sabit (yörünge shaderda)
      const pColors = new Float32Array(pulseCount * 3)
      const pScales = new Float32Array(pulseCount)
      const pRadius = new Float32Array(pulseCount)
      const pSpeed = new Float32Array(pulseCount)
      const pPhase = new Float32Array(pulseCount)
      const pZ = new Float32Array(pulseCount)
      const pNorm = new Float32Array(pulseCount)

      for (let i = 0; i < pulseCount; i += 1) {
        const key = bucketKeyForIndex(i, pulseCount, pulse.buckets)
        const col = PULSE_COLORS[key]
        const bright = 0.85 + Math.random() * 0.35
        pColors[i * 3] = col.r * bright
        pColors[i * 3 + 1] = col.g * bright
        pColors[i * 3 + 2] = col.b * bright

        const ring = PULSE_RING_MIN + Math.random() * (PULSE_RING_MAX - PULSE_RING_MIN)
        pRadius[i] = ring
        pNorm[i] = (ring - PULSE_RING_MIN) / (PULSE_RING_MAX - PULSE_RING_MIN)
        // Yörünge hızı: dış halkalar daha yavaş (gerçekçi); rastgele yön
        const dir = Math.random() < 0.5 ? -1 : 1
        pSpeed[i] = dir * (0.05 + Math.random() * 0.09) * (PULSE_RING_MIN / ring)
        pPhase[i] = Math.random() * Math.PI * 2
        pZ[i] = (Math.random() - 0.5) * RADIUS * FLATTEN_Z * 1.4
        // Kampanya sinyalleri biraz daha iri/parlak (önem)
        pScales[i] = (key === 'campaign' ? 1.15 : 0.8) + Math.random() * 0.7
      }

      pulseGeo = new BufferGeometry()
      pulseGeo.setAttribute('position', new BufferAttribute(pPos, 3))
      pulseGeo.setAttribute('aColor', new BufferAttribute(pColors, 3))
      pulseGeo.setAttribute('aScale', new BufferAttribute(pScales, 1))
      pulseGeo.setAttribute('aRadius', new BufferAttribute(pRadius, 1))
      pulseGeo.setAttribute('aSpeed', new BufferAttribute(pSpeed, 1))
      pulseGeo.setAttribute('aPhase', new BufferAttribute(pPhase, 1))
      pulseGeo.setAttribute('aZ', new BufferAttribute(pZ, 1))
      pulseGeo.setAttribute('aNorm', new BufferAttribute(pNorm, 1))

      pulseMat = new ShaderMaterial({
        vertexShader: PULSE_VERT,
        fragmentShader: PULSE_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: pixelRatio },
          uSize: { value: PULSE_SIZE },
          uIntensity: { value: 0.7 + clampedIntensity * 0.4 + pulse.engagementGain * 0.25 },
          uPulse: { value: 0 },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
      })

      pulsePoints = new Points(pulseGeo, pulseMat)
      scene.add(pulsePoints)
    }

    // ---- Renderer ----
    const renderer = new WebGLRenderer({ alpha: true, antialias: false })
    renderer.setPixelRatio(pixelRatio)
    renderer.setClearColor(0x000000, 0)
    const canvas = renderer.domElement
    canvas.className = 'aurora-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    mount.appendChild(canvas)

    // ---- Boyutlandırma ----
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

    // ---- Pointer parallax (kamerayı yumuşakça hedefe yatır) ----
    let targetX = 0
    let targetY = 0
    const onMove = (e) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * 2
      targetY = (e.clientY / window.innerHeight - 0.5) * 2
    }
    window.addEventListener('pointermove', onMove, { passive: true })

    // ---- RAF döngüsü ----
    let raf = 0
    let running = true
    let camX = 0
    let camY = 0
    const clock = { last: performance.now(), t: 0 }

    const loop = (now) => {
      if (!running) return
      const dt = Math.min(0.05, (now - clock.last) * 0.001)
      clock.last = now
      clock.t += dt

      // Nabız zarfı: dönemsel "kalp atışı" (0..1 testere benzeri faz).
      const pulsePhase = (clock.t % HEARTBEAT_PERIOD) / HEARTBEAT_PERIOD
      starMat.uniforms.uTime.value = clock.t
      starMat.uniforms.uPulse.value = pulsePhase
      if (pulseMat) {
        pulseMat.uniforms.uTime.value = clock.t
        pulseMat.uniforms.uPulse.value = pulsePhase
      }

      // Gerçek 3D otomatik dönüş — derinliği açığa çıkarır
      stars.rotation.y += dt * 0.07
      stars.rotation.x += dt * 0.022
      if (pulsePoints) {
        // Nabız katmanı hafifçe farklı dönsün → katman ayrımı (paralaks derinlik)
        pulsePoints.rotation.y += dt * 0.05
        pulsePoints.rotation.x += dt * 0.018
      }

      // Pointer-parallax: kamerayı hedefe yumuşakça yaklaştır + merkeze bak
      camX += (targetX * 26 - camX) * 0.04
      camY += (-targetY * 18 - camY) * 0.04
      camera.position.x = camX
      camera.position.y = camY
      camera.lookAt(0, 0, 0)

      renderer.render(scene, camera)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)

    // ---- Sekme gizlenince RAF dur ----
    const onVisibility = () => {
      if (document.hidden) {
        running = false
        cancelAnimationFrame(raf)
      } else if (!running) {
        running = true
        clock.last = performance.now()
        raf = requestAnimationFrame(loop)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    // İlk karede biniş (hero.css `.aurora-canvas.is-in` fade-in)
    const fadeRaf = requestAnimationFrame(() => canvas.classList.add('is-in'))

    // ---- Temizlik ----
    return () => {
      running = false
      cancelAnimationFrame(raf)
      cancelAnimationFrame(fadeRaf)
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('visibilitychange', onVisibility)
      starGeo.dispose()
      starMat.dispose()
      if (pulseGeo) pulseGeo.dispose()
      if (pulseMat) pulseMat.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas)
    }
  }, [intensity])

  return <div className="aurora-mount" ref={mountRef} />
}
