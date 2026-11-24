/* ============================================================
   Kampanya Evreni — imperatif montaj (React effect'inin tek çağrısı).
   Model → renderer → sahne → overlay → etkileşim → render döngüsü.
   Döngü yalnız sekme görünür + tuval ekranda + WebGL bağlamı sağlam +
   shader'lar derlenmişken kare ister (render-loop.js). `animate` false ise
   (reduced-motion YA DA yazılım rasterleştirici — webgl-support.js animates3D)
   sürekli döngü yok: intro (yalnız yazılım yolunda) bitince park eder, yalnız
   etkileşim/boyut/odak değişiminde yeniden çizer. Bağlam kaybolup GRACE
   içinde geri gelmezse, renderer kurulamazsa ya da render fırlatırsa onFail →
   statik poster. Dönen denetleyicinin dispose'u her kaynağı bırakır
   (StrictMode çift mount güvenli); setFocus sahneyi yeniden KURMADAN odağı
   uygulamanın filtresine eşitler.
   ============================================================ */

import {
  createRenderLoop,
  bindVisibilityGates,
  bindContextLoss,
  watchPixelRatio,
} from '../../motion/render-loop.js'
import { buildCosmosModel } from './cosmos-model.js'
import {
  createCosmosRenderer,
  buildCosmosScene,
  resizeCosmosScene,
  disposeCosmosScene,
  disposeRenderer,
  precompileCosmos,
  cosmosPixelRatio,
  setCosmosPixelRatio,
} from './cosmos-scene.js'
import { createPicker, nodeScreenDisc } from './cosmos-pick.js'
import { createOverlay, createPills, createTooltip } from './cosmos-overlay.js'
import {
  createInteractionState,
  createRectCache,
  pillHandlers,
  attachPointer,
} from './cosmos-interaction.js'
import { createDrawFrame } from './cosmos-frame.js'

/** Kaybolan bağlam bu süre içinde geri yüklenmezse statik postere düş. */
const CONTEXT_RESTORE_GRACE_MS = 3000
const noop = () => {}
const NOOP_CONTROLLER = { setFocus: noop, dispose: noop }

/** Model + renderer + sahne; herhangi biri kurulamazsa null (çağıran onFail). */
function buildStage(wrap, { campaigns, reduced, coarse }) {
  let model
  try {
    model = buildCosmosModel(campaigns, new Date())
  } catch {
    return null // bozuk veri → statik poster (sayfanın geri kalanı etkilenmez)
  }
  if (!model.hubs.length) return null
  const size = { w: wrap.clientWidth || 1000, h: wrap.clientHeight || 600 }
  const renderer = createCosmosRenderer({ coarse, width: size.w, height: size.h })
  if (!renderer) return null
  try {
    const parts = buildCosmosScene({ model, renderer, reduced, coarse, width: size.w, height: size.h })
    return { parts, size }
  } catch {
    disposeRenderer(renderer)
    return null
  }
}

/**
 * Görsel odak (diğer sigortacılar soluklaşır). `controlled` iken odak YALNIZ
 * uygulamanın filtresinden gelir (setFocus) — sahne kendi başına odak
 * koymaz/silmez, böylece 3D görünüm sayfa durumuyla hiç çelişmez.
 */
function createFocus(state, hubRefs, { controlled, requestDraw }) {
  const slugByName = new Map(hubRefs.map((r) => [r.h.name, r.h.slug]))
  const apply = (slug) => {
    if (state.filterId === slug) return
    state.filterId = slug
    requestDraw()
  }
  return {
    /** Uygulama filtresi (görünen sigortacı adı; null/'all' = filtre yok). */
    setFocus: (name) => apply(slugByName.get(name) ?? null),
    /** Sahne-içi seçim (uygulamaya bildirilmeden önce yerel geri bildirim). */
    local: (slug) => {
      if (!controlled) apply(slug)
    },
  }
}

/** Etkileşim katmanı: durum + odak + pill'ler + tooltip + işaretçi dinleyicileri.
 *  `view` = görünür alan ölçüsü (resize'da güncellenir; ekran izdüşümü için). */
function wireInteraction(wrap, parts, overlay, opts, { view, requestDraw }) {
  const { coarse, reduced, onSelect, focus: focusOpts = {} } = opts
  const state = createInteractionState()
  const focus = createFocus(state, parts.hubRefs, {
    controlled: Boolean(focusOpts.controlled),
    requestDraw,
  })
  if (focusOpts.controlled) focus.setFocus(focusOpts.initial ?? null)
  const select = (slug, name) => {
    focus.local(slug)
    if (name) onSelect(name)
  }
  const clearFocus = () => focus.local(null)
  const pills = createPills(overlay.labelsEl, parts.hubRefs, pillHandlers(state, { coarse, requestDraw, select }))
  const tooltip = createTooltip({ tipEl: overlay.tipEl, coarse, reduced })
  const rects = createRectCache(wrap)
  const detachPointer = attachPointer({
    canvas: parts.renderer.domElement,
    tipEl: overlay.tipEl,
    group: parts.group,
    state,
    coarse,
    rects,
    pick: createPicker(parts),
    project: (node) => nodeScreenDisc(parts, view, node),
    requestDraw,
    select,
    clearFocus,
  })
  const dispose = () => {
    tooltip.dispose()
    detachPointer()
    rects.detach()
    pills.forEach((p) => p.el.remove())
  }
  return { state, focus, pills, tooltip, rects, dispose }
}

/**
 * Shader'ları paralel derle; bitene dek `compiling` kapısı ilk kareyi tutar
 * (ilk karede 16 programın senkron derlenmesi 250-500 ms'lik uzun görev
 * yaratıyordu). Senkron derleme kurulumu fırlatırsa kapı açılır: gerçek hata
 * ilk render'da onError → statik poster yolundan raporlanır.
 * @returns {Promise<void>} derleme bitince (başarılı ya da değil) çözülür
 */
function warmShaders(parts, loop, isAlive) {
  loop.setGate('compiling', true)
  const open = () => {
    if (isAlive()) loop.setGate('compiling', false)
  }
  let ready
  try {
    ready = precompileCosmos(parts)
  } catch {
    ready = Promise.resolve()
  }
  return ready.then(open, open)
}

/** Boyut + DPR + görünürlük + bağlam-kaybı yaşam döngüsü; temizlik döner. */
function bindLifecycle(wrap, { parts, size, view, rects, loop, fail, coarse }) {
  // renderer = istemci px (tamsayı); projeksiyon = kesin kap ölçüsü (kesirli)
  const resize = () => {
    size.w = wrap.clientWidth || size.w
    size.h = wrap.clientHeight || size.h
    const rect = wrap.getBoundingClientRect()
    rects.set(rect)
    view.width = rect.width
    view.height = rect.height
    resizeCosmosScene(parts, size.w, size.h)
    loop.requestDraw()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(wrap)
  resize() // ilk boyut + ilk çizim (requestDraw üzerinden)

  // CSS boyutu değişmeden DPR değişirse (HiDPI ekrana taşıma) RO ateşlenmez.
  const unwatchDpr = watchPixelRatio(() => {
    setCosmosPixelRatio(parts, cosmosPixelRatio(coarse), size.w, size.h)
    loop.requestDraw()
  })
  const unbindVisibility = bindVisibilityGates(wrap, loop)
  let graceTimer = 0
  const unbindContext = bindContextLoss(parts.renderer.domElement, loop, {
    onLost: () => {
      graceTimer = window.setTimeout(fail, CONTEXT_RESTORE_GRACE_MS)
    },
    onRestored: () => {
      window.clearTimeout(graceTimer)
      graceTimer = 0
    },
  })
  return () => {
    window.clearTimeout(graceTimer)
    ro.disconnect()
    unwatchDpr()
    unbindVisibility()
    unbindContext()
  }
}

/**
 * Kare çizici + render döngüsü. İlk gerçek karede tuval yumuşakça belirir
 * (.cosmos[data-ready]; derleme sürerken boş kalır). fail → döngü durur +
 * statik poster (tek sefer).
 */
function startLoop(wrap, { parts, ui, view, overlay, opts }) {
  const animate = opts.animate ?? !opts.reduced
  const drawFrame = createDrawFrame({
    parts,
    state: ui.state,
    view,
    pills: ui.pills,
    tooltip: ui.tooltip,
    connector: overlay.connector,
    reduced: opts.reduced,
    still: !animate,
  })
  const draw = () => {
    const again = drawFrame() // statik yolda intro sürüyorsa true → bir kare daha
    if (!wrap.dataset.ready) wrap.dataset.ready = '1'
    return again
  }
  let failed = false
  let loop = null
  const fail = () => {
    if (failed) return
    failed = true
    loop.stop()
    opts.onFail()
  }
  loop = createRenderLoop({ render: draw, continuous: animate, onError: fail })
  return { loop, fail }
}

/**
 * @param {HTMLElement} wrap .cosmos kökü
 * @param {{ campaigns: Array, reduced: boolean, animate?: boolean, coarse: boolean,
 *   onSelect: (insurer: string) => void, onFail: () => void,
 *   focus?: { controlled: boolean, initial?: string|null } }} opts animate =
 *   sürekli 3D döngü (verilmezse !reduced); reduced = kullanıcının tercihi
 *   (intro/ping halkası/daktilo bunu izler)
 * @returns {{ setFocus: (insurerName: string|null) => void, dispose: () => void }}
 */
export function mountCosmos(wrap, opts) {
  const stage = buildStage(wrap, opts)
  if (!stage) {
    opts.onFail()
    return NOOP_CONTROLLER
  }
  const { parts, size } = stage
  const overlay = createOverlay({ coarse: opts.coarse })
  wrap.append(parts.renderer.domElement, overlay.labelsEl, overlay.tipEl)

  let loop = null
  let alive = true
  const view = { width: size.w, height: size.h }
  const ui = wireInteraction(wrap, parts, overlay, opts, {
    view,
    requestDraw: () => loop?.requestDraw(),
  })
  const started = startLoop(wrap, { parts, ui, view, overlay, opts })
  loop = started.loop
  const { fail } = started
  const compiled = warmShaders(parts, loop, () => alive)
  const unbindLifecycle = bindLifecycle(wrap, {
    parts,
    size,
    view,
    rects: ui.rects,
    loop,
    fail,
    coarse: opts.coarse,
  })

  const dispose = () => {
    alive = false
    loop.stop()
    unbindLifecycle()
    ui.dispose()
    overlay.labelsEl.remove()
    overlay.tipEl.remove()
    delete wrap.dataset.ready
    // Tuval HEMEN sökülür; GPU kaynakları derleme yoklaması bitince bırakılır
    // (compileAsync, atılmış materyalin programını yoklarken fırlatıyordu).
    parts.renderer.domElement.remove()
    compiled.then(() => disposeCosmosScene(parts))
  }
  return { setFocus: ui.focus.setFocus, dispose }
}
