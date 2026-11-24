/* ============================================================
   Kampanya Evreni — işaretçi etkileşimi: hover (tooltip), sürükle-yörünge,
   dokun/tıkla→seç, pill olayları. Kap dikdörtgeni ÖNBELLEKLİ (yalnız
   scroll/resize/belge boyu değişimi/giriş sonrası ve her basışta yeniden
   ölçülür) → hareket olayı başına layout okuması yok.
   Dokunmatik (kaba işaretçi): sürükle-yörünge + hover kapalı; dokunuş bilgi
   tooltip'ini açar ve kart dokunuşa aittir (parmak, kalem ya da fare —
   işaretçinin tuvalden ayrılışı kartı kapatmaz). Kartın YALNIZ CTA satırı
   seçer — kart gövdesi geçirgen, altında kalan gezegene dokunmak o
   gezegenin kartına geçer (yanlış firmaya
   filtrelenip sayfanın sonuçlara zıplaması yok). CTA bandı opak ve başka
   gezegenin üstüne yaslanmaz (cosmos-overlay placeDocked); yine de bandın
   altında başka firmanın düğümü varsa dokunuş seçmez, karta geçer.
   ============================================================ */

import { clamp } from './cosmos-model.js'
import { hitKey } from './cosmos-pick.js'
import { TIP_CTA_CLASS } from './cosmos-overlay.js'

const DRAG_GAIN = 0.006 // px → radyan
const TAP_SLOP_PX = 6 // bu kadar az hareket = dokunuş/tık (sürükleme değil)

/** Sahnenin değişken etkileşim durumu (frame + olaylar paylaşır). */
export function createInteractionState() {
  return {
    hoverNode: null,
    filterId: null,
    dragging: false,
    moved: 0,
    lastX: 0,
    lastY: 0,
    vel: { x: 0, y: 0 },
    pointerT: { x: 0, y: 0 },
  }
}

/**
 * Kap getBoundingClientRect önbelleği. Kap kayabilecekken geçersizlenir; bir
 * sonraki okumada tazelenir. Kayma sinyalleri: kaydırma, pencere boyutu ve
 * BELGE boyu (ResizeObserver, kök eleman) — tuvalin ÜSTÜNDEKİ içerik boy
 * değiştirince kap scroll/resize OLMADAN kayar (web fontu takası: Pixel 7'de
 * bant başlığı bir satır kısalıp tuvali 24 px yukarı alıyordu). Önbellek bayat
 * kalırsa işaretçi tuvaldeyken her isabet testi kayma kadar ıskalar: görünen
 * gezegene tık hiçbir şey yapmaz ya da yanlış firmayı seçer.
 * @param {Element} el
 * @param {{ win?: Window, doc?: Document }} [env] test için enjekte edilebilir
 */
export function createRectCache(el, { win = window, doc = document } = {}) {
  let rect = null
  const invalidate = () => {
    rect = null
  }
  const opts = { passive: true, capture: true }
  win.addEventListener('scroll', invalidate, opts)
  win.addEventListener('resize', invalidate, opts)
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(invalidate) : null
  ro?.observe(doc.documentElement)
  return {
    get: () => rect || (rect = el.getBoundingClientRect()),
    set: (next) => {
      rect = next
    },
    invalidate,
    detach: () => {
      win.removeEventListener('scroll', invalidate, opts)
      win.removeEventListener('resize', invalidate, opts)
      ro?.disconnect()
    },
  }
}

/** Hub pill olayları (hover yalnız ince işaretçide; dokunuş tooltip açar). */
export function pillHandlers(state, { coarse, requestDraw, select }) {
  return {
    onEnter(r) {
      if (coarse) return // dokunmatikte hover yok (pill'e dokun → tıkla→seç)
      state.hoverNode = { kind: 'hub', ref: r }
      requestDraw()
    },
    onLeave(r) {
      if (coarse) return
      if (state.hoverNode && state.hoverNode.ref === r) state.hoverNode = null
      requestDraw()
    },
    onTap(r) {
      if (coarse) {
        // Mobil: pill'e dokun → önce bilgi tooltip'ini göster (seçme yok).
        // Kampanyalara gitmek için tooltip kartına dokunulur.
        state.hoverNode = { kind: 'hub', ref: r }
        requestDraw()
      } else {
        select(r.h.slug, r.h.name)
      }
    },
  }
}

const TIP_CTA_SELECTOR = `.${TIP_CTA_CLASS}`

/** Düğümü seçtir (hub → kendi adı; uydu → kampanyanın sigortacısı). */
export function selectHit(select, hit) {
  if (hit.kind === 'hub') select(hit.ref.h.slug, hit.ref.h.name)
  else select(hit.sat.slug, hit.sat.insurer)
}

/** Düğümün sigortacı slug'ı (hub → kendisi; uydu → kampanyanın sigortacısı). */
const insurerSlugOf = (node) => (node.kind === 'hub' ? node.ref.h.slug : node.sat.slug)

/**
 * CTA bandına dokunuş: bandın ALTINDA açık karttan BAŞKA bir sigortacının
 * GÖRÜNEN düğümü varsa dokunuş o düğüme yöneliktir → kart ona geçer (seçim yok;
 * yanlış firmaya filtreleyip sayfayı sonuçlara zıplatmasın). Opak bandın
 * TAMAMEN gizlediği düğüm hedeflenemez → dokunuş CTA'nındır. Aynı sigortacının
 * düğümü (ör. açık hub'ın kendi uydusu) ya da boşluk → CTA'nın asıl işi: seç.
 * @param {object|null} hit bandın altındaki düğüm (pick sonucu)
 * @param {object} open açık kartın düğümü
 * @param {boolean} [hiddenByBand] düğümün ekran diski bandın içinde mi kalıyor
 * @returns {'switch'|'select'}
 */
export function ctaTapAction(hit, open, hiddenByBand = false) {
  if (!hit || hiddenByBand) return 'select'
  return insurerSlugOf(hit) !== insurerSlugOf(open) ? 'switch' : 'select'
}

/**
 * Disk (merkez x,y; yarıçap r) dikdörtgenin TAMAMEN içinde mi — opak bant onu
 * bütünüyle gizliyor mu? (Aynı koordinat sistemi: istemci px.)
 * @param {{left:number, right:number, top:number, bottom:number}} rect
 * @param {{x:number, y:number, r:number}} disc
 */
export function discHiddenBy(rect, { x, y, r }) {
  return x - r >= rect.left && x + r <= rect.right && y - r >= rect.top && y + r <= rect.bottom
}

/** Dokunulan düğümün diski CTA bandının (opak) altında tümüyle mi kalıyor? */
function hiddenUnderBand(ctaEl, wrapRect, disc) {
  return discHiddenBy(ctaEl.getBoundingClientRect(), {
    x: wrapRect.left + disc.x,
    y: wrapRect.top + disc.y,
    r: disc.r,
  })
}

/**
 * Tuval + tooltip işaretçi dinleyicilerini bağlar.
 * @param {{ canvas: HTMLCanvasElement, tipEl: HTMLElement, group: import('three').Group,
 *   state: object, coarse: boolean, rects: object, pick: Function,
 *   project: (node:object) => {x:number, y:number, r:number},
 *   requestDraw: () => void, select: (slug:string, name:string) => void,
 *   clearFocus: () => void }} ctx project = düğümün tuval-px ekran diski
 * @returns {() => void} detach
 */
export function attachPointer(ctx) {
  const { canvas, tipEl, state, coarse, rects, pick, project, requestDraw, select } = ctx
  const setCursor = () => (canvas.style.cursor = state.hoverNode ? 'pointer' : 'grab')

  const onMove = (e) => {
    const rect = rects.get()
    state.pointerT.x = ((e.clientX - rect.left) / rect.width - 0.5) * 2
    state.pointerT.y = ((e.clientY - rect.top) / rect.height - 0.5) * 2
    if (state.dragging) {
      dragBy(ctx, e)
      return
    }
    if (coarse) return // dokunmatikte hover/tooltip yok (tap→seç onUp'ta)
    const hit = pick(e.clientX, e.clientY, rect)
    if (hitKey(hit) !== hitKey(state.hoverNode)) requestDraw()
    state.hoverNode = hit
    canvas.style.cursor = hit ? 'pointer' : 'grab'
  }
  // Basış = isabet testinin karar anı (tapAt/onUp): kap HER basışta taze
  // ölçülür (basış başına tek layout okuması) → önbelleği geçersizleyen
  // sinyallerden biri kaçsa bile dokunuş/tık bayat dikdörtgenle ıskalamaz.
  const onDown = (e) => {
    rects.invalidate()
    state.dragging = true
    state.moved = 0
    state.lastX = e.clientX
    state.lastY = e.clientY
    canvas.style.cursor = 'grabbing'
  }
  const onUp = (e) => {
    if (state.dragging && state.moved < TAP_SLOP_PX) tapAt(ctx, e)
    state.dragging = false
    setCursor()
  }
  // Dokunmatik: kartın CTA satırına dokun → o düğümü seç (kampanyalara git).
  // Gövde CSS'te geçirgen; yine de yalnız CTA'dan gelen tık kabul edilir.
  // Bandın altında başka firmanın GÖRÜNEN düğümü varsa önce ona geçilir (ctaTapAction).
  const onTipTap = (e) => {
    if (!coarse || !state.hoverNode || !(e.target instanceof Element)) return
    const ctaEl = e.target.closest(TIP_CTA_SELECTOR)
    if (!ctaEl) return
    rects.invalidate() // CTA tıklaması da karar anı: bandın altı taze ölçüyle sınanır
    const wrapRect = rects.get()
    const hit = pick(e.clientX, e.clientY, wrapRect)
    const hidden = hit ? hiddenUnderBand(ctaEl, wrapRect, project(hit)) : false
    if (ctaTapAction(hit, state.hoverNode, hidden) === 'switch') {
      state.hoverNode = hit
    } else {
      selectHit(select, state.hoverNode)
      state.hoverNode = null
    }
    requestDraw()
  }
  const onEnter = () => rects.invalidate() // yerleşim kaymışsa ilk harekette tazele
  // Ayrılış YALNIZ ince işaretçide kartı kapatır (orada kart hover'a aittir).
  // Kaba işaretçide hover kapalı, kart DOKUNUŞA aittir → girdi türü ne olursa
  // olsun ayrılış kartı silmez; kart yalnız boş tuvale dokunuş (tapAt), CTA
  // seçimi ya da pill/düğüm geçişiyle kapanır. Neden tür değil mod:
  // - parmak / hover'sız kalem (iPad + Pencil): tarayıcı pointerup'tan hemen
  //   SONRA pointerout/pointerleave atar → az önce açılan kart silinirdi;
  // - hover'lı kalem (S-Pen): dokunup menzilden çıkınca pointerleave gelir;
  // - fare/trackpad (iPad trackpad, Android + fare): CTA bandı tuvalin üstünde
  //   ayrı katman → CTA'ya gitmek tuvalden AYRILMAKTIR → kart CTA'ya
  //   varmadan kapanırdı (seçim imkânsız).
  const onLeave = () => {
    if (state.dragging || coarse) return
    state.hoverNode = null
    requestDraw()
  }
  // Dokunmada tarayıcı jesti pointerup yerine pointercancel atabilir → drag
  // takılı kalmasın (oto-dönüş/hover kilitlenir).
  const onCancel = () => {
    state.dragging = false
    setCursor()
    requestDraw()
  }

  return listenAll([
    [canvas, 'pointermove', onMove],
    [canvas, 'pointerdown', onDown],
    [canvas, 'pointerenter', onEnter],
    [canvas, 'pointerleave', onLeave],
    [canvas, 'pointercancel', onCancel],
    [tipEl, 'click', onTipTap],
    [window, 'pointerup', onUp],
  ])
}

/** [hedef, tür, dinleyici] üçlülerini bağlar; tek çağrıyla söken fonksiyon döner. */
function listenAll(bindings) {
  bindings.forEach(([target, type, fn]) => target.addEventListener(type, fn))
  return () => bindings.forEach(([target, type, fn]) => target.removeEventListener(type, fn))
}

/** Sürükleme: yalnız ince işaretçide yörünge (coarse'ta dikey jest sayfayı kaydırır). */
function dragBy({ group, state, coarse, requestDraw }, e) {
  const dx = e.clientX - state.lastX
  const dy = e.clientY - state.lastY
  state.moved += Math.abs(dx) + Math.abs(dy)
  state.lastX = e.clientX
  state.lastY = e.clientY
  if (coarse) return // yalnız `moved` izlenir (tap/sürükleme ayrımı)
  group.rotation.y += dx * DRAG_GAIN
  group.rotation.x = clamp(group.rotation.x + dy * DRAG_GAIN, -1.1, 1.1)
  state.vel.x = dx * DRAG_GAIN
  state.vel.y = dy * DRAG_GAIN
  state.hoverNode = null
  requestDraw()
}

/** Tık/dokunuş (sürüklemesiz bırakış). */
function tapAt({ state, coarse, rects, pick, requestDraw, select, clearFocus }, e) {
  const hit = pick(e.clientX, e.clientY, rects.get())
  if (coarse) {
    // Mobil: tek dokunuş SEÇMEZ — bilgi tooltip'ini gösterir (masaüstü hover
    // eşdeğeri). Boşluğa dokun → tooltip'i kapat (+ yerel odak, varsa).
    state.hoverNode = hit || null
    if (!hit) clearFocus()
    requestDraw()
  } else if (hit) {
    selectHit(select, hit)
  } else {
    clearFocus()
  }
}
