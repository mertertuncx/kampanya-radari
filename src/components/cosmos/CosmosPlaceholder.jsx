import { useMemo } from 'react'
import { buildCosmosModel } from './cosmos-model.js'
import { webglSupported } from './webgl-support.js'
import './cosmos-shell.css'

/* 3D kameranın yerleşik çerçevesi (cosmos-scene.js CAM_FOV/CAM_Z_FINAL ve grup
 * eğimiyle aynı) — burada three.js'siz tekrarlanır ki bu dosya eager kalsın. */
const CAM_Z = 120
const HALF_FOV_RAD = (42 / 2) * (Math.PI / 180)
const CQH_PER_UNIT = 50 / (CAM_Z * Math.tan(HALF_FOV_RAD)) // dünya birimi → cqh
const TILT = -0.11 // group.rotation.x
const DEPTH_SPAN = 52 // ≈ küre çapı (2·SPHERE_R)
const NO_CAMPAIGNS = []

/** Dünya noktasını (x,y,z) posterin cqh düzlemine perspektifle izdüşür. */
function project({ x, y, z }) {
  const yr = y * Math.cos(TILT) - z * Math.sin(TILT)
  const zr = y * Math.sin(TILT) + z * Math.cos(TILT)
  const s = CAM_Z / (CAM_Z - zr)
  return { x: x * s * CQH_PER_UNIT, y: yr * s * CQH_PER_UNIT, z: zr, s }
}

const depthOpacity = (z) => Math.min(1, Math.max(0.55, 0.55 + ((z + DEPTH_SPAN / 2) / DEPTH_SPAN) * 0.45))

/** Statik harita düğümleri (WebGL yok) — model kurulamazsa null (yalnız kabuk). */
function posterNodes(campaigns) {
  if (!campaigns.length) return null
  let model
  try {
    model = buildCosmosModel(campaigns, new Date())
  } catch {
    return null // bozuk veri → düğümsüz poster (sayfa etkilenmez)
  }
  const hubs = model.hubs.map((h) => {
    const p = project(h.pos)
    return { key: `h-${h.slug}`, kind: 'hub', ...p, d: h.diam * p.s * CQH_PER_UNIT, h }
  })
  const sats = model.sats.map((s, i) => ({ key: `s-${s.slug}-${i}`, kind: 'sat', ...project(s.pos), color: s.color }))
  return [...sats, ...hubs].sort((a, b) => a.z - b.z) // arkadakiler önce (DOM sırası = derinlik)
}

function PosterNode({ node }) {
  const pos = { '--x': node.x.toFixed(2), '--y': node.y.toFixed(2) }
  if (node.kind === 'sat') {
    return (
      <span className="cosmos__poster-node" style={pos}>
        <span className="cosmos__poster-sat" style={{ '--c': node.color }} />
      </span>
    )
  }
  const { h } = node
  const style = { ...pos, '--d': node.d.toFixed(2), '--o': depthOpacity(node.z).toFixed(2) }
  return (
    <span className="cosmos__poster-node" style={style}>
      <span className="cosmos__poster-orb" style={{ '--a': h.colA, '--b': h.colB }} />
      <span className="cosmos__pill cosmos__pill--static">
        <span className="cosmos__pill-dot" style={{ background: h.accent, boxShadow: `0 0 9px ${h.accent}` }} />
        <span>{h.short}</span>
      </span>
    </span>
  )
}

/** Kategori legend'i (3D görünüm + poster ortak). */
export function CosmosLegend() {
  return (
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
  )
}

/**
 * "Kampanya Evreni" statik posteri — 3D tuvalle AYNI ölçü (CLS yok). İki rol:
 *  1) yükleniyor (Suspense fallback): ambient hâle + yıldız tozu + nefes alan
 *     tek yörünge; etkileşim ipucu YOK.
 *  2) WebGL yok / 3D başarısız (`unavailable`, verilmezse WebGL yoklamasından):
 *     `campaigns` verilirse sigortacı küreleri + uydular + marka etiketleriyle
 *     statik harita (3D'nin yerleşik kamera açısından) + dürüst not.
 * DEKORATİF (aria-hidden) — erişilebilir sigortacı seçimi CoverageNetwork'te.
 * three.js İÇERMEZ → eager import güvenli.
 *
 * @param {{ campaigns?: Array, unavailable?: boolean }} props
 */
export default function CosmosPlaceholder({ campaigns = NO_CAMPAIGNS, unavailable }) {
  const isStatic = unavailable ?? !webglSupported()
  const nodes = useMemo(() => (isStatic ? posterNodes(campaigns) : null), [isStatic, campaigns])
  return (
    <div className="cosmos cosmos--poster" aria-hidden="true" data-state={isStatic ? 'static' : 'loading'}>
      {nodes ? (
        <div className="cosmos__poster-map">
          {nodes.map((n) => (
            <PosterNode key={n.key} node={n} />
          ))}
        </div>
      ) : (
        <span className="cosmos__poster-orbit" />
      )}
      <CosmosLegend />
      {isStatic && <span className="cosmos__poster-note">3B görünüm bu cihazda kapalı · statik harita</span>}
    </div>
  )
}
