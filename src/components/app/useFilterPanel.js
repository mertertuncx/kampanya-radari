import { useCallback, useEffect, useRef, useState } from 'react'

/** Panel açıkken sayfa bu kadar (px) kaydırılırsa panel kapanır — yapışkan çubuk
 *  ~270px'lik açık panelle içeriği kapatmasın. (Odaklanan select'in tarayıcı
 *  tarafından görünür alana itilmesi gibi küçük kaymalar kapatmaz.) */
export const PANEL_SCROLL_CLOSE_PX = 120

/**
 * focusout anında odak araç çubuğunu GERÇEKTEN terk etti mi? (saf karar — birim testli)
 * - Yeni hedef (relatedTarget) varsa: çubuğun dışındaysa terk etti.
 * - Hedef yoksa odak "hiçbir yere" gitti:
 *   · pencere odağı kaybı (uygulama değiştirme) → hayır; dönüşte odak yerinde.
 *   · son etkileşim çubuğun İÇİNDE odaklanamaz bir yere basış (alan etiketi,
 *     devre dışı çip, çipler arası boşluk) → hayır. Odak <body>'ye düşer ama
 *     kullanıcı paneldedir; eskiden panel kapanıp etiket select'ine hiç ulaşılamıyordu.
 *   · aksi (klavye eylemi / dışarı basış) → evet.
 * @param {{ next: unknown, root: { contains: (n: unknown) => boolean } | null,
 *           pressedInside: boolean, documentFocused: boolean }} s
 * @returns {boolean}
 */
export function focusLeftToolbar({ next, root, pressedInside, documentFocused }) {
  if (next) return !root?.contains(next)
  if (!documentFocused) return false
  return !pressedInside
}

/**
 * Yapışkan araç çubuğu yapışık mı (kutu üstü ≤ sticky `top`)? (saf — birim testli)
 * `top` sayı değilse (çubuk yapışkan değil) → hayır.
 * @param {number} rectTop  çubuğun görünür alan üstüne uzaklığı (px)
 * @param {number} stickyTop  hesaplanmış CSS `top` (px)
 * @returns {boolean}
 */
export function isStuck(rectTop, stickyTop) {
  return Number.isFinite(stickyTop) && rectTop <= stickyTop + 1
}

/**
 * Kaydırma anındaki çubuk ölçümü (saf — birim testli). Çubuk akıştayken
 * YAPIŞACAĞI scrollY da hesaplanır: `stickY` = belgedeki üst kenar − sticky `top`.
 * Yapışıkken akıştaki yer okunamaz → `stickY` null (son akış ölçümü kullanılır).
 * @param {{ scrollY: number, rectTop: number, stickyTop: number }} m
 * @returns {{ scrollY: number, stuck: boolean, stickY: number|null }}
 */
export function toolbarMetrics({ scrollY, rectTop, stickyTop }) {
  const stuck = isStuck(rectTop, stickyTop)
  const inFlow = !stuck && Number.isFinite(stickyTop)
  return { scrollY, stuck, stickY: inFlow ? scrollY + rectTop - stickyTop : null }
}

/**
 * Akıştan yapışığa geçişte eşiğin tabanı: çubuğun GERÇEKTEN yapıştığı scrollY.
 * Ölçüm yoksa ya da bayatsa (şimdiki konumu aşıyorsa) şimdiki konum — belirsizlikte
 * panel açık kalır, yanlışlıkla kapanmaz.
 */
function stuckFrom(stickY, scrollY) {
  return stickY == null ? scrollY : Math.min(stickY, scrollY)
}

/**
 * Kaydırma-kapatma kararı (saf — birim testli). Açık panel içeriği YALNIZ araç
 * çubuğu yapışıkken örter; çubuk akıştayken panel içeriği aşağı iter, hiçbir şeyi
 * örtmez. Bu yüzden eşik, çubuğun yapışık olduğu kaydırma mesafesiyle ölçülür:
 * - Akıştayken taban taşınır ve çubuğun yapışacağı scrollY (`stickY`) saklanır.
 * - Akıştan yapışığa geçiş (tek olayda bile — PageDown/End, anlık kaydırma) tabanı
 *   çubuğun YAPIŞTIĞI noktadan alır ve eşiği aynı adımda uygular; sıçramanın
 *   yapışma noktasını aşan kısmı içerik örtmüştür, sayılır.
 * - Çubuk içi odak değişiminin kaydırması (`focusScroll`: tarayıcının odaklanan
 *   çipi görünür alana itmesi) kullanıcı kaydırması değildir → yalnız tabanı taşır.
 * @param {{ startY: number|null, wasStuck: boolean, stickY?: number|null }} s
 *   startY=null → henüz kurulmadı
 * @param {{ scrollY: number, stuck: boolean, stickY?: number|null, focusScroll?: boolean }} e
 * @returns {{ startY: number|null, wasStuck: boolean, stickY: number|null, close: boolean }}
 */
export function scrollDismissStep(s, { scrollY, stuck, stickY = null, focusScroll = false }) {
  const prevStickY = s.stickY ?? null
  if (s.startY == null) return { ...s, stickY: prevStickY, close: false }
  if (!stuck) return { startY: scrollY, wasStuck: false, stickY: stickY ?? prevStickY, close: false }
  if (focusScroll) return { startY: scrollY, wasStuck: true, stickY: prevStickY, close: false }
  const startY = s.wasStuck ? s.startY : stuckFrom(prevStickY, scrollY)
  return {
    startY,
    wasStuck: true,
    stickY: prevStickY,
    close: Math.abs(scrollY - startY) > PANEL_SCROLL_CLOSE_PX,
  }
}

/** Çubuğu DOM'dan ölçer (`toolbarMetrics` girdisi). Kök yoksa: yapışık değil. */
function readToolbar(root) {
  const scrollY = window.scrollY
  if (!root) return { scrollY, stuck: false, stickY: null }
  return toolbarMetrics({
    scrollY,
    rectTop: root.getBoundingClientRect().top,
    stickyTop: parseFloat(getComputedStyle(root).top),
  })
}

/** `fn`'i `n` kare sonra çalıştırır; iptal fonksiyonu döner. */
function afterFrames(n, fn) {
  let id = 0
  const tick = (left) => {
    id = requestAnimationFrame(() => (left > 1 ? tick(left - 1) : fn()))
  }
  tick(n)
  return () => cancelAnimationFrame(id)
}

/** `focusin`den sonra gelen kaydırmanın odak kaydırması sayıldığı pencere (kare).
 *  Ölçüm: Chromium olayı bir sonraki işleme adımında rAF'tan ÖNCE, WebKit bir
 *  kare SONRA yollar; +1 kare pay. Pencere ≈50 ms'dir; içine düşen her kaydırma
 *  yalnız tabanı taşır, eşik ondan sonra yeniden sayılır. */
const FOCUS_SCROLL_FRAMES = 3

/**
 * Açık panelin kaydırma izleyicisi: tabanı panel yerleştikten sonra kurar, her
 * `scroll`da çubuğu ölçüp `scrollDismissStep`'i uygular; çubuk içi `focusin`in
 * hemen ardından gelen kaydırmayı odak kaydırması olarak işaretler.
 * @param {Element|null} root
 * @param {() => void} close
 */
function createScrollDismiss(root, close) {
  let state = { startY: null, wasStuck: false, stickY: null }
  let focusScroll = false
  let cancelFocusWindow = () => {}
  // Taban panel YERLEŞTİKTEN sonra alınır: çubuk yapışıkken açılan panel
  // akıştaki kutuyu büyütür, tarayıcının scroll anchoring'i scrollY'yi
  // kaydırır — bu kullanıcı kaydırması değildir, paneli kapatmamalı.
  const cancelArm = afterFrames(2, () => {
    const m = readToolbar(root)
    state = { startY: m.scrollY, wasStuck: m.stuck, stickY: m.stickY }
  })
  const onFocusIn = () => {
    focusScroll = true
    cancelFocusWindow()
    cancelFocusWindow = afterFrames(FOCUS_SCROLL_FRAMES, () => {
      focusScroll = false
    })
  }
  const onScroll = () => {
    const { close: shouldClose, ...next } = scrollDismissStep(state, { ...readToolbar(root), focusScroll })
    state = next
    if (shouldClose) close()
  }
  const dispose = () => {
    cancelArm()
    cancelFocusWindow()
  }
  return { onScroll, onFocusIn, dispose }
}

/**
 * Basış/tıklama hedefi araç çubuğunun dışında mı? Hedef ya da kök yoksa hayır.
 * @param {unknown} target
 * @param {{ contains: (n: unknown) => boolean } | null} root
 * @returns {boolean}
 */
export function isOutside(target, root) {
  return Boolean(root && target) && !root.contains(target)
}

/**
 * Dar ekran filtre paneli (açılır-kapanır bölge) davranışı:
 * - Kapanınca odak gizlenen kontrolde kalıp <body>'ye DÜŞMEZ → "Filtrele"ye döner.
 * - Escape belge düzeyinde dinlenir (odak çubuktan çıkmış olsa da çalışır).
 * - Odak araç çubuğunun DIŞINA çıkınca (Tab ile kartlara) panel kapanır — açık
 *   panel yapışkan çubuğu uzatıp odaklanan kartı örtmesin (WCAG 2.4.11).
 * - Çubuğun dışına tıklama/dokunma kapatır; İÇİNDE odaklanamaz yere basmak kapatmaz.
 * - Çubuk yapışıkken (panel içeriği örterken) belirgin bir kaydırmada kapanır.
 * Masaüstünde panel `display:contents` (hep açık) → `open` etkisiz kalır.
 */
export function useFilterPanel() {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const panelRef = useRef(null)
  const toggleRef = useRef(null)

  /** @param {{ restoreFocus?: boolean }} [opts] */
  const close = useCallback(({ restoreFocus = true } = {}) => {
    setOpen(false)
    if (!restoreFocus) return
    const active = document.activeElement
    const wouldDrop = !active || active === document.body || panelRef.current?.contains(active)
    if (wouldDrop) toggleRef.current?.focus({ preventScroll: true })
  }, [])

  const toggle = useCallback(() => setOpen((o) => !o), [])
  usePanelDismissal(open, close, rootRef)

  return { open, toggle, close, rootRef, panelRef, toggleRef }
}

/** [hedef, olay, dinleyici, seçenek] listesini bağlar; sökücü döner. */
function listenAll(bindings) {
  for (const [target, type, fn, opts] of bindings) target?.addEventListener(type, fn, opts)
  return () => {
    for (const [target, type, fn, opts] of bindings) target?.removeEventListener(type, fn, opts)
  }
}

/** Açık paneli Escape (belge düzeyi), çubuk dışına çıkan odak/tıklama ve belirgin kaydırmada kapatır. */
function usePanelDismissal(open, close, rootRef) {
  useEffect(() => {
    if (!open) return undefined
    const root = rootRef.current
    const scroll = createScrollDismiss(root, close)
    // Son kullanıcı etkileşimi çubuğun İÇİNDE bir işaretçi basışı mı? Kare
    // sonunda SIFIRLANMAZ: dokunmatikte odak değişimi (uyumluluk mousedown'u)
    // parmak kalkınca, basıştan kareler SONRA gelir. Bir sonraki basış ya da
    // tuş vuruşu değeri günceller.
    let pressedInside = false
    const onPointerDown = (e) => {
      pressedInside = Boolean(root?.contains(e.target))
    }
    // Dışarı tıklama `click`te kapatır (pointerdown'da değil): dokunuşun hedefi
    // parmak kalkınca çözülür; panel erken kapanıp içeriği kaydırırsa dokunuş
    // başka bir öğeye düşerdi. Sürükleme/kaydırma tıklama üretmez → kaydırma kuralı.
    const onClick = (e) => {
      if (isOutside(e.target, root)) close({ restoreFocus: false })
    }
    const onKeyDown = (e) => {
      pressedInside = false
      if (e.key === 'Escape') close()
    }
    const onFocusOut = (e) => {
      const left = focusLeftToolbar({
        next: e.relatedTarget,
        root,
        pressedInside,
        documentFocused: document.hasFocus(),
      })
      if (left) close({ restoreFocus: false })
    }
    const unlisten = listenAll([
      [document, 'pointerdown', onPointerDown, true],
      [document, 'click', onClick, true],
      [document, 'keydown', onKeyDown, false],
      [root, 'focusout', onFocusOut, false],
      [root, 'focusin', scroll.onFocusIn, false],
      [window, 'scroll', scroll.onScroll, { passive: true }],
    ])
    return () => {
      scroll.dispose()
      unlisten()
    }
  }, [open, close, rootRef])
}
