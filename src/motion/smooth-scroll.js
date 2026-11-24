/* ============================================================
   Lenis yumuşak kaydırma — İSTEK ÜZERİNE sürülür, kendi rAF saatiyle.
   Eskiden Lenis'in raf'ı gsap.ticker'a KALICI eklenmişti (gsap'in autoSleep'i
   ikinci dinleyici varken asla uyumaz) ve ScrollTrigger kendi rAF döngüsünü
   sürekli çeviriyordu → sayfa boşta da her vsync'te kare. Artık gsap yok:
   createRafTicker yalnız dinleyici varken kare ister; Lenis dinleyicisi yalnız
   tekerlek / programatik yumuşak kaydırma sürerken bağlı, Lenis durunca
   sökülür → boşta 0 rAF/s.
   ============================================================ */

/** Lenis'e bir karede verilen en büyük zaman adımı (uzun görev sonrası sıçrama yok). */
const MAX_STEP_MS = 100
/** Bu kadar ardışık "kaydırmıyor" karesinden sonra dinleyici sökülür. */
const IDLE_FRAMES_BEFORE_SLEEP = 3
/** Gerçek konumun Lenis'in yazdığından bu kadar (px) sapması "dışarıdan kaydırıldı"
 *  sayılır; altı alt-piksel yuvarlamadır (kesirli scrollY). */
const EXTERNAL_DRIFT_PX = 2

/**
 * Lenis yumuşak kaydırırken (tekerlek / programatik) konumu TARAYICI değiştirdiyse
 * Lenis'i ona uydurur ve kaymayı döner (px; 0 = dokunulmadı). Lenis 'smooth'
 * sırasında native scroll olaylarını yok sayar ve sonraki karede KENDİ eski
 * konumundan devam edip tarayıcının kararını geri yazar. En sık nedeni scroll
 * anchoring: görünümün ÜSTÜNDEKİ ertelenmiş (content-visibility) ızgara gerçek
 * boyuna açılınca tarayıcı konumu +Δ öteler; Lenis bunu silince görünüm ~1.4k px
 * sıçrıyordu. Klavye / kaydırma çubuğu / bul-sayfada da aynı yoldan korunur.
 * Animasyonun TAMAMI (başlangıç, hedef, anlık değer) Δ kadar ötelenir → kalan yol
 * ve hız aynen sürer (tekerlek momentumu kesilmez; programatik hedef de Δ kayar —
 * hedef öğe de aynı Δ ile aşağı itilmiştir). Lenis'in iç animasyon alanları
 * beklenen şekilde değilse (sürüm farkı) güvenli geri düşüş: yumuşaklık bırakılır,
 * konum ANINDA eşitlenir — sıçrama yine olmaz.
 * `resolveTarget` verilirse (programatik iniş, scrollToId) hedef Δ ile ÖTELENMEZ,
 * öğenin CANLI konumundan yeniden hesaplanır: kayma hedefin ALTINDAKİ bir
 * değişimden de gelebilir (WebKit: süzülen ızgara kartları değişince çapa −16px
 * öteliyor, hedef olan ızgara üstü yerinde) — körü körüne ötelemek inişi kaydırırdı.
 * @param {{ isScrolling: false|string, animatedScroll: number, targetScroll: number,
 *   actualScroll: number, animate?: { isRunning?: boolean, from?: number, to?: number, value?: number },
 *   scrollTo: Function }} lenis
 * @param {(() => number) | null} [resolveTarget]
 * @returns {number}
 */
export function followExternalScroll(lenis, resolveTarget = null) {
  if (lenis.isScrolling !== 'smooth') return 0
  const drift = Math.round(lenis.actualScroll - lenis.animatedScroll)
  if (!Number.isFinite(drift) || Math.abs(drift) < EXTERNAL_DRIFT_PX) return 0
  const anim = lenis.animate
  const canShift =
    anim?.isRunning === true && [anim.from, anim.to, anim.value].every(Number.isFinite)
  if (!canShift) {
    lenis.scrollTo(lenis.actualScroll, { immediate: true, force: true })
    return drift
  }
  // Lenis durum nesnesi (kütüphanenin kendi değişken alanları) yerinde ötelenir —
  // kopyası alınamaz: Lenis bir sonraki raf'ta BU alanlardan okur.
  const resolved = resolveTarget ? resolveTarget() : NaN
  const to = Number.isFinite(resolved) ? resolved : anim.to + drift
  anim.from += drift
  anim.to = to
  anim.value += drift
  lenis.animatedScroll += drift
  lenis.targetScroll = to
  return drift
}

/**
 * Lenis'i verilen ticker'dan yalnız gerektiğinde sürer. DOM'suz saf mantık →
 * birim testli (tests/smooth-scroll.test.js). Her karede Lenis ilerlemeden ÖNCE
 * tarayıcının kendi kaydırması (scroll anchoring vb.) benimsenir — followExternalScroll.
 * @param {Parameters<typeof followExternalScroll>[0] & { raf: (timeMs:number) => void }} lenis
 * @param {{ add: Function, remove: Function }} ticker createRafTicker (ya da
 *   aynı imzalı herhangi bir saat; dinleyici imzası: (timeSec, deltaMs) => void)
 * `aim(resolve)`: programatik inişin hedef çözücüsü — dış kayma olursa hedef ondan
 * yeniden okunur (followExternalScroll); animasyon bitince ya da kullanıcı
 * tekerleği gelince (`disarm`) bırakılır.
 * @returns {{ wake: () => void, aim: (resolve: () => number) => void, disarm: () => void,
 *   isAwake: () => boolean, stop: () => void }}
 */
export function createLenisDriver(lenis, ticker) {
  let awake = false
  let fresh = true // uyanıştan sonraki ilk kare: zaman adımı 0 (uyku süresi sayılmaz)
  let clockMs = 0
  let idleFrames = 0
  let resolveTarget = null

  const sleep = () => {
    if (!awake) return
    awake = false
    ticker.remove(tick)
  }

  function tick(_time, deltaMs) {
    clockMs += fresh ? 0 : Math.min(Math.max(0, deltaMs), MAX_STEP_MS)
    fresh = false
    followExternalScroll(lenis, resolveTarget)
    lenis.raf(clockMs)
    const smooth = lenis.isScrolling === 'smooth'
    if (!smooth) resolveTarget = null
    idleFrames = smooth ? 0 : idleFrames + 1
    if (idleFrames >= IDLE_FRAMES_BEFORE_SLEEP) sleep()
  }

  const wake = () => {
    idleFrames = 0
    if (awake) return
    awake = true
    fresh = true
    ticker.add(tick)
  }

  const aim = (resolve) => {
    resolveTarget = resolve
    wake()
  }
  const disarm = () => {
    resolveTarget = null
  }

  return { wake, aim, disarm, isAwake: () => awake, stop: sleep }
}

/**
 * İstek-üzerine rAF saati: yalnız en az bir dinleyici varken kare ister; son
 * dinleyici sökülünce döngü kendiliğinden durur (boşta 0 rAF/s). Dinleyici,
 * kendi karesinde kendini söküp/yeniden ekleyebilir (çift zamanlama olmaz).
 * DOM'suz saf mantık → birim testli (tests/smooth-scroll.test.js).
 * @param {{
 *   raf?: (cb: FrameRequestCallback) => number,
 *   caf?: (id: number) => void,
 * }} [deps]
 * @returns {{ add: (fn: Function) => void, remove: (fn: Function) => void, isRunning: () => boolean }}
 */
export function createRafTicker({
  raf = (cb) => requestAnimationFrame(cb),
  caf = (id) => cancelAnimationFrame(id),
} = {}) {
  const listeners = new Set()
  let frameId = 0
  let lastMs = null // durduktan sonraki ilk karede delta 0 (uyku süresi sayılmaz)

  const schedule = () => {
    if (!frameId) frameId = raf(frame)
  }

  function frame(nowMs) {
    frameId = 0
    const deltaMs = lastMs === null ? 0 : nowMs - lastMs
    lastMs = nowMs
    ;[...listeners].forEach((fn) => fn(nowMs / 1000, deltaMs))
    if (listeners.size > 0) schedule()
    else lastMs = null
  }

  const add = (fn) => {
    listeners.add(fn)
    schedule()
  }

  const remove = (fn) => {
    listeners.delete(fn)
    if (listeners.size > 0 || !frameId) return
    caf(frameId)
    frameId = 0
    lastMs = null
  }

  return { add, remove, isRunning: () => frameId !== 0 }
}

let instantHolds = 0
let behaviorBeforeHold = ''

/**
 * Kökün `scroll-behavior`unu tutanlar oldukça satır içi `auto` yapar (sayaçlı);
 * son tutan bırakınca ilk tutuştan önceki satır içi değer geri yazılır. Lenis
 * (çift animasyon olmasın) ve yenilemede tarayıcının geri yüklemesi (CSS smooth
 * onu tepeden kayarak oynatıyordu) aynı kilidi paylaşır — biri bırakınca
 * ötekinin `auto`su silinmez. Bırakma işlevi idempotenttir.
 * @param {HTMLElement} [root]
 * @returns {() => void}
 */
export function holdInstantScroll(root = document.documentElement) {
  if (instantHolds === 0) {
    behaviorBeforeHold = root.style.scrollBehavior
    root.style.scrollBehavior = 'auto'
  }
  instantHolds += 1
  let released = false
  return () => {
    if (released) return
    released = true
    instantHolds -= 1
    if (instantHolds === 0) root.style.scrollBehavior = behaviorBeforeHold
  }
}

/**
 * Lenis kurar + istek-üzerine sürücüye bağlar; temizlik döner.
 * @param {typeof import('lenis').default} Lenis dinamik import edilen sınıf
 * @param {{ ticker?: { add: Function, remove: Function }, onScroll?: () => void }} [deps]
 *   ticker varsayılanı createRafTicker(); onScroll isteğe bağlı (Lenis 'scroll' olayı)
 * @returns {{ lenis: object, driver: ReturnType<typeof createLenisDriver>, destroy: () => void }}
 */
export function startSmoothScroll(Lenis, { ticker = createRafTicker(), onScroll } = {}) {
  const lenis = new Lenis({ autoRaf: false, lerp: 0.1 })
  const driver = createLenisDriver(lenis, ticker)
  if (onScroll) lenis.on('scroll', onScroll)
  // Lenis yalnız tekerleği yumuşatır (dokunuş/klavye native) → uyandırıcı tekerlek.
  // Kullanıcı tekerleği programatik inişin hedefini devralır (çözücü bırakılır).
  const onUserWheel = () => {
    driver.disarm()
    driver.wake()
  }
  lenis.on('virtual-scroll', onUserWheel)
  const wakeOpts = { passive: true, capture: true }
  window.addEventListener('wheel', onUserWheel, wakeOpts)
  // Lenis scroll'u sahiplenirken native smooth ile çift-animasyon olmasın.
  const releaseInstant = holdInstantScroll()

  const destroy = () => {
    window.removeEventListener('wheel', onUserWheel, wakeOpts)
    driver.stop()
    if (onScroll) lenis.off('scroll', onScroll)
    lenis.off('virtual-scroll', onUserWheel)
    lenis.destroy()
    releaseInstant()
  }
  return { lenis, driver, destroy }
}
