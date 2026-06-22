import { useEffect, useRef, useState } from 'react'
import {
  Scene,
  Group,
  PerspectiveCamera,
  WebGLRenderer,
  FogExp2,
  Color,
  Vector2,
  Vector3,
  Raycaster,
  Sprite,
  SpriteMaterial,
  CanvasTexture,
  BufferGeometry,
  BufferAttribute,
  Float32BufferAttribute,
  Points,
  ShaderMaterial,
  LineSegments,
  LineBasicMaterial,
  AdditiveBlending,
  NormalBlending,
  SRGBColorSpace,
} from 'three'
import {
  insurersOf,
  rewardAmount,
  isCurrent,
  daysLeft,
  CATEGORY_LABELS,
  TYPE_LABELS,
  typesOf,
  formatTRY,
} from '../../lib/campaigns.js'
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
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion.js'
import './campaign-cosmos.css'

/* slug → kısa marka adı (insurers.js `short` tek doğruluk kaynağı). */
const BRAND_BY_SLUG = new Map(
  TRACKED_INSURERS.map((i) => [i.slug, i.short]),
)

/* Tasarım tokenlarının (tokens.css OKLCH) sRGB karşılıkları — WebGL sayısal renk
 * ister, bu yüzden burada eş değerleri sabitliyoruz. Tek doğruluk kaynağı yine
 * tokens.css; değişirse buradaki eşleri güncelleyin. */
const COLORS = {
  bes: '#34dde5',
  hayat: '#ff8c93',
  marka: '#d996ee',
  accent: '#c5a9ff',
  accent2: '#6ce6f3',
  hubCore: '#0b0a13',
  fog: '#040409',
}
const CAT_COLOR = { bes: COLORS.bes, hayat: COLORS.hayat, marka: COLORS.marka }

/** Sahne ölçeği — world birimleri. */
const SPHERE_R = 26 // hub'ların dağıldığı küre yarıçapı
const SAT_SPREAD = 7 // uydu bulutunun hub çevresindeki yayılımı
const CAMERA_Z = 92 // kamera mesafesi (dar FOV ile birlikte → düz perspektif)
const CAMERA_FOV = 42 // dar FOV: derinlik gezegen boyutunu daha az çarpıtır
//   (büyük gezegen arkada bile büyük okunur → şirket farkı dürüst görünür)

/* Gezegen (hub) opaklığı — büyüklükle artar (büyük firma daha dolu daire); taban
 * yüksek ki en küçük firma bile SINIRLARI BELLİ bir daire okunur. NORMAL blend
 * (additive değil) ⇒ ışık hüzmesi/glow DEĞİL, net dolu daire. */
const BODY_OPACITY = { min: 0.78, max: 0.98 }
/* Gezegen ÇAPI — dünya birimi. Büyüklük metriği [0,1] → bu aralık; geniş aralık +
 * az sıkıştırma (gamma) ⇒ şirketler arası fark dairesel olarak gözle görülür. */
const BODY_MIN = 4.5
const BODY_MAX = 20 // opak daireler üst üste binmesin (eski 30 → kümeleniyordu)
const BODY_GAMMA = 0.8

/* Sosyal nabız — PING HALKALARI. İlgili pencerede (WINDOW_DAYS) gönderi sayısı
 * arttıkça daha çok + daha güçlü genişleyen halka (gözle görülür titreşim). */
const MAX_RINGS = 4 // bir firmanın aynı anda yayabileceği en çok halka
const PULSE_SPEED = 0.4 // halka döngü hızı (döngü/sn)
const RING_START = 1.0 // başlangıç ölçeği (gezegen kenarı; çap çarpanı)
const RING_END = 3.4 // bitiş ölçeği (genişleyip söner — daha uzağa = daha görünür)
const RING_PEAK = 0.72 // halka tepe opaklığı (gözle görülür)

/* Hub tooltip'i daktilo (karakter karakter) hızı — ms/karakter. Tek bir
 * setTimeout zinciri kullanır (kare-başına React state çalkantısı YOK).
 * Çok satırlı alt-metin (firma + dağılımlar) "kararlı/okunaklı" aksın diye
 * bilinçli yavaş. */
const TYPE_MS = 50

/* Oto-dönüş taban hızı — kare-başına Y ekseni artışı (radyan). Konstelasyon
 * "sakin/nazik" dönsün diye düşük tutulur (eski 0.0016 → yaklaşık yarısı). */
const AUTO_ROTATE_SPEED = 0.0008

/* Uydu (Points) raycast eşiği (world birimi) — işaretçi GERÇEKTEN bir uydunun
 * yakınındayken hover sayılsın; gevşek/uzaktan yanlış-pozitif vurmasın. */
const SAT_HOVER_THRESHOLD = 1.4

/* HUB alt-tooltip dağılımlarında gösterilen en çok kalem sayısı (kompakt kalsın). */
const DIST_TOP_N = 3

/**
 * "Kampanya Evreni" — GERÇEK 3D konstelasyon (three.js). Sigortacı HUB'ları bir
 * küre yüzeyine yayılır (boyut = 0.5·katılımcı + 0.5·fon büyüklüğü; otoriter
 * EGM/TEFAS verisi), her hub'ın kampanya UYDULARI çevresine küçük bir bulut
 * hâlinde kümelenir (boyut = ödül, renk = kategori). Uyduya gelince kampanya bilgisi.
 * Aurora-renkli bağlantı çizgileri hub→uydu. Grup yavaşça oto-döner; sürükleyerek
 * yörüngede çevrilir; işaretçi paralaksı derinliği güçlendirir. Hover→tooltip,
 * hub'a tıkla→o sigortacıya filtrele. DEKORATİF (aria-hidden) gösteri katmanı —
 * erişilebilir sigortacı seçimi + yapısal veri CoverageNetwork'te (klavye yolu)
 * kalır. reduced-motion'da statik settled görünüm (dönme/drift yok; hover/tık
 * çalışır). Veri yoksa kendini gizler.
 *
 * @param {{ campaigns: Array, onSelectInsurer?: (insurer:string)=>void }} props
 */
export default function CampaignCosmos({ campaigns, onSelectInsurer }) {
  const reduced = usePrefersReducedMotion()
  const wrapRef = useRef(null)
  const typeTimerRef = useRef(0) // daktilo zincirinin tek timer'ı (leave/unmount'ta iptal)
  const [tip, setTip] = useState(null) // {x,y,title,sub,tone,typed}
  const [labels, setLabels] = useState([]) // [{id,text,x,y,depth,hot}]

  // Daktilo zincirini iptal eden yardımcı (hover değişimi / leave / unmount).
  const clearTyper = () => {
    if (typeTimerRef.current) {
      clearTimeout(typeTimerRef.current)
      typeTimerRef.current = 0
    }
  }

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap || campaigns.length === 0) return

    const now = new Date()
    const nowMs = now.getTime()

    /* ---------- Sosyal sayımlar (slug → totalPosts / recentPosts) ----------
     * GERÇEK veri: tüm gönderiler firmaya göre toplanır; "son 45 gün" penceresi
     * (WINDOW_DAYS) ayrıca sayılır. Sosyal verisi olmayan firma 0 gönderi alır. */
    const allPosts = flattenPosts(socialAccounts, insurerMapFrom(TRACKED_INSURERS))
    const recentPosts = filterByWindow(allPosts, WINDOW_DAYS, nowMs)
    const totalPostBySlug = countBySlug(allPosts)
    const recentPostBySlug = countBySlug(recentPosts)
    const postsBySlug = groupBySlug(allPosts) // dağılım için firmanın gönderileri

    /* ---------- Kampanya sayımları (slug → active) ----------
     * "Aktif" ölçütü App ile aynı: isCurrent (tarih yoksa güncel sayılır, varsa
     * isActive). Yalnız AKTİF kampanyalar uyduya dönüşür. Firma başına TOPLAM
     * kampanya sayısı insurersOf(...).count'tan gelir (slug ile aynı toplam). */
    const activeCampaigns = campaigns.filter((c) => isCurrent(c, now))
    // Tür dağılımı TÜM kampanya evreninden (tooltip'teki "count" ile tutarlı).
    const campaignsBySlug = groupCampaignsBySlug(campaigns)

    /* ---------- Veri: hub + uydu düğümleri (gerçek ölçüler) ----------
     * Hub'lar TÜM kampanya evreninden gelir (aktif uydusu olmayan firma da küçük
     * görünür); uydular yalnız AKTİF kampanyalardan üretilir. */
    const insurers = insurersOf(campaigns)
    const maxCount = Math.max(1, ...insurers.map((i) => i.count))
    const maxReward = Math.max(1, ...activeCampaigns.map((c) => rewardAmount(c)))

    /* ---------- Gezegen (hub) BÜYÜKLÜĞÜ = 0.5·katılımcı + 0.5·fon büyüklüğü ----------
     * Otoriter resmî veri: katılımcı sayısı (EGM companyStats) + toplam fon
     * büyüklüğü (TEFAS fundsByInsurer). Farklı ölçekler → her metrik KENDİ
     * maksimumuna normalize edilip [0,1] harmanlanır. Resmî verisi olmayan firma
     * (ör. qnb-sigorta) taban boyutta kalır; hiç resmî veri yoksa kampanya sayısına döner. */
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
      if (!hasOfficialSize) return count / maxCount // resmî veri yok → kampanya sayısı
      const pNorm = (participantsBySlug.get(slug) ?? 0) / maxParticipants
      const fNorm = (fundSizeBySlug.get(slug) ?? 0) / maxFundSize
      return clamp(0.5 * pNorm + 0.5 * fNorm, 0, 1)
    }

    // Sosyal nabız PING halkaları için: pencere içi (WINDOW_DAYS) gönderi normalize.
    const maxRecent = Math.max(1, ...recentPostBySlug.values())

    const hubs = insurers.map((ins, idx) => {
      const sm = sizeMetricOf(ins.slug, ins.count) // büyüklük metriği [0,1]
      const recent = recentPostBySlug.get(ins.slug) ?? 0 // pencere içi gönderi sayısı
      return {
        idx,
        name: ins.insurer,
        slug: ins.slug,
        count: ins.count, // tüm kampanya sayısı (etiket/tooltip)
        totalPosts: totalPostBySlug.get(ins.slug) ?? 0,
        // Tooltip alt-satırları: tür + gönderi-teması dağılımı (gerçek sayımlar).
        typeDist: typeDistLine(campaignsBySlug.get(ins.slug) ?? []),
        postDist: postDistLine(postsBySlug.get(ins.slug) ?? []),
        brand: brandLabel(ins.slug, ins.insurer),
        // Çap (dünya-birimi) = 0.5·katılımcı + 0.5·fon büyüklüğü; geniş aralık +
        // az sıkıştırma (gamma) ⇒ şirketler arası fark dairesel olarak belirgin.
        size: lerp(BODY_MIN, BODY_MAX, Math.pow(sm, BODY_GAMMA)),
        // Opaklık = büyüklük (büyük firma daha dolu daire). Sosyal nabız artık HALKA.
        bodyOpacity: lerp(BODY_OPACITY.min, BODY_OPACITY.max, sm),
        recent,
        pulse: clamp(recent / maxRecent, 0, 1), // ping halka sayısı/şiddeti
        pos: fibonacciPoint(idx, insurers.length, SPHERE_R),
      }
    })
    const hubBySlug = new Map(hubs.map((h) => [h.slug, h]))

    const sats = activeCampaigns
      .map((c, idx) => {
        const hub = hubBySlug.get(c.insurerSlug)
        if (!hub) return null
        const reward = rewardAmount(c)
        const offset = clusterOffset(idx, SAT_SPREAD)
        return {
          name: c.name || c.title || 'Kampanya',
          insurer: c.insurer,
          category: c.category,
          type: c.type,
          reward,
          startDate: c.startDate,
          endDate: c.endDate,
          hub,
          // Boyut: ödüle göre (ödülsüzler de görünür kalsın diye taban)
          size: lerp(1.4, 4.6, Math.sqrt(Math.max(1, reward) / maxReward)),
          pos: new Vector3(
            hub.pos.x + offset.x,
            hub.pos.y + offset.y,
            hub.pos.z + offset.z,
          ),
        }
      })
      .filter(Boolean)

    /* ---------- Renderer / sahne / kamera ---------- */
    let width = wrap.clientWidth || 1000
    let height = wrap.clientHeight || 640

    const renderer = new WebGLRenderer({ alpha: true, antialias: true })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.setSize(width, height, false)
    renderer.setClearColor(0x000000, 0)
    const canvas = renderer.domElement
    canvas.className = 'cosmos__canvas'
    wrap.appendChild(canvas)

    const scene = new Scene()
    scene.fog = new FogExp2(new Color(COLORS.fog).getHex(), 0.006)

    const camera = new PerspectiveCamera(CAMERA_FOV, width / height, 0.1, 400)
    camera.position.set(0, 0, CAMERA_Z)

    const graph = new Group()
    scene.add(graph)

    /* ---------- Hub gezegenleri — SINIRLARI BELLİ DOLU DAİRE ----------
     * NORMAL blend (additive değil) ⇒ ışık hüzmesi/glow değil, net daire. Doku:
     * küresel gölgeli daire + tanımlı parlak rim (kenar belli). Opaklık = büyüklük. */
    const hubTexture = makePlanetTexture()
    const hubSprites = hubs.map((h) => {
      const mat = new SpriteMaterial({
        map: hubTexture,
        color: new Color(COLORS.accent),
        transparent: true,
        opacity: h.bodyOpacity,
        depthWrite: false,
        blending: NormalBlending,
      })
      const sprite = new Sprite(mat)
      sprite.position.copy(h.pos)
      const s = h.size
      sprite.scale.set(s, s, 1)
      sprite.renderOrder = 2
      sprite.userData = { kind: 'hub', node: h, baseScale: s }
      graph.add(sprite)
      return sprite
    })

    /* ---------- Sosyal nabız PING halkaları (firma başına, pencere içi gönderi) ----
     * Gönderi sayısı arttıkça daha çok (1–MAX_RINGS) + daha güçlü genişleyen halka.
     * Genişler + söner, kademeli (offset) ⇒ sürekli görünür titreşim. camgöbeği
     * additive (gezegen lila daireden ayrı sinyal). Gönderisiz firma → halka yok. */
    const ringTexture = makeRingTexture()
    const ringColor = new Color(COLORS.accent2)
    const ringSprites = []
    hubs.forEach((h) => {
      if (h.recent <= 0) return
      const count = clamp(1 + Math.round(h.pulse * (MAX_RINGS - 1)), 1, MAX_RINGS)
      for (let i = 0; i < count; i++) {
        const mat = new SpriteMaterial({
          map: ringTexture,
          color: ringColor,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: AdditiveBlending,
        })
        const sprite = new Sprite(mat)
        sprite.position.copy(h.pos)
        sprite.renderOrder = 1
        graph.add(sprite)
        ringSprites.push({
          mat,
          sprite,
          baseDiam: h.size,
          offset: i / count,
          strength: 0.5 + 0.5 * h.pulse,
        })
      }
    })
    /* Halkaları sahne zamanına göre günceller: genişle (RING_START→END) + söner
     * (1→0). reduced-motion'da döngü dönmez → elapsed≈0, halkalar offset'lerinde
     * statik (sayı yine görünür, hareket yok). */
    const updateRings = (elapsed) => {
      for (const r of ringSprites) {
        let phase = (elapsed * PULSE_SPEED + r.offset) % 1
        if (phase < 0) phase += 1
        const scale = r.baseDiam * lerp(RING_START, RING_END, phase)
        r.sprite.scale.set(scale, scale, 1)
        r.mat.opacity = (1 - phase) * RING_PEAK * r.strength
      }
    }

    /* ---------- Uydu noktaları (Points: renk+boyut per-vertex) ---------- */
    const satGeo = new BufferGeometry()
    const satPos = new Float32Array(sats.length * 3)
    const satCol = new Float32Array(sats.length * 3)
    const satSize = new Float32Array(sats.length)
    const _c = new Color()
    sats.forEach((s, i) => {
      satPos[i * 3] = s.pos.x
      satPos[i * 3 + 1] = s.pos.y
      satPos[i * 3 + 2] = s.pos.z
      _c.set(CAT_COLOR[s.category] || COLORS.accent)
      satCol[i * 3] = _c.r
      satCol[i * 3 + 1] = _c.g
      satCol[i * 3 + 2] = _c.b
      satSize[i] = s.size
    })
    satGeo.setAttribute('position', new BufferAttribute(satPos, 3))
    satGeo.setAttribute('aColor', new BufferAttribute(satCol, 3))
    satGeo.setAttribute('aSize', new BufferAttribute(satSize, 1))
    const satHot = new Float32Array(sats.length) // hover vurgu çarpanı
    satGeo.setAttribute('aHot', new BufferAttribute(satHot, 1))

    const satTexture = makeDiscTexture()
    const satMat = new ShaderMaterial({
      uniforms: {
        uTex: { value: satTexture },
        uScale: { value: height * renderer.getPixelRatio() * 0.5 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aHot;
        varying vec3 vColor;
        varying float vHot;
        uniform float uScale;
        void main() {
          vColor = aColor;
          vHot = aHot;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float sz = aSize * (1.0 + aHot * 1.4);
          gl_PointSize = sz * (uScale / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vColor;
        varying float vHot;
        void main() {
          float a = texture2D(uTex, gl_PointCoord).a;
          vec3 col = mix(vColor, vec3(1.0), vHot * 0.5);
          gl_FragColor = vec4(col, a * (0.85 + vHot * 0.15));
        }
      `,
    })
    const satPoints = new Points(satGeo, satMat)
    satPoints.userData = { kind: 'sats' }
    satPoints.renderOrder = 3 // uydular gezegen dairelerinin ÜSTÜnde (hep görünür)
    graph.add(satPoints)

    /* ---------- Bağlantı çizgileri (hub→uydu, aurora) ---------- */
    const linePos = new Float32Array(sats.length * 2 * 3)
    const lineCol = new Float32Array(sats.length * 2 * 3)
    const hubColor = new Color(COLORS.accent)
    sats.forEach((s, i) => {
      const o = i * 6
      linePos[o] = s.hub.pos.x
      linePos[o + 1] = s.hub.pos.y
      linePos[o + 2] = s.hub.pos.z
      linePos[o + 3] = s.pos.x
      linePos[o + 4] = s.pos.y
      linePos[o + 5] = s.pos.z
      // Hub ucu daha parlak, uydu ucu kategoriye solar (aurora geçişi)
      lineCol[o] = hubColor.r * 0.5
      lineCol[o + 1] = hubColor.g * 0.5
      lineCol[o + 2] = hubColor.b * 0.5
      _c.set(CAT_COLOR[s.category] || COLORS.accent)
      lineCol[o + 3] = _c.r * 0.22
      lineCol[o + 4] = _c.g * 0.22
      lineCol[o + 5] = _c.b * 0.22
    })
    const lineGeo = new BufferGeometry()
    lineGeo.setAttribute('position', new Float32BufferAttribute(linePos, 3))
    lineGeo.setAttribute('color', new Float32BufferAttribute(lineCol, 3))
    const lineMat = new LineBasicMaterial({
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexColors: true,
    })
    const lines = new LineSegments(lineGeo, lineMat)
    lines.renderOrder = 0 // bağlantı çizgileri en altta
    graph.add(lines)

    /* ---------- Etkileşim durumu ---------- */
    const raycaster = new Raycaster()
    raycaster.params.Points = { threshold: SAT_HOVER_THRESHOLD }
    const pointer = new Vector2()
    const parallax = new Vector2() // hedef paralaks (kamera ofseti)
    const parallaxNow = new Vector2()

    let dragging = false
    let lastX = 0
    let lastY = 0
    let dragVelX = 0
    let dragVelY = 0
    let didDrag = false
    const rot = { x: -0.18, y: 0 } // grup yönelimi (drag + auto)
    let hotHub = -1
    let hotSat = -1
    // Herhangi bir düğüm (hub VEYA uydu) üzerindeyken oto-dönüş + drift + paralaks
    // DURUR (kullanıcı yıldızı/kampanyayı inceleyebilsin); hiçbir düğüm yokken sürer.
    let nodeHovered = false

    /* Projeksiyon: 3D hub → 2D ekran (marka etiketi overlay konumu) */
    const projV = new Vector3()
    function syncLabels() {
      const next = hubs.map((hub, i) => {
        projV.copy(hub.pos).applyMatrix4(graph.matrixWorld)
        const depth = camera.position.distanceTo(projV)
        projV.project(camera)
        const visible = projV.z < 1
        return {
          id: hub.slug,
          text: hub.brand,
          x: (projV.x * 0.5 + 0.5) * width,
          y: (-projV.y * 0.5 + 0.5) * height,
          depth,
          visible,
          hot: i === hotHub,
        }
      })
      setLabels(next)
    }

    /* ---------- Pointer / hover / tıklama ---------- */
    function updatePointer(e) {
      const rect = wrap.getBoundingClientRect()
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      parallax.set(pointer.x, pointer.y)
    }

    function hitTest() {
      raycaster.setFromCamera(pointer, camera)
      // UYDULAR ÖNCE (sıkı eşik): bir kampanyanın TAM üstündeyken o uydu seçilsin.
      // Hub sprite'ı büyük olduğundan, hub önce kontrol edilseydi uyduları kapatıp
      // hover'larını yutardı → uydu bilgisi hiç görünmezdi. Uydu yoksa hub'a düşer
      // (hub yine her yerinden hover/tıklanabilir kalır).
      const satHits = raycaster.intersectObject(satPoints, false)
      if (satHits.length > 0) {
        const i = satHits[0].index
        return { kind: 'sat', node: sats[i], idx: i }
      }
      const hubHits = raycaster.intersectObjects(hubSprites, false)
      if (hubHits.length > 0) {
        const h = hubHits[0].object.userData.node
        return { kind: 'hub', node: h, idx: h.idx }
      }
      return null
    }

    /* Hub tooltip alt satırını DAKTİLO eder (karakter karakter). reduced-motion'da
     * tam metni anında yazar. Tek setTimeout zinciri — kare-başına state çalkantısı
     * yok; her hover başında sıfırdan başlar, leave/unmount'ta clearTyper iptal eder. */
    function typeSub(full) {
      clearTyper()
      if (reduced || full.length === 0) {
        setTip((t) => (t ? { ...t, typed: full } : t))
        return
      }
      setTip((t) => (t ? { ...t, typed: '' } : t))
      let i = 0
      const step = () => {
        i += 1
        const slice = full.slice(0, i)
        setTip((t) => (t ? { ...t, typed: slice } : t))
        if (i < full.length) typeTimerRef.current = setTimeout(step, TYPE_MS)
        else typeTimerRef.current = 0
      }
      typeTimerRef.current = setTimeout(step, TYPE_MS)
    }

    function applyHover(hit, clientX, clientY) {
      const nextHub = hit?.kind === 'hub' ? hit.idx : -1
      const nextSat = hit?.kind === 'sat' ? hit.idx : -1
      let changed = false
      if (nextSat !== hotSat) {
        if (hotSat >= 0) satHot[hotSat] = 0
        if (nextSat >= 0) satHot[nextSat] = 1
        satGeo.attributes.aHot.needsUpdate = true
        hotSat = nextSat
        changed = true
      }
      const hubChanged = nextHub !== hotHub
      if (hubChanged) {
        hotHub = nextHub
        changed = true
      }
      // Hub VEYA uydu üzerindeyken oto-dönüş + atalet drifti + paralaks DURUR
      // (drag çalışır); hiçbir düğüm yokken sürer.
      nodeHovered = nextHub >= 0 || nextSat >= 0
      // reduced-motion: döngü dönmüyor → vurgu değişince tek kare yenile
      if (changed && reduced) render()
      canvas.style.cursor =
        onSelectInsurer && (hit?.kind === 'hub' || hit?.kind === 'sat')
          ? 'pointer'
          : 'default'

      // Düğüm yoksa: tooltip + daktilo kesin temizlenir (sahte/eski balon kalmasın).
      if (!hit) {
        clearTyper()
        setTip(null)
        return
      }
      const rect = wrap.getBoundingClientRect()
      const n = hit.node
      const isHub = hit.kind === 'hub'
      // Hub: firma adı + TOPLAM kampanya · TOPLAM gönderi, ardından tür ve
      // gönderi-teması dağılımı (her biri ayrı satır; gönderi yoksa o satır atlanır).
      let sub
      if (isHub) {
        sub = [
          `${n.count} kampanya · ${n.totalPosts} gönderi`,
          n.typeDist,
          n.postDist,
        ]
          .filter(Boolean)
          .join('\n')
      } else {
        // Uydu (kampanya): firma·kategori, tür·ödül, ve varsa kalan gün.
        const meta = [
          n.type && TYPE_LABELS[n.type] ? TYPE_LABELS[n.type] : null,
          n.reward > 0 ? formatTRY(n.reward) : null,
        ]
          .filter(Boolean)
          .join(' · ')
        let dateLine = null
        if (n.endDate) {
          const dl = daysLeft({ endDate: n.endDate }, now)
          if (dl >= 0) dateLine = dl === 0 ? 'Bugün son gün' : `${dl} gün kaldı`
        }
        sub = [
          `${n.insurer} · ${CATEGORY_LABELS[n.category] ?? ''}`,
          meta || null,
          dateLine,
        ]
          .filter(Boolean)
          .join('\n')
      }
      // Daktilo YALNIZ hub için, ve yalnız YENİ bir hub'a girince baştan başlar.
      // Aynı hub içinde işaretçi gezinirken süren yazımı bozma (typed korunur).
      const animate = isHub && hubChanged
      const tone = isHub ? 'hub' : n.category
      const base = { x: clientX - rect.left, y: clientY - rect.top, title: n.name, sub, tone }
      if (animate) {
        setTip({ ...base, typed: '' })
        typeSub(sub)
      } else if (isHub) {
        // Aynı hub: konum güncellenir, süren daktilo ilerlemesi (typed) korunur.
        setTip((t) => ({ ...base, typed: t?.typed ?? sub }))
      } else {
        // Uydu: daktilo yok → tam metin anında.
        clearTyper()
        setTip({ ...base, typed: sub })
      }
    }

    function onPointerMove(e) {
      updatePointer(e)
      if (dragging) {
        const dx = e.clientX - lastX
        const dy = e.clientY - lastY
        lastX = e.clientX
        lastY = e.clientY
        if (Math.abs(dx) + Math.abs(dy) > 2) didDrag = true
        rot.y += dx * 0.006
        rot.x += dy * 0.006
        rot.x = clamp(rot.x, -1.1, 1.1)
        dragVelX = dx * 0.006
        dragVelY = dy * 0.006
        nodeHovered = false // drag sırasında oto-dönüş duraklatması kalksın
        clearTyper()
        setTip(null)
        return
      }
      const hit = hitTest()
      applyHover(hit, e.clientX, e.clientY)
    }

    function onPointerLeave() {
      parallax.set(0, 0)
      const had = hotSat >= 0 || hotHub >= 0
      if (hotSat >= 0) {
        satHot[hotSat] = 0
        satGeo.attributes.aHot.needsUpdate = true
        hotSat = -1
      }
      hotHub = -1
      nodeHovered = false // oto-dönüş + paralaks yeniden başlar
      clearTyper() // daktilo zincirini iptal et
      setTip(null) // tuvalden çıkışta hiçbir balon kalmaz
      canvas.style.cursor = 'default'
      if (had && reduced) render()
    }

    function onPointerDown(e) {
      dragging = true
      didDrag = false
      lastX = e.clientX
      lastY = e.clientY
      canvas.style.cursor = 'grabbing'
    }

    function onPointerUp(e) {
      const wasDragging = dragging
      dragging = false
      if (!wasDragging) return
      if (!didDrag) {
        // Tıklama (sürükleme değil): hub → firma seçimi; uydu → kampanyanın firması.
        updatePointer(e)
        const hit = hitTest()
        if (onSelectInsurer && hit?.kind === 'hub') onSelectInsurer(hit.node.name)
        else if (onSelectInsurer && hit?.kind === 'sat') onSelectInsurer(hit.node.insurer)
        applyHover(hit, e.clientX, e.clientY)
      } else {
        canvas.style.cursor = 'default'
      }
    }

    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)
    canvas.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointerup', onPointerUp)

    /* ---------- RAF döngüsü ---------- */
    let raf = 0
    let running = true
    const startTime = performance.now() // ping halkalarının sahne zamanı

    const render = () => {
      // Düğüm üzerinde duraklat: oto-dönüş + atalet drifti DURUR (sahneyi sabit
      // tutar ki kullanıcı yıldızı/kampanyayı inceleyebilsin); drag yine de döndürebilir.
      if (!reduced && !dragging && !nodeHovered) {
        // Drag bırakıldıktan sonra atalet driftiyle yavaşça oto-dönüşe geç
        dragVelX *= 0.9
        dragVelY *= 0.9
        rot.y += dragVelX + AUTO_ROTATE_SPEED // nazik oto-dönüş + atalet
        rot.x = clamp(rot.x + dragVelY, -1.1, 1.1)
      }
      graph.rotation.y = rot.y
      graph.rotation.x = rot.x

      // İşaretçi paralaksı — kamerayı nazikçe kaydır. Düğüm üzerindeyken paralaks da
      // donar (hedefi merkeze çekerek mevcut konumda yumuşakça sabitlenir).
      if (!nodeHovered) parallaxNow.lerp(parallax, 0.06)
      camera.position.x = parallaxNow.x * 6
      camera.position.y = parallaxNow.y * 6
      camera.lookAt(0, 0, 0)

      updateRings((performance.now() - startTime) / 1000) // sosyal nabız pingleri
      graph.updateMatrixWorld()
      renderer.render(scene, camera)
      syncLabels()
    }

    const loop = () => {
      if (!running) return
      render()
      raf = requestAnimationFrame(loop)
    }

    function start() {
      if (running) return
      running = true
      loop()
    }
    function stop() {
      running = false
      if (raf) cancelAnimationFrame(raf)
      raf = 0
    }

    // İlk kare(ler): reduced ise tek statik render, değilse döngü
    if (reduced) {
      running = false
      render()
    } else {
      loop()
    }

    /* ---------- Resize ---------- */
    const ro = new ResizeObserver(() => {
      width = wrap.clientWidth || width
      height = wrap.clientHeight || height
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      satMat.uniforms.uScale.value = height * renderer.getPixelRatio() * 0.5
      if (reduced) render()
    })
    ro.observe(wrap)

    /* ---------- Görünürlük: gizliyse duraklat ---------- */
    const onVis = () => {
      if (reduced) return
      if (document.hidden) stop()
      else start()
    }
    document.addEventListener('visibilitychange', onVis)

    /* ---------- Tam temizlik (dispose) ---------- */
    return () => {
      stop()
      clearTyper() // daktilo timer'ını süpür (unmount güvenliği)
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)

      hubSprites.forEach((s) => s.material.dispose())
      hubTexture.dispose()
      ringSprites.forEach((r) => r.mat.dispose())
      ringTexture.dispose()
      satGeo.dispose()
      satMat.dispose()
      satTexture.dispose()
      lineGeo.dispose()
      lineMat.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas)
    }
  }, [campaigns, reduced, onSelectInsurer])

  if (campaigns.length === 0) return null

  return (
    <div className="cosmos" ref={wrapRef} aria-hidden="true">
      <div className="cosmos__labels">
        {labels.map((l) =>
          l.visible ? (
            <span
              key={l.id}
              className={`cosmos__label${l.hot ? ' is-hot' : ''}`}
              style={{
                left: `${l.x}px`,
                top: `${l.y}px`,
                opacity: depthOpacity(l.depth),
                fontSize: `${depthFontSize(l.depth)}px`,
              }}
            >
              {l.text}
            </span>
          ) : null,
        )}
      </div>
      {tip && (
        <div
          className="cosmos__tip"
          data-tone={tip.tone}
          style={{ left: `${tip.x}px`, top: `${tip.y}px` }}
        >
          <span className="cosmos__tip-title">{tip.title}</span>
          <span className="cosmos__tip-sub mono">
            {tip.typed}
            {tip.tone === 'hub' && tip.typed.length < tip.sub.length ? (
              <span className="cosmos__tip-caret" aria-hidden="true" />
            ) : null}
          </span>
        </div>
      )}
    </div>
  )
}

/* ============================================================
   Saf yardımcılar (modül düzeyi — yeniden oluşturulmaz)
   ============================================================ */

/**
 * Hub etiketi için kısa marka adı. Önce insurers.js `short` alanı (slug ile);
 * yoksa tam adın İLK SÖZCÜĞÜ (örn. "Garanti Hayat ve Emeklilik" → "Garanti").
 */
function brandLabel(slug, name) {
  const short = BRAND_BY_SLUG.get(slug)
  if (short) return short
  return String(name).trim().split(/\s+/)[0]
}

/** Gönderileri firma slug'ına göre sayar → Map(slug → adet). Saf, girdiyi değiştirmez. */
function countBySlug(posts) {
  const map = new Map()
  for (const p of posts) {
    if (!p.slug) continue
    map.set(p.slug, (map.get(p.slug) ?? 0) + 1)
  }
  return map
}

/** Gönderileri firma slug'ına göre gruplar → Map(slug → posts[]). Saf, girdiyi değiştirmez. */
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

/** Kampanyaları insurerSlug'a göre gruplar → Map(slug → campaigns[]). Saf, girdiyi değiştirmez. */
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

/**
 * Bir firmanın kampanyalarının TÜR dağılımını kompakt metne çevirir
 * (ör. "Tür: BES 2 · Hayat 1"). typesOf 'diger'/boş türleri zaten eler ve
 * TYPE_LABELS sırasına göre count DESC değil — burada en çok N türü count'a göre
 * seçeriz. Hiç türlenmiş kampanya yoksa null (satır atlanır).
 * @param {Array} list
 * @returns {string|null}
 */
function typeDistLine(list) {
  const top = [...typesOf(list)]
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id, 'tr'))
    .slice(0, DIST_TOP_N)
  if (top.length === 0) return null
  const parts = top.map((t) => `${TYPE_LABELS[t.id]} ${t.count}`)
  return `Tür: ${parts.join(' · ')}`
}

/**
 * Bir firmanın gönderilerinin TEMA dağılımını kompakt metne çevirir
 * (ör. "Gönderi: fırsat 3 · duyuru 2"). themeFrequency jenerik temaları eler ve
 * count DESC sıralar; ilk N alınır. Tema yoksa null (satır atlanır → gönderisiz
 * firmada zaten boş gelir).
 * @param {Array} posts
 * @returns {string|null}
 */
function postDistLine(posts) {
  if (posts.length === 0) return null
  const top = themeFrequency(posts, DIST_TOP_N)
  if (top.length === 0) return null
  const parts = top.map((t) => `${t.theme} ${t.count}`)
  return `Gönderi: ${parts.join(' · ')}`
}

/** Doğrusal interpolasyon. */
function lerp(a, b, t) {
  return a + (b - a) * t
}

/** Değeri [min,max] aralığına kıs. */
function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

/**
 * Fibonacci küre dağılımı — i. noktayı yarıçapı r olan kürenin yüzeyine eşit
 * aralıklı yerleştirir (hub'lar köşeye kümelenmesin, dengeli 3D yayılsın).
 */
function fibonacciPoint(i, total, r) {
  const golden = Math.PI * (3 - Math.sqrt(5))
  const y = 1 - (i / Math.max(1, total - 1)) * 2 // [1,-1]
  const radius = Math.sqrt(Math.max(0, 1 - y * y))
  const theta = golden * i
  return new Vector3(
    Math.cos(theta) * radius * r,
    y * r,
    Math.sin(theta) * radius * r,
  )
}

/**
 * Uydu bulutu ofseti — hub çevresinde deterministik (idx-tohumlu) dağınık küçük
 * konum (rastgele değil → her render aynı, "honest" yerleşim).
 */
function clusterOffset(idx, spread) {
  const a = Math.sin(idx * 12.9898) * 43758.5453
  const b = Math.sin(idx * 78.233) * 12345.6789
  const c = Math.sin(idx * 39.346) * 24634.6345
  const f = (n) => (n - Math.floor(n)) * 2 - 1 // [-1,1]
  return new Vector3(f(a) * spread, f(b) * spread, f(c) * spread)
}

/** Hub overlay etiketi: uzaktaki marka adı daha soluk (derinlik ipucu). */
function depthOpacity(depth) {
  return clamp(1.15 - (depth - (CAMERA_Z - SPHERE_R)) / (SPHERE_R * 2.6), 0.28, 1)
}

/** Hub overlay etiketi: yakındaki marka adı daha büyük (perspektif ipucu).
 *  Marka adları 2 harften geniş → daha küçük taban (~12-13px). */
function depthFontSize(depth) {
  return clamp(12.5 - (depth - CAMERA_Z) * 0.1, 10, 13.5)
}

/**
 * GEZEGEN dokusu — SINIRLARI BELLİ dolu daire (ışık hüzmesi/glow DEĞİL). Küresel
 * gölge (highlight sola-yukarı) + tanımlı parlak rim (kenar net). Gri tonlu üretilir
 * (renk SpriteMaterial.color=accent ile); NORMAL blend ile net daire. 256px.
 */
function makePlanetTexture() {
  const size = 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const cx = size / 2
  const cy = size / 2
  const R = size * 0.46
  // Dolu daire — keskin kenar (arc clip → anti-aliased sınır).
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, R, 0, Math.PI * 2)
  ctx.closePath()
  ctx.clip()
  const g = ctx.createRadialGradient(size * 0.4, size * 0.37, size * 0.04, cx, cy, R * 1.06)
  g.addColorStop(0.0, 'rgba(255,255,255,1)') // highlight
  g.addColorStop(0.5, 'rgba(224,224,224,1)')
  g.addColorStop(0.85, 'rgba(150,150,150,1)')
  g.addColorStop(1.0, 'rgba(96,96,96,1)') // kenar gölgesi (küresel his)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  ctx.restore()
  // Tanımlı parlak rim — sınır net.
  ctx.beginPath()
  ctx.arc(cx, cy, R - size * 0.008, 0, Math.PI * 2)
  ctx.lineWidth = size * 0.016
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'
  ctx.stroke()
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}

/**
 * İnce halka (annulus) dokusu — sosyal nabız PING halkaları. Beyaz; renk
 * camgöbeği materyalden. Additive ⇒ genişlerken parlak ping. İç + dış şeffaf;
 * halka ~0.88 çapta (sprite kenarına yakın → ölçek = çap çarpanı).
 */
function makeRingTexture() {
  const size = 128
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0.0, 'rgba(255,255,255,0)')
  g.addColorStop(0.36, 'rgba(255,255,255,0)')
  g.addColorStop(0.43, 'rgba(255,255,255,1)') // halka tepe (biraz kalın bant)
  g.addColorStop(0.46, 'rgba(255,255,255,1)')
  g.addColorStop(0.5, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}

/** Yumuşak kenarlı dolu disk dokusu (uydu noktaları için). Yüksek-çöz (128). */
function makeDiscTexture() {
  const size = 128
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  )
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.92)')
  g.addColorStop(0.75, 'rgba(255,255,255,0.25)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}

