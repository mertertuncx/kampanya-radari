/* ============================================================
   WebGL render-loop denetleyicisi (three.js katmanları için ortak).
   Döngü yalnız TÜM kapılar açıkken kare ister. Kapılar adlandırılmış
   bayraklardır; standart olanlar:
     hidden    — sekme gizli (visibilitychange)
     offscreen — tuval görünür alanın dışında (IntersectionObserver, pay 0)
     lost      — WebGL bağlamı kayboldu (webglcontextlost → restored)
     compiling — shader'lar paralel derleniyor (ilk kare ana iş parçacığını
                 senkron derlemeyle kilitlemesin)
   continuous=true  → animasyonlu mod: her kare çizer.
   continuous=false → statik mod (reduced-motion YA DA yazılım rasterleştirici,
                      bkz. webgl-support.js animates3D): yalnız requestDraw
                      sonrası TEK kare çizip PARK eder (boşa 60fps dönmez).
                      render() `true` dönerse sınırlı bir geçiş (ör. evrenin
                      intro uçuşu) sürüyor demektir → bir kare daha istenir;
                      geçiş bitince (render `true` dönmeyince) yine park eder.
   prewarm() → tuval ekrana girmeden hemen önce TEK kare (offscreen kapısını
   yok sayar, diğerlerine uyar): kaydırınca boş/bayat tuval görünmez, ama
   sürekli döngü ancak tuval GERÇEKTEN ekrandayken döner. Statik modda yalnız
   bekleyen bir çizim varsa ısıtır (çizilecek yeni bir şey yoksa rAF istemez).
   "Yakın" durumu kalıcıdır (cancelPrewarm'a dek): başka bir kapı (ör. derleme)
   ısıtmayı tuttuysa o kapı açılınca ısıtma yapılır.
   render() fırlatırsa döngü durur ve onError bir kez çağrılır (kare başına
   hata yağmuru yok). DOM'suz saf mantık → birim testli (tests/render-loop).
   ============================================================ */

/**
 * @param {{
 *   render: (time: number) => boolean | void,
 *   continuous: boolean,
 *   raf?: (cb: FrameRequestCallback) => number,
 *   caf?: (id: number) => void,
 *   onError?: (err: unknown) => void,
 * }} opts
 * @returns {{
 *   requestDraw: () => void,
 *   prewarm: () => void,
 *   cancelPrewarm: () => void,
 *   setGate: (name: string, closed: boolean) => void,
 *   stop: () => void,
 * }}
 */
export function createRenderLoop({
  render,
  continuous,
  raf = (cb) => requestAnimationFrame(cb),
  caf = (id) => cancelAnimationFrame(id),
  onError,
}) {
  const closed = new Set()
  let alive = true
  let dirty = false
  let frameId = 0
  let near = false // tuval ön-ısıtma payında (bindVisibilityGates)

  const canRun = () => alive && closed.size === 0
  // Ön-ısıtma yalnız "ekran dışı" kapısını aşabilir (gizli sekme/kayıp bağlam/
  // derleme sürerken ASLA çizmez).
  const canWarm = () => alive && [...closed].every((g) => g === 'offscreen')

  const cancel = () => {
    if (frameId) caf(frameId)
    frameId = 0
  }

  const stop = () => {
    alive = false
    cancel()
  }

  /** Bir kare çizer; fırlatırsa döngüyü durdurur. Başarılıysa true.
   *  render `true` dönerse (geçiş sürüyor) çizim bekler kalır → statik modda
   *  bir kare daha; sürekli modda dönüş değeri önemsizdir. */
  const drawSafely = (time) => {
    dirty = false
    try {
      if (render(time) === true) dirty = true
      return true
    } catch (err) {
      stop()
      onError?.(err)
      return false
    }
  }

  const frame = (time) => {
    frameId = 0
    if (!canRun()) return
    if (!continuous && !dirty) return // park: requestDraw yeniden zamanlar
    if (drawSafely(time) && (continuous || dirty)) frameId = raf(frame)
  }

  const warmFrame = (time) => {
    frameId = 0
    if (!canWarm()) return
    if (drawSafely(time) && (continuous || dirty) && canRun()) frameId = raf(frame)
  }

  const schedule = () => {
    if (!frameId && canRun()) frameId = raf(frame)
  }

  /** Tuval ekrana yakın ama dışındayken TEK kare (yalnız offscreen kapısı kapalıysa). */
  const warm = () => {
    if (!near || frameId || canRun() || !canWarm()) return
    if (!continuous && !dirty) return // statik: son kare hâlâ geçerli, boş rAF yok
    frameId = raf(warmFrame)
  }

  /** Gerçek döngü açıksa kare iste; değilse (yalnız ekran dışı) yakınsa ısıt. */
  const kick = () => {
    if (canRun()) schedule()
    else warm()
  }

  const requestDraw = () => {
    dirty = true
    kick()
  }

  // `near` kalıcı durumdur (tek seferlik değil): yakınken derleme/gizli sekme/
  // kayıp bağlam ısıtmayı tutarsa, o kapı açılınca ısıtma YİNE yapılır (eskiden
  // derleme sürerken gelen ön-ısıtma düşüyordu → kaydırınca boş tuval).
  const prewarm = () => {
    near = true
    if (continuous || dirty) kick()
  }

  const cancelPrewarm = () => {
    near = false
  }

  const setGate = (name, isClosed) => {
    if (closed.has(name) === isClosed) return
    if (isClosed) {
      closed.add(name)
      cancel()
    } else {
      closed.delete(name)
      if (continuous || dirty) kick()
    }
  }

  return { requestDraw, prewarm, cancelPrewarm, setGate, stop }
}

/** Sürekli döngü kapısı: tuval GERÇEKTEN görünür alana girince açılır (pay yok —
 *  eskiden 120px pay, ekranda 0px görünen hero'yu 60fps çizdiriyordu). */
const ONSCREEN_MARGIN = '0px'
/** Ön-ısıtma payı: tuval ekrana bu kadar yaklaşınca TEK kare hazırlanır. */
const PREWARM_MARGIN = '120px'

/**
 * Döngünün `hidden` + `offscreen` kapılarını DOM'a bağlar (+ ekrana yaklaşırken
 * tek kare ön-ısıtma). IO yoksa (eski tarayıcı) yalnız sekme görünürlüğü izlenir.
 * @param {Element} el izlenecek eleman (tuval kabı)
 * @param {{ setGate: Function, prewarm?: Function, cancelPrewarm?: Function }} loop
 * @returns {() => void} temizlik
 */
export function bindVisibilityGates(el, loop) {
  const onVisibility = () => loop.setGate('hidden', document.hidden)
  document.addEventListener('visibilitychange', onVisibility)
  onVisibility()

  const observers = []
  if (typeof IntersectionObserver !== 'undefined') {
    observers.push(
      observeLast(el, ONSCREEN_MARGIN, (inView) => loop.setGate('offscreen', !inView)),
    )
    if (loop.prewarm) {
      observers.push(
        observeLast(el, PREWARM_MARGIN, (near) => {
          if (near) loop.prewarm()
          else loop.cancelPrewarm?.()
        }),
      )
    }
  }

  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    observers.forEach((io) => io.disconnect())
  }
}

/** Tek elemanı izler; her bildirimde EN SON kesişim durumunu iletir. */
function observeLast(el, rootMargin, onChange) {
  const io = new IntersectionObserver(
    (entries) => {
      const last = entries[entries.length - 1]
      if (last) onChange(last.isIntersecting)
    },
    { rootMargin },
  )
  io.observe(el)
  return io
}

/**
 * devicePixelRatio değişimini izler (pencere başka DPR'lı ekrana taşındı ya da
 * tarayıcı yakınlaştırması). CSS boyutu değişmediğinde ResizeObserver ATEŞLENMEZ;
 * `(resolution: Xdppx)` sorgusu her değişimde yeni değerle yeniden kurulur.
 * @param {(dpr: number) => void} onChange
 * @returns {() => void} temizlik
 */
export function watchPixelRatio(onChange) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  let mql = null
  const arm = () => {
    mql = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    mql.addEventListener('change', onFire, { once: true })
  }
  const onFire = () => {
    arm()
    onChange(window.devicePixelRatio || 1)
  }
  arm()
  return () => mql?.removeEventListener('change', onFire)
}

/**
 * WebGL bağlam kaybı: preventDefault (tarayıcı geri yükleyebilsin) + döngüyü
 * durdur; geri yüklenince three.js GL durumunu kendisi yeniden kurar → döngü
 * sürer. Çağıran onLost/onRestored ile görsel geri düşüşü (fallback) yönetir.
 * @param {HTMLCanvasElement} canvas
 * @param {{ setGate: Function, requestDraw: Function }} loop
 * @param {{ onLost?: () => void, onRestored?: () => void }} [hooks]
 * @returns {() => void} temizlik
 */
export function bindContextLoss(canvas, loop, { onLost, onRestored } = {}) {
  const lost = (e) => {
    e.preventDefault()
    loop.setGate('lost', true)
    onLost?.()
  }
  const restored = () => {
    loop.setGate('lost', false)
    loop.requestDraw()
    onRestored?.()
  }
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restored)
  return () => {
    canvas.removeEventListener('webglcontextlost', lost)
    canvas.removeEventListener('webglcontextrestored', restored)
  }
}
