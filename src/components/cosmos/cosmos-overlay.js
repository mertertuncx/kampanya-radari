/* ============================================================
   Kampanya Evreni — HTML/SVG overlay (imperatif; .cosmos kökü altında):
   hub pill etiketleri, hover bağlayıcı çizgisi, cam tooltip + daktilo.
   Kare başına yazımlar YALNIZ değer değişince yapılır (stil/öznitelik
   önbelleği) — hover yolunda innerHTML yok, gereksiz stil yazımı yok.
   ============================================================ */

import { daysLeft } from '../../lib/campaigns.js'
import { COLORS, clamp } from './cosmos-model.js'
import { hitKey } from './cosmos-pick.js'
import { hubTipHTML, satTipHTML, hubTypeText, satTypeText } from './cosmos-tooltip.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const TYPE_MS = 38 // daktilo hızı (ms/karakter)
const TIP_EDGE_PX = 8 // tooltip ↔ tuval kenarı payı
const TIP_GAP_PX = 14 // düğüm kenarı ↔ tooltip boşluğu
/** CTA bandının bir gezegen diskine (atmosfer hâlesi dahil) bu kadar az değmesi
 *  örtme sayılmaz — hâlenin dış pikselleri dokunulabilir gezegen değildir. */
const BAND_GRAZE_PX = 2
/** Dokunmatik CTA metni — kartta YALNIZ bu satır dokunulabilir (gövde geçirgen). */
const TOUCH_CTA_TEXT = 'Kampanyalarına in →'
/** CTA satırının sınıfı (etkileşim katmanı tıklamayı bununla tanır). */
export const TIP_CTA_CLASS = 'cosmos__tip-cta'
const TIP_CTA_CLASS_SELECTOR = `.${TIP_CTA_CLASS}`
/** Bağlayıcı çizgi rengi tek kaynaktan (COLORS.accent2) — CSS rgba için sRGB. */
const A2_RGB = hexToRgbTriplet(COLORS.accent2)

function hexToRgbTriplet(hex) {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',')
}

/** Değer değişmediyse dokunma (layout/style invalidation yok). */
function writeAttr(el, cache, name, value) {
  if (cache[name] === value) return
  cache[name] = value
  el.setAttribute(name, value)
}

function writeStyle(el, cache, prop, value) {
  if (cache[prop] === value) return
  cache[prop] = value
  el.style[prop] = value
}

/** Overlay kabı + bağlayıcı SVG + tooltip elemanı. */
export function createOverlay({ coarse }) {
  const labelsEl = document.createElement('div')
  labelsEl.className = 'cosmos__labels'
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('class', 'cosmos__connector')
  labelsEl.appendChild(svg)
  const tipEl = document.createElement('div')
  tipEl.className = 'cosmos__tip'
  tipEl.setAttribute('data-show', '0')
  // Dokunmatik: kart GÖVDESİ dokunuş-geçirgen (altındaki gezegene dokunulabilir),
  // yalnız CTA satırı seçer; kart tuvalin üst/alt kenarına yaslanır.
  // Masaüstünde tümüyle imleç-geçirgen (hover-through). CSS .is-touch.
  if (coarse) tipEl.classList.add('is-touch')
  return { labelsEl, tipEl, connector: createConnector(svg) }
}

/** Hover düğümü → tooltip bağlayıcısı: kalıcı <line>+<circle>, öznitelikleri yalnız değişince. */
function createConnector(svg) {
  const line = document.createElementNS(SVG_NS, 'line')
  line.setAttribute('stroke-width', '1')
  line.setAttribute('stroke-dasharray', '2 3')
  const ring = document.createElementNS(SVG_NS, 'circle')
  ring.setAttribute('r', '3.4')
  ring.setAttribute('fill', 'none')
  ring.setAttribute('stroke-width', '1.4')
  const lineCache = {}
  const ringCache = {}
  return {
    update(sx, sy, tx, ty, alpha) {
      if (!line.parentNode) svg.append(line, ring)
      const x1 = sx.toFixed(1)
      const y1 = sy.toFixed(1)
      writeAttr(line, lineCache, 'x1', x1)
      writeAttr(line, lineCache, 'y1', y1)
      writeAttr(line, lineCache, 'x2', tx.toFixed(1))
      writeAttr(line, lineCache, 'y2', ty.toFixed(1))
      writeAttr(line, lineCache, 'stroke', `rgba(${A2_RGB},${(0.5 * alpha).toFixed(2)})`)
      writeAttr(ring, ringCache, 'cx', x1)
      writeAttr(ring, ringCache, 'cy', y1)
      writeAttr(ring, ringCache, 'stroke', `rgba(${A2_RGB},${alpha.toFixed(2)})`)
    },
    clear() {
      if (!line.parentNode) return
      line.remove()
      ring.remove()
    },
  }
}

/**
 * Hub marka pill'leri. Olaylar çağırana devredilir (etkileşim durumu orada).
 * @param {HTMLElement} labelsEl
 * @param {Array} hubRefs
 * @param {{ onEnter:(r:object)=>void, onLeave:(r:object)=>void, onTap:(r:object)=>void }} on
 */
export function createPills(labelsEl, hubRefs, on) {
  return hubRefs.map((r) => {
    const el = document.createElement('div')
    el.className = 'cosmos__pill'
    const dot = document.createElement('span')
    dot.className = 'cosmos__pill-dot'
    dot.style.background = r.h.accent
    dot.style.boxShadow = `0 0 9px ${r.h.accent}`
    const name = document.createElement('span')
    name.textContent = String(r.h.short ?? '')
    el.append(dot, name)
    el.addEventListener('pointerenter', () => on.onEnter(r))
    el.addEventListener('pointerleave', () => on.onLeave(r))
    el.addEventListener('click', (e) => {
      e.stopPropagation()
      on.onTap(r)
    })
    labelsEl.appendChild(el)
    return { el, r, cache: {}, hot: false }
  })
}

/** Pill'in projeksiyon stilini yaz (yalnız değişen değerler). */
export function writePill(pill, transform, opacity, zIndex, hot) {
  writeStyle(pill.el, pill.cache, 'transform', transform)
  writeStyle(pill.el, pill.cache, 'opacity', opacity)
  writeStyle(pill.el, pill.cache, 'zIndex', zIndex)
  if (pill.hot !== hot) {
    pill.hot = hot
    pill.el.classList.toggle('is-hot', hot)
  }
}

/**
 * Daktilo (alt-metin karakter karakter); reduced-motion'da anında doldurur.
 * Kalan metin görünmez "hayalet" olarak baştan yerleşir → kart daha ilk anda
 * NİHAİ ölçüsündedir (konumlama/kenar kırpma eski, boş satırlı ölçüyle yapılmaz).
 */
function createTyper(reduced) {
  let timer = 0
  const clear = () => {
    if (!timer) return
    clearInterval(timer)
    timer = 0
  }
  const type = (el, text) => {
    clear()
    if (!el) return
    if (reduced) {
      el.textContent = text
      return
    }
    const typed = document.createTextNode('')
    const caret = document.createElement('span')
    caret.className = 'cosmos__tip-caret'
    caret.setAttribute('aria-hidden', 'true')
    const ghost = document.createElement('span')
    ghost.className = 'cosmos__tip-ghost'
    ghost.setAttribute('aria-hidden', 'true')
    ghost.textContent = text
    el.replaceChildren(typed, caret, ghost)
    let i = 0
    timer = setInterval(() => {
      if (i >= text.length) {
        clear()
        caret.remove()
        ghost.remove()
        return
      }
      typed.appendData(text[i])
      i += 1
      ghost.textContent = text.slice(i)
    }, TYPE_MS)
  }
  return { type, clear }
}

/** Tooltip içeriğini hover düğümünden kur (içerik yalnız düğüm değişince yenilenir).
 *  Dokunmatikte daktilo satırı ("tıkla → …") yerine CTA satırı eklenir. */
function renderTipContent(tipEl, hit, typer, coarse) {
  const isHub = hit.kind === 'hub'
  if (isHub) {
    tipEl.dataset.tone = 'hub'
    tipEl.innerHTML = hubTipHTML(hit.ref.h)
  } else {
    // Kalan gün HOVER ANINDA hesaplanır (mount anında donmuş "now" değil).
    const dl = hit.sat.endDate ? daysLeft({ endDate: hit.sat.endDate }, new Date()) : null
    tipEl.dataset.tone = hit.sat.category || 'sat'
    tipEl.innerHTML = satTipHTML(hit.sat, dl)
  }
  if (coarse) {
    const cta = document.createElement('div')
    cta.className = TIP_CTA_CLASS
    cta.textContent = TOUCH_CTA_TEXT
    tipEl.appendChild(cta)
    return
  }
  const typedText = isHub ? hubTypeText(hit.ref.h) : satTypeText(hit.sat)
  typer.type(tipEl.querySelector('.cosmos__tip-typed'), typedText)
}

/**
 * Masaüstü: kartı düğümün YANINA koy (düğüm yarıçapı + boşluk + kart yarı
 * genişliği kadar öteye; sağa sığmazsa sola, hiçbir yana sığmazsa üst/alta) →
 * kart anlattığı gezegeni, etiketini ve bağlayıcıyı örtmez.
 * @param {{sx:number, sy:number, r:number, tipW:number, tipH:number, w:number, h:number}} g
 * @returns {{ tx:number, ty:number }} kart merkezi
 */
export function placeBeside({ sx, sy, r, tipW, tipH, w, h }) {
  const halfW = tipW / 2
  const halfH = tipH / 2
  const reachX = r + TIP_GAP_PX + halfW
  const fitsRight = sx + reachX + halfW <= w - TIP_EDGE_PX
  const fitsLeft = sx - reachX - halfW >= TIP_EDGE_PX
  if (fitsRight || fitsLeft) {
    return {
      tx: fitsRight ? sx + reachX : sx - reachX,
      ty: clamp(sy, halfH + TIP_EDGE_PX, h - halfH - TIP_EDGE_PX),
    }
  }
  const reachY = r + TIP_GAP_PX + halfH
  const fitsAbove = sy - reachY - halfH >= TIP_EDGE_PX
  return {
    tx: clamp(sx, halfW + TIP_EDGE_PX, w - halfW - TIP_EDGE_PX),
    ty: clamp(fitsAbove ? sy - reachY : sy + reachY, halfH + TIP_EDGE_PX, h - halfH - TIP_EDGE_PX),
  }
}

/**
 * Daire (merkez x,y; yarıçap r) dikdörtgene ne kadar giriyor (px; 0 = örtüşme
 * yok). Merkez dikdörtgenin İÇİNDEyse r + en yakın kenara uzaklık → "daha çok
 * örten" yerleşim sürekli bir ölçüyle ayırt edilir.
 * @param {{left:number, right:number, top:number, bottom:number}} rect
 * @returns {number}
 */
export function discOverlap(rect, x, y, r) {
  const nx = clamp(x, rect.left, rect.right)
  const ny = clamp(y, rect.top, rect.bottom)
  const d = Math.hypot(nx - x, ny - y)
  if (d > 0) return Math.max(0, r - d)
  return r + Math.min(x - rect.left, rect.right - x, y - rect.top, rect.bottom - y)
}

/** Kenara yaslı kartın dikdörtgeni (side: 'top' | 'bottom'; tx = kart merkezi). */
function dockRect(side, tx, { tipW, tipH, h }) {
  const top = side === 'top' ? TIP_EDGE_PX : h - TIP_EDGE_PX - tipH
  return { left: tx - tipW / 2, right: tx + tipW / 2, top, bottom: top + tipH }
}

/**
 * Bir yaslama adayının maliyeti (sözlük sırasıyla karşılaştırılır):
 * [dokunulan düğümü örter mi, ne kadar örter, CTA bandının örttüğü gezegen
 *  sayısı, bandın toplam örtmesi, tercih edilmeyen kenar mı, düğümden yatay kayma].
 */
function dockCost(side, tx, g) {
  const card = dockRect(side, tx, g)
  const nodeCover = discOverlap(card, g.sx, g.sy, g.r)
  const bandTop = card.top + g.band.top
  const bandRect = { ...card, top: bandTop, bottom: bandTop + g.band.height }
  const hits = g.obstacles
    .map((o) => discOverlap(bandRect, o.x, o.y, o.r))
    .filter((v) => v > BAND_GRAZE_PX)
  return [
    nodeCover > 0 ? 1 : 0,
    nodeCover,
    hits.length,
    hits.reduce((s, v) => s + v, 0),
    side === g.preferSide ? 0 : 1,
    Math.abs(tx - g.txPref),
  ]
}

function compareCost(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return 0
}

/** Kart merkezi için yatay adaylar: düğüme hizalı, iki uç, her engelin iki yanı. */
function txCandidates(g, lo, hi) {
  const halfW = g.tipW / 2
  const beside = g.obstacles.flatMap((o) => [o.x - o.r - halfW - 1, o.x + o.r + halfW + 1])
  return [g.txPref, lo, hi, ...beside].map((x) => clamp(x, lo, hi))
}

/**
 * Dokunmatik: kart tuvalin üst ya da alt kenarına yaslanır. Öncelik sırası:
 *  1) dokunulan düğümü ÖRTMEYEN kenar (ikisi de örterse gezegene uzak olan);
 *  2) CTA bandı ("Kampanyalarına in →", kartın dokunulabilir TEK satırı) başka
 *     hiçbir görünür gezegen diskinin üstüne düşmesin — kenar ve yatay kayma
 *     buna göre seçilir (serbest yerleşim varsa); band altındaki gezegene
 *     dokunmak seçim yerine yanlış firmaya filtreleyemesin;
 *  3) eski tercih (düğüme uzak kenar, düğüme hizalı x).
 * `prev` (önceki karedeki seçim) hâlâ en az en iyi aday kadar temizse KORUNUR →
 * sahne kayarken kart kenarlar arasında titremez.
 * @param {{sx:number, sy:number, r?:number, tipW:number, tipH:number, w:number, h:number,
 *   band?:{top:number, height:number}|null, obstacles?:Array<{x:number,y:number,r:number}>}} geo
 *   band = CTA bandının kart üstünden ofseti + yüksekliği; obstacles = diğer gezegen diskleri
 * @param {{side:'top'|'bottom', tx:number}|null} [prev]
 * @returns {{ tx:number, ty:number, side:'top'|'bottom' }} kart merkezi + kenar
 */
export function placeDocked(geo, prev = null) {
  const { sx, sy, r = 0, tipW, tipH, w, h } = geo
  const lo = tipW / 2 + TIP_EDGE_PX
  const hi = w - tipW / 2 - TIP_EDGE_PX
  const range = lo <= hi ? [lo, hi] : [w / 2, w / 2]
  const topDockBottom = TIP_EDGE_PX + tipH
  const bottomDockTop = h - TIP_EDGE_PX - tipH
  const g = {
    ...geo,
    r,
    band: geo.band ?? { top: 0, height: 0 },
    obstacles: geo.band ? (geo.obstacles ?? []) : [],
    txPref: clamp(sx, range[0], range[1]),
    preferSide: sy - topDockBottom > bottomDockTop - sy ? 'top' : 'bottom',
  }
  const xs = txCandidates(g, range[0], range[1])
  const scored = ['top', 'bottom'].flatMap((side) =>
    xs.map((tx) => ({ side, tx, cost: dockCost(side, tx, g) })),
  )
  const best = scored.reduce((a, b) => (compareCost(b.cost, a.cost) < 0 ? b : a))
  const pick = keepPrev(prev, best, g, range) ?? best
  const halfH = tipH / 2
  return {
    tx: pick.tx,
    ty: pick.side === 'top' ? TIP_EDGE_PX + halfH : h - TIP_EDGE_PX - halfH,
    side: pick.side,
  }
}

/** Maliyetin kesikli özü: [düğümü örter mi, bandın örttüğü gezegen sayısı]. */
const discreteCost = (cost) => [cost[0], cost[2]]

/** Önceki seçim (aynı kart) en iyi aday kadar temizse onu döndürür, yoksa null.
 *  Yalnız kesikli öz kıyaslanır — kayan sürekli ölçüler titremeye yol açmasın. */
function keepPrev(prev, best, g, range) {
  if (!prev) return null
  const tx = clamp(prev.tx, range[0], range[1])
  const cost = dockCost(prev.side, tx, g)
  return compareCost(discreteCost(cost), discreteCost(best.cost)) <= 0 ? { side: prev.side, tx } : null
}

/**
 * Cam tooltip denetleyicisi: içerik, konum (kenar-kırpmasız) ve görünürlük.
 * @param {{ tipEl: HTMLElement, coarse: boolean, reduced: boolean }} opts
 */
export function createTooltip({ tipEl, coarse, reduced }) {
  const typer = createTyper(reduced)
  const styleCache = {}
  let key = null
  let tipW = 0 // tooltip ölçüleri (içerik değişince ölçülür) — kenar kırpılmasını önler
  let tipH = 0
  let band = null // dokunmatik CTA bandının kart içindeki dikey konumu (ölçülür)
  let dock = null // dokunmatik: bu kart için son yaslama seçimi (titreme önleyici)
  let shown = '0'

  const setContent = (hit) => {
    const next = hitKey(hit)
    if (next === key) return
    key = next
    dock = null
    if (!hit) return
    renderTipContent(tipEl, hit, typer, coarse)
    // İçerik NİHAİ ölçüsünde (daktilo hayaleti dahil) → bir kez ölç.
    tipW = tipEl.offsetWidth
    tipH = tipEl.offsetHeight
    band = coarse ? measureBand(tipEl) : null
  }

  /**
   * Kartı yerleştir (düğüm ekran konumu sx,sy; ekran yarıçapı r; tuval w×h;
   * dokunmatikte `obstacles` = diğer gezegenlerin ekran diskleri, CTA bandı
   * bunları örtmesin). Dönen (ex,ey) = kartın düğüme en yakın kenar noktası →
   * bağlayıcı ucu.
   */
  const place = (sx, sy, r, w, h, obstacles = null) => {
    const geo = { sx, sy, r, tipW, tipH, w, h }
    if (coarse) dock = placeDocked({ ...geo, band, obstacles }, dock)
    const { tx, ty } = coarse ? dock : placeBeside(geo)
    writeStyle(tipEl, styleCache, 'left', `${tx.toFixed(1)}px`)
    writeStyle(tipEl, styleCache, 'top', `${ty.toFixed(1)}px`)
    return {
      ex: clamp(sx, tx - tipW / 2, tx + tipW / 2),
      ey: clamp(sy, ty - tipH / 2, ty + tipH / 2),
    }
  }

  const setFade = (f) => {
    writeStyle(tipEl, styleCache, 'opacity', f.toFixed(3))
    const show = f > 0.02 ? '1' : '0'
    if (show !== shown) {
      shown = show
      tipEl.dataset.show = show
    }
  }

  return { setContent, place, setFade, docked: coarse, dispose: typer.clear }
}

/** CTA bandının kart üst kenarından ofseti + yüksekliği (yoksa null). Kart
 *  position:absolute → CTA'nın offsetParent'ı karttır. */
function measureBand(tipEl) {
  const cta = tipEl.querySelector(TIP_CTA_CLASS_SELECTOR)
  if (!cta) return null
  return { top: cta.offsetTop, height: cta.offsetHeight }
}
