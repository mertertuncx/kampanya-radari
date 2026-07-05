import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { daysLeft } from '../../lib/campaigns.js'
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion.js'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { buildCosmosModel, COLORS, clamp } from './cosmos-model.js'
import {
  makePlanetMaterial,
  makeAtmosphereMaterial,
  makeSatelliteMaterial,
  makeLineMaterial,
  makeRingMaterial,
  makeBgStarMaterial,
  makeHazeMaterial,
} from './cosmos-shaders.js'
import {
  hubTipHTML,
  satTipHTML,
  hubTypeText,
  satTypeText,
} from './cosmos-tooltip.js'
import './campaign-cosmos.css'

/* ---- Sahne sabitleri (dünya birimi) ---- */
const CAM_FOV = 42
const CAM_Z_START = 210 // intro uçuşu başlangıcı
const CAM_Z_FINAL = 120 // yerleşik kamera mesafesi (bant yüksekliğine göre)
const LINE_SEG = 18 // bağlantı çizgisi alt-bölüm sayısı (akış için)
const TYPE_MS = 38 // daktilo hızı (ms/karakter)
const LIGHT_DIR = [0.66, 0.46, 0.58] // gezegen aydınlatma yönü
/* Bloom (UnrealBloom) — sinematik-dengeli ayar (intensity prop'u yok). */
const BLOOM = { strength: 0.62, radius: 1.0, threshold: 0.82 }

/**
 * "Kampanya Evreni" — GERÇEK 3D konstelasyon (three.js + UnrealBloom). Sigortacı
 * HUB'ları (prosedürel gezegen shader'ları) bir küreye yayılır; boyut =
 * 0.5·katılımcı + 0.5·fon (EGM/TEFAS). Kampanya UYDU'ları çevrelerine kümelenir
 * (boyut = ödül, renk = kategori). Sosyal nabız → genişleyen ping halkaları;
 * hub→uydu aurora bağlantı çizgileri boyunca ışık akar. Oto-döner; sürükle-yörünge;
 * işaretçi paralaksı. Hover → cam-tooltip (firma künyesi + 45g nabız sparkline +
 * tema barları / kampanya künyesi), daktilo alt-metni; tıkla → o sigortacıya
 * filtre + görsel odak (diğerleri soluklaşır). DEKORATİF (aria-hidden) gösteri
 * katmanı — erişilebilir sigortacı seçimi CoverageNetwork/Toolbar'da kalır.
 * reduced-motion'da statik yerleşik görünüm (hover/tık çalışır). Veri yoksa gizlenir.
 *
 * @param {{ campaigns: Array, onSelectInsurer?: (insurer:string)=>void }} props
 */
export default function CampaignCosmos({ campaigns, onSelectInsurer }) {
  const reduced = usePrefersReducedMotion()
  // Dokunmatik (kaba işaretçi): sürükle-yörünge + hover tooltip kapatılır,
  // oto-dönüş + dokun→seç açık kalır, parçacık yoğunluğu düşürülür (pil).
  const coarse = useMediaQuery('(pointer: coarse)')
  const wrapRef = useRef(null)
  // onSelectInsurer'ı ref'te tut → callback kimliği değişince sahne yeniden
  // KURULMASIN (yalnız campaigns/reduced değişince kurulur). Ref commit'ten
  // sonra güncellenir (render sırasında ref'e dokunmak React kuralını çiğner).
  const onSelectRef = useRef(onSelectInsurer)
  useEffect(() => {
    onSelectRef.current = onSelectInsurer
  })

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap || campaigns.length === 0) return undefined

    const now = new Date()
    let model
    try {
      model = buildCosmosModel(campaigns, now)
    } catch {
      return undefined
    }
    if (!model.hubs.length) return undefined

    const col = (hex) => new THREE.Color(hex).convertSRGBToLinear()
    const light = new THREE.Vector3(...LIGHT_DIR).normalize()
    // Bağlayıcı çizgi rengi tek kaynaktan (COLORS.accent2) — CSS rgba için sRGB.
    const a2h = COLORS.accent2.replace('#', '')
    const A2_RGB = `${parseInt(a2h.slice(0, 2), 16)},${parseInt(a2h.slice(2, 4), 16)},${parseInt(a2h.slice(4, 6), 16)}`

    /* ---- Overlay DOM (imperatif; .cosmos kökü altında) ---- */
    const labelsEl = document.createElement('div')
    labelsEl.className = 'cosmos__labels'
    const connEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    connEl.setAttribute('class', 'cosmos__connector')
    labelsEl.appendChild(connEl)
    const tipEl = document.createElement('div')
    tipEl.className = 'cosmos__tip'
    tipEl.setAttribute('data-show', '0')
    // Dokunmatikte tooltip TIKLANABİLİR (kartına dokun → kampanyalara git);
    // masaüstünde imleç-geçirgen kalır (hover-through). CSS is-touch[data-show='1'].
    if (coarse) tipEl.classList.add('is-touch')

    /* ---- Renderer / sahne / kamera ---- */
    let width = wrap.clientWidth || 1000
    let height = wrap.clientHeight || 600
    let renderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      return undefined
    }
    renderer.setPixelRatio(Math.min(coarse ? 1.5 : 2, window.devicePixelRatio || 1))
    renderer.setSize(width, height, false)
    renderer.setClearColor(0x000000, 0)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.02
    renderer.outputColorSpace = THREE.SRGBColorSpace
    const canvas = renderer.domElement
    canvas.className = 'cosmos__canvas'

    wrap.appendChild(canvas)
    wrap.appendChild(labelsEl)
    wrap.appendChild(tipEl)

    const scene = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(CAM_FOV, width / height, 0.1, 1000)
    cam.position.set(0, 0, reduced ? CAM_Z_FINAL : CAM_Z_START)
    const group = new THREE.Group()
    group.rotation.x = -0.11
    scene.add(group)

    /* ---- Arka plan yıldız alanı (derinlik; dokunmatikte seyrek) ---- */
    const bgStars = buildBgStars(col, renderer.getPixelRatio(), coarse ? 130 : 260)
    scene.add(bgStars.points)

    /* ---- Hacimsel sis (kümenin arkasında) ---- */
    const hazeMat = makeHazeMaterial(THREE)
    const haze = new THREE.Mesh(new THREE.PlaneGeometry(680, 560), hazeMat)
    haze.position.z = -140
    haze.renderOrder = -3
    scene.add(haze)

    /* ---- Hub gezegenleri (prosedürel shader + atmosfer) ---- */
    const hubRefs = model.hubs.map((h) => {
      const pos = new THREE.Vector3(h.pos.x, h.pos.y, h.pos.z)
      const mat = makePlanetMaterial(THREE, {
        colA: col(h.colA),
        colB: col(h.colB),
        light,
        seed: h.idx * 3.13 + 1.7,
      })
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(h.prad, coarse ? 32 : 48, coarse ? 32 : 48),
        mat,
      )
      mesh.position.copy(pos)
      mesh.rotation.y = h.idx * 1.3
      mesh.renderOrder = 1
      mesh.userData = { hubIdx: h.idx }
      group.add(mesh)
      const atmoMat = makeAtmosphereMaterial(THREE, {
        col: col(h.colB).lerp(col(COLORS.accent), 0.25),
        light,
      })
      const atmo = new THREE.Mesh(
        new THREE.SphereGeometry(h.prad * 1.2, coarse ? 16 : 32, coarse ? 16 : 32),
        atmoMat,
      )
      atmo.position.copy(pos)
      atmo.renderOrder = 2
      group.add(atmo)
      return { h, pos, mesh, mat, atmo, atmoMat, spin: 0.03 + (h.idx % 5) * 0.012 }
    })
    const hubMeshes = hubRefs.map((r) => r.mesh)

    /* ---- Uydular (tek Points) ---- */
    const sats = model.sats.map((s) => ({
      ...s,
      vec: new THREE.Vector3(s.pos.x, s.pos.y, s.pos.z),
    }))
    const satGeo = new THREE.BufferGeometry()
    const satPos = new Float32Array(sats.length * 3)
    const satCol = new Float32Array(sats.length * 3)
    const satSize = new Float32Array(sats.length)
    const satDim = new Float32Array(sats.length)
    const tmpC = new THREE.Color()
    sats.forEach((s, i) => {
      satPos[i * 3] = s.vec.x
      satPos[i * 3 + 1] = s.vec.y
      satPos[i * 3 + 2] = s.vec.z
      tmpC.copy(col(s.color))
      satCol[i * 3] = tmpC.r
      satCol[i * 3 + 1] = tmpC.g
      satCol[i * 3 + 2] = tmpC.b
      satSize[i] = s.size
      satDim[i] = 1
    })
    satGeo.setAttribute('position', new THREE.BufferAttribute(satPos, 3))
    satGeo.setAttribute('aColor', new THREE.BufferAttribute(satCol, 3))
    satGeo.setAttribute('aSize', new THREE.BufferAttribute(satSize, 1))
    satGeo.setAttribute('aDim', new THREE.BufferAttribute(satDim, 1))
    const satMat = makeSatelliteMaterial(THREE, renderer.getPixelRatio())
    const satPoints = new THREE.Points(satGeo, satMat)
    satPoints.renderOrder = 5
    group.add(satPoints)

    /* ---- Bağlantı çizgileri (alt-bölünmüş, akan) ---- */
    const lvN = sats.length * (LINE_SEG + 1)
    const lPos = new Float32Array(lvN * 3)
    const lCol = new Float32Array(lvN * 3)
    const lParam = new Float32Array(lvN)
    const lSeed = new Float32Array(lvN)
    const lDim = new Float32Array(lvN)
    const lIdx = []
    const hubCol = col(COLORS.hubLine)
    let vp = 0
    sats.forEach((s, si) => {
      const a = hubRefs[s.hubIdx].pos
      const b = s.vec
      const sc = col(s.color)
      const seed = si * 0.137
      const start = vp
      for (let j = 0; j <= LINE_SEG; j++) {
        const tt = j / LINE_SEG
        lPos[vp * 3] = a.x + (b.x - a.x) * tt
        lPos[vp * 3 + 1] = a.y + (b.y - a.y) * tt
        lPos[vp * 3 + 2] = a.z + (b.z - a.z) * tt
        tmpC.copy(hubCol).lerp(sc, tt)
        lCol[vp * 3] = tmpC.r
        lCol[vp * 3 + 1] = tmpC.g
        lCol[vp * 3 + 2] = tmpC.b
        lParam[vp] = tt
        lSeed[vp] = seed
        lDim[vp] = 1
        vp++
      }
      for (let j = 0; j < LINE_SEG; j++) lIdx.push(start + j, start + j + 1)
    })
    const lineGeo = new THREE.BufferGeometry()
    lineGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3))
    lineGeo.setAttribute('aColor', new THREE.BufferAttribute(lCol, 3))
    lineGeo.setAttribute('aParam', new THREE.BufferAttribute(lParam, 1))
    lineGeo.setAttribute('aSeed', new THREE.BufferAttribute(lSeed, 1))
    lineGeo.setAttribute('aDim', new THREE.BufferAttribute(lDim, 1))
    lineGeo.setIndex(lIdx)
    const lineMat = makeLineMaterial(THREE)
    const lines = new THREE.LineSegments(lineGeo, lineMat)
    lines.renderOrder = 0
    group.add(lines)

    /* ---- Ping halkaları (yalnız pencere-içi gönderisi olan firma) ---- */
    const ringGeo = new THREE.PlaneGeometry(2, 2)
    const ringCol = col(COLORS.accent2)
    const rings = []
    hubRefs.forEach((r) => {
      if (r.h.recent <= 0) return
      const nr = Math.max(1, Math.min(2, Math.round(r.h.pulse * 2.4)))
      for (let k = 0; k < nr; k++) {
        const mat = makeRingMaterial(THREE, ringCol)
        const m = new THREE.Mesh(ringGeo, mat)
        const span = r.h.prad * 2.95
        m.scale.set(span, span, 1)
        m.renderOrder = 4
        m.userData = {
          ref: r,
          off: k / nr,
          speed: 0.24 + r.h.pulse * 0.18,
        }
        scene.add(m)
        rings.push(m)
      }
    })

    /* ---- Bloom composer ---- */
    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, cam))
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      BLOOM.strength,
      BLOOM.radius,
      BLOOM.threshold,
    )
    composer.addPass(bloom)
    composer.addPass(new OutputPass())

    /* ---- Hub pill etiketleri (HTML overlay) ---- */
    const pills = hubRefs.map((r) => {
      const el = document.createElement('div')
      el.className = 'cosmos__pill'
      el.innerHTML = `<span class="cosmos__pill-dot"></span><span>${escapePill(r.h.short)}</span>`
      el.querySelector('.cosmos__pill-dot').style.background = r.h.accent
      el.querySelector('.cosmos__pill-dot').style.boxShadow = `0 0 9px ${r.h.accent}`
      el.addEventListener('pointerenter', () => {
        if (coarse) return // dokunmatikte hover yok (pill'e dokun → tıkla→seç)
        hoverNode = { kind: 'hub', ref: r }
        requestDraw()
      })
      el.addEventListener('pointerleave', () => {
        if (coarse) return
        if (hoverNode && hoverNode.ref === r) hoverNode = null
        requestDraw()
      })
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        if (coarse) {
          // Mobil: pill'e dokun → önce bilgi tooltip'ini göster (seçme yok).
          // Kampanyalara gitmek için tooltip kartına dokunulur.
          hoverNode = { kind: 'hub', ref: r }
          requestDraw()
        } else {
          select(r.h.slug, r.h.name)
        }
      })
      labelsEl.appendChild(el)
      return { el, r }
    })

    /* ---- Etkileşim durumu ---- */
    const raycaster = new THREE.Raycaster()
    raycaster.params.Points = { threshold: 1.6 }
    const ndc = new THREE.Vector2()
    let hoverNode = null
    let filterId = null
    let dragging = false
    let moved = 0
    let lastX = 0
    let lastY = 0
    const vel = { x: 0, y: 0 }
    const pointerT = { x: 0, y: 0 }
    const pointerN = { x: 0, y: 0 }
    let intro = reduced ? 1 : 0
    let dirty = true
    let typeTimer = 0
    let tipKey = null
    let tipF = 0
    let tipW = 0 // tooltip ölçüleri (içerik değişince ölçülür) — kenar kırpılmasını önler
    let tipH = 0

    const select = (slug, name) => {
      filterId = slug
      requestDraw()
      if (onSelectRef.current && name) onSelectRef.current(name)
    }

    const pickAt = (clientX, clientY) => {
      const rect = wrap.getBoundingClientRect()
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(ndc, cam)
      const ph = raycaster.intersectObjects(hubMeshes, false)
      const planet = ph.length ? hubRefs[ph[0].object.userData.hubIdx] : null
      const si = raycaster.intersectObject(satPoints, false)
      const sat = si.length ? sats[si[0].index] : null
      if (planet && sat)
        return ph[0].distance < si[0].distance
          ? { kind: 'hub', ref: planet }
          : { kind: 'sat', sat }
      if (planet) return { kind: 'hub', ref: planet }
      if (sat) return { kind: 'sat', sat }
      return null
    }

    /* ---- Daktilo (alt-metin karakter karakter) ---- */
    const clearTyper = () => {
      if (typeTimer) {
        clearInterval(typeTimer)
        typeTimer = 0
      }
    }
    const typeInto = (el, text) => {
      clearTyper()
      if (!el) return
      if (reduced) {
        el.textContent = text
        return
      }
      el.textContent = ''
      const caret = document.createElement('span')
      caret.className = 'cosmos__tip-caret'
      caret.setAttribute('aria-hidden', 'true')
      el.appendChild(caret)
      let i = 0
      typeTimer = setInterval(() => {
        if (i >= text.length) {
          clearTyper()
          caret.remove()
          return
        }
        caret.insertAdjacentText('beforebegin', text[i])
        i += 1
      }, TYPE_MS)
    }

    /* ---- Tooltip içeriği (yalnız hover düğümü değişince yenile) ---- */
    const showTip = (hit) => {
      if (!hit) {
        tipKey = null
        return
      }
      const key =
        hit.kind === 'hub' ? `h${hit.ref.h.slug}` : `s${hit.sat.slug}-${hit.sat.name}`
      if (key === tipKey) return
      tipKey = key
      if (hit.kind === 'hub') {
        tipEl.dataset.tone = 'hub'
        tipEl.innerHTML = hubTipHTML(hit.ref.h)
        typeInto(tipEl.querySelector('.cosmos__tip-typed'), hubTypeText(hit.ref.h))
      } else {
        const dl = hit.sat.endDate ? daysLeft({ endDate: hit.sat.endDate }, now) : null
        tipEl.dataset.tone = hit.sat.category || 'sat'
        tipEl.innerHTML = satTipHTML(hit.sat, dl)
        typeInto(tipEl.querySelector('.cosmos__tip-typed'), satTypeText(hit.sat))
      }
      // Dokunmatikte "kartına dokun → kampanyalar" ipucu (masaüstünde hover yeterli).
      if (coarse) {
        const cta = document.createElement('div')
        cta.className = 'cosmos__tip-cta'
        cta.textContent = 'Kampanyalara dokun →'
        tipEl.appendChild(cta)
      }
      // İçerik değişti → bir kez ölç (clamp gerçek yükseklikle kırpılmayı önler)
      tipW = tipEl.offsetWidth
      tipH = tipEl.offsetHeight
    }

    /* ---- Pointer olayları ---- */
    const onMove = (e) => {
      const rect = wrap.getBoundingClientRect()
      pointerT.x = ((e.clientX - rect.left) / rect.width - 0.5) * 2
      pointerT.y = ((e.clientY - rect.top) / rect.height - 0.5) * 2
      if (dragging) {
        const dx = e.clientX - lastX
        const dy = e.clientY - lastY
        moved += Math.abs(dx) + Math.abs(dy)
        lastX = e.clientX
        lastY = e.clientY
        if (!coarse) {
          // Dokunmatik DEĞİL → sürükle-yörünge. Coarse'ta yalnız `moved`
          // izlenir (tap/sürükleme ayrımı); döndürme yok, dikey jest sayfayı kaydırır.
          group.rotation.y += dx * 0.006
          group.rotation.x = clamp(group.rotation.x + dy * 0.006, -1.1, 1.1)
          vel.x = dx * 0.006
          vel.y = dy * 0.006
          hoverNode = null
          requestDraw()
        }
        return
      }
      if (coarse) return // dokunmatikte hover/tooltip yok (tap→seç onUp'ta)
      const hit = pickAt(e.clientX, e.clientY)
      const nextKey = hit
        ? hit.kind === 'hub'
          ? `h${hit.ref.h.slug}`
          : `s${hit.sat.slug}-${hit.sat.name}`
        : null
      const curKey = hoverNode
        ? hoverNode.kind === 'hub'
          ? `h${hoverNode.ref.h.slug}`
          : `s${hoverNode.sat.slug}-${hoverNode.sat.name}`
        : null
      if (nextKey !== curKey) requestDraw()
      hoverNode = hit
      canvas.style.cursor = hit ? 'pointer' : 'grab'
    }
    const onDown = (e) => {
      dragging = true
      moved = 0
      lastX = e.clientX
      lastY = e.clientY
      canvas.style.cursor = 'grabbing'
    }
    const onUp = (e) => {
      if (dragging && moved < 6) {
        const hit = pickAt(e.clientX, e.clientY)
        if (coarse) {
          // Mobil: tek dokunuş SEÇMEZ — bilgi tooltip'ini gösterir (masaüstü
          // hover eşdeğeri). Kampanyalara gitmek için tooltip kartına dokunulur.
          // Boşluğa dokun → tooltip'i kapat, odak filtresini temizle.
          hoverNode = hit || null
          if (!hit) filterId = null
          requestDraw()
        } else if (hit) {
          hit.kind === 'hub'
            ? select(hit.ref.h.slug, hit.ref.h.name)
            : select(hit.sat.slug, hit.sat.insurer)
        } else {
          filterId = null
          requestDraw()
        }
      }
      dragging = false
      canvas.style.cursor = hoverNode ? 'pointer' : 'grab'
    }
    // Dokunmatik: tooltip kartına dokun → o düğümü seç (kampanyalara git).
    const onTipTap = () => {
      if (!coarse || !hoverNode) return
      hoverNode.kind === 'hub'
        ? select(hoverNode.ref.h.slug, hoverNode.ref.h.name)
        : select(hoverNode.sat.slug, hoverNode.sat.insurer)
      hoverNode = null
      requestDraw()
    }
    tipEl.addEventListener('click', onTipTap)
    const onLeave = () => {
      if (!dragging) {
        hoverNode = null
        requestDraw()
      }
    }
    // Dokunmada tarayıcı jesti pointerup yerine pointercancel atabilir → drag
    // takılı kalmasın (oto-dönüş/hover kilitlenir).
    const onCancel = () => {
      dragging = false
      canvas.style.cursor = hoverNode ? 'pointer' : 'grab'
      requestDraw()
    }
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointerleave', onLeave)
    canvas.addEventListener('pointercancel', onCancel)
    window.addEventListener('pointerup', onUp)

    /* ---- Boyutlandırma ---- */
    const resize = () => {
      width = wrap.clientWidth || width
      height = wrap.clientHeight || height
      renderer.setSize(width, height, false)
      composer.setSize(width, height)
      cam.aspect = width / height
      cam.updateProjectionMatrix()
      satMat.uniforms.uPR.value = renderer.getPixelRatio()
      bgStars.mat.uniforms.uPR.value = renderer.getPixelRatio()
      requestDraw()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(wrap)

    /* ---- Odak soluklaştırma (seçili hub vurgulu, diğerleri silik) ---- */
    const dimTarget = (slug) => (filterId ? (slug === filterId ? 1 : 0.18) : 1)
    const applyDims = (snap) => {
      const k = snap ? 1 : 0.12
      hubRefs.forEach((r) => {
        const t = dimTarget(r.h.slug)
        r.mat.uniforms.uDim.value += (t - r.mat.uniforms.uDim.value) * k
        r.atmoMat.uniforms.uDim.value += (t - r.atmoMat.uniforms.uDim.value) * k
      })
      const da = satGeo.attributes.aDim
      let sChanged = false
      sats.forEach((s, i) => {
        const t = filterId ? (s.slug === filterId ? 1.2 : 0.12) : 1
        const cur = da.array[i]
        if (Math.abs(cur - t) > 0.005) {
          da.array[i] = cur + (t - cur) * k
          sChanged = true
        }
      })
      if (sChanged) da.needsUpdate = true
      const la = lineGeo.attributes.aDim
      let lChanged = false
      let ptr = 0
      sats.forEach((s) => {
        const t = filterId ? (s.slug === filterId ? 1 : 0.06) : 1
        for (let j = 0; j <= LINE_SEG; j++) {
          const cur = la.array[ptr]
          if (Math.abs(cur - t) > 0.005) {
            la.array[ptr] = cur + (t - cur) * k
            lChanged = true
          }
          ptr++
        }
      })
      if (lChanged) la.needsUpdate = true
    }

    /* ---- Çizim ---- */
    const v3 = new THREE.Vector3()
    let lastT = performance.now()
    let elapsed = 0
    const draw = () => {
      const nowT = performance.now()
      const rawDt = Math.min((nowT - lastT) / 1000, 0.05)
      lastT = nowT
      const dt = reduced ? 0 : rawDt
      elapsed += dt
      const t = elapsed
      const hovering = !!hoverNode

      if (!reduced) {
        if (intro < 1) {
          intro = Math.min(1, intro + dt / 2.2)
          const e = 1 - Math.pow(1 - intro, 3)
          cam.position.z = CAM_Z_START + (CAM_Z_FINAL - CAM_Z_START) * e
        }
        if (!hovering && !dragging) {
          group.rotation.y += dt * 0.05 + vel.x
          group.rotation.x = clamp(group.rotation.x + vel.y, -1.0, 1.0)
          vel.x *= 0.94
          vel.y *= 0.94
        }
        pointerN.x += ((hovering ? 0 : pointerT.x) - pointerN.x) * 0.05
        pointerN.y += ((hovering ? 0 : pointerT.y) - pointerN.y) * 0.05
        cam.position.x = pointerN.x * 6
        cam.position.y = -pointerN.y * 4
      }
      cam.lookAt(0, 0, 0)

      // shader zamanları
      hubRefs.forEach((r) => {
        r.mat.uniforms.uTime.value = t
        if (!reduced) r.mesh.rotation.y += dt * r.spin
      })
      bgStars.mat.uniforms.uTime.value = t
      hazeMat.uniforms.uTime.value = t
      satMat.uniforms.uTime.value = t
      lineMat.uniforms.uTime.value = reduced ? 0 : t

      applyDims(reduced)

      group.updateMatrixWorld()
      // ping halkaları: billboard + animasyon (reduced'da gizli)
      rings.forEach((m) => {
        const r = m.userData.ref
        v3.copy(r.pos).applyMatrix4(group.matrixWorld)
        m.position.copy(v3)
        m.quaternion.copy(cam.quaternion)
        m.material.uniforms.uProg.value = reduced
          ? m.userData.off
          : (t * m.userData.speed + m.userData.off) % 1
        const td = reduced ? 0 : dimTarget(r.h.slug)
        m.material.uniforms.uDim.value +=
          (td - m.material.uniforms.uDim.value) * (reduced ? 1 : 0.1)
      })

      // pill projeksiyonu
      const rect = wrap.getBoundingClientRect()
      pills.forEach(({ el, r }) => {
        v3.copy(r.pos).applyMatrix4(group.matrixWorld)
        const depth = cam.position.distanceTo(v3)
        v3.project(cam)
        const inFront = v3.z < 1
        const x = (v3.x * 0.5 + 0.5) * rect.width
        const y = (-v3.y * 0.5 + 0.5) * rect.height
        const sc = clamp(120 / depth, 0.7, 1.18)
        const op = inFront ? clamp((178 - depth) / 78, 0.55, 1) : 0
        const hot = hoverNode && hoverNode.kind === 'hub' && hoverNode.ref === r
        const dimmed = filterId && r.h.slug !== filterId
        el.style.transform = `translate(-50%, calc(-50% - ${(r.h.prad * 1.7).toFixed(0)}px)) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(hot ? sc * 1.12 : sc).toFixed(3)})`
        el.style.opacity = (dimmed ? op * 0.25 : op).toFixed(2)
        el.style.zIndex = hot ? '20' : String(Math.round(op * 10))
        el.classList.toggle('is-hot', !!hot)
      })

      // tooltip takip + bağlayıcı çizgi
      if (hoverNode) {
        const node =
          hoverNode.kind === 'hub' ? hoverNode.ref.pos : hoverNode.sat.vec
        v3.copy(node).applyMatrix4(group.matrixWorld).project(cam)
        const sx = (v3.x * 0.5 + 0.5) * rect.width
        const sy = (-v3.y * 0.5 + 0.5) * rect.height
        showTip(hoverNode)
        const halfW = tipW / 2 + 8
        const halfH = tipH / 2 + 8
        let tx = sx + 150
        let ty = sy - 40
        if (tx > rect.width - halfW - 8) tx = sx - 150
        if (ty - halfH < 4) ty = sy + 90
        tx = clamp(tx, halfW, rect.width - halfW)
        ty = clamp(ty, halfH, rect.height - halfH)
        tipEl.style.left = `${tx}px`
        tipEl.style.top = `${ty}px`
        connEl.innerHTML = `<line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="rgba(${A2_RGB},${(0.5 * tipF).toFixed(2)})" stroke-width="1" stroke-dasharray="2 3"/><circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="3.4" fill="none" stroke="rgba(${A2_RGB},${tipF.toFixed(2)})" stroke-width="1.4"/>`
      } else {
        showTip(null)
      }
      // tooltip görünürlük geçişi
      const tgt = hoverNode ? 1 : 0
      tipF += (tgt - tipF) * (reduced ? 1 : 0.2)
      tipEl.style.opacity = tipF.toFixed(3)
      tipEl.dataset.show = tipF > 0.02 ? '1' : '0'
      if (tipF < 0.02 && !hoverNode) connEl.innerHTML = ''

      composer.render()
    }

    /* ---- RAF döngüsü: animasyonlu modda sürekli; reduced-motion'da bir kare
       çizip PARK eder (requestDraw uyandırır → boşa 60fps dönmez). Sekme
       gizliyken tamamen durur (pil/GPU tasarrufu). ---- */
    let raf = 0
    let alive = true
    let hidden = false
    const frame = () => {
      raf = 0
      if (!alive || hidden) return
      if (reduced && !dirty) return // park: requestDraw yeniden zamanlar
      dirty = false
      draw()
      if (!reduced) raf = requestAnimationFrame(frame)
    }
    const requestDraw = () => {
      dirty = true
      if (!raf && alive && !hidden) raf = requestAnimationFrame(frame)
    }

    resize() // ilk boyut + ilk çizimi (requestDraw üzerinden) tetikler

    const onVis = () => {
      hidden = document.hidden
      if (hidden) {
        if (raf) cancelAnimationFrame(raf)
        raf = 0
      } else {
        requestDraw()
      }
    }
    document.addEventListener('visibilitychange', onVis)

    /* ---- Temizlik ---- */
    return () => {
      alive = false
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      clearTyper()
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('pointerup', onUp)
      hubRefs.forEach((r) => {
        r.mesh.geometry.dispose()
        r.mat.dispose()
        r.atmo.geometry.dispose()
        r.atmoMat.dispose()
      })
      bgStars.geo.dispose()
      bgStars.mat.dispose()
      haze.geometry.dispose()
      hazeMat.dispose()
      satGeo.dispose()
      satMat.dispose()
      lineGeo.dispose()
      lineMat.dispose()
      ringGeo.dispose()
      rings.forEach((m) => m.material.dispose())
      pills.forEach((p) => p.el.remove())
      labelsEl.remove()
      tipEl.remove()
      // EffectComposer.dispose() pass'leri ATMAZ → UnrealBloom/OutputPass'in
      // render target + materyallerini elle at (yoksa her yeniden-kurulumda sızar).
      composer.passes.forEach((p) => p.dispose?.())
      composer.dispose?.()
      renderer.dispose()
      renderer.forceContextLoss?.()
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas)
    }
  }, [campaigns, reduced, coarse])

  if (campaigns.length === 0) return null

  return (
    <div className="cosmos" ref={wrapRef} aria-hidden="true">
      <div className="cosmos__legend">
        <span className="cosmos__legend-item" data-cat="bes">
          <span className="cosmos__legend-dot" />
          BES
        </span>
        <span className="cosmos__legend-item" data-cat="hayat">
          <span className="cosmos__legend-dot" />
          Hayat
        </span>
        <span className="cosmos__legend-item" data-cat="marka">
          <span className="cosmos__legend-dot" />
          Ayrıcalık
        </span>
      </div>
      <span className="cosmos__hint">SÜRÜKLE · ÜZERİNE GEL · TIKLA</span>
    </div>
  )
}

/* ============================================================
   Yardımcılar
   ============================================================ */

/** Arka plan yıldız alanı (procedural) — küre kabuğunda. n = nokta sayısı. */
function buildBgStars(col, pixelRatio, n = 260) {
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(n * 3)
  const colArr = new Float32Array(n * 3)
  const size = new Float32Array(n)
  const pal = ['#c5a9ff', '#9ab8ff', '#6ce6f3', '#d996ee']
  const c = new THREE.Color()
  let s = 20451
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  for (let i = 0; i < n; i++) {
    let x, y, z, dd
    do {
      x = rnd() * 2 - 1
      y = rnd() * 2 - 1
      z = rnd() * 2 - 1
      dd = x * x + y * y + z * z
    } while (dd > 1 || dd < 0.04)
    const rad = 130 + rnd() * 150
    const inv = rad / Math.sqrt(dd)
    pos[i * 3] = x * inv
    pos[i * 3 + 1] = y * inv
    pos[i * 3 + 2] = z * inv
    c.copy(col(pal[Math.floor(rnd() * pal.length)]))
    const b = 0.2 + rnd() * 0.45
    colArr[i * 3] = c.r * b
    colArr[i * 3 + 1] = c.g * b
    colArr[i * 3 + 2] = c.b * b
    size[i] = 0.8 + rnd() * 2.2
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aColor', new THREE.BufferAttribute(colArr, 3))
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  const mat = makeBgStarMaterial(THREE, pixelRatio)
  const points = new THREE.Points(geo, mat)
  points.renderOrder = -2
  return { geo, mat, points }
}

/** Pill metni için minimal kaçış (firma kısa adı). */
function escapePill(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) =>
    ch === '&'
      ? '&amp;'
      : ch === '<'
        ? '&lt;'
        : ch === '>'
          ? '&gt;'
          : ch === '"'
            ? '&quot;'
            : '&#39;',
  )
}
