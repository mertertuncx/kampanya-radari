/* ============================================================
   Yapışkan üst katman (sticky header + yapışan Toolbar) ölçümü — klavye odağı
   ve programatik kaydırma, odaklanan/hedeflenen öğeyi bu katmanın ALTINA koyar
   (WCAG 2.4.11 Focus Not Obscured). Sabit "100px" yerine GERÇEK yükseklik:
   masaüstünde başlık 61px + araç çubuğu 118px, mobilde açılır panel daha da uzun.
   ============================================================ */

const HEADER_SELECTOR = '.site-header'
const TOOLBAR_ID = 'filtreler'
/** Odak/kaydırma hedefi ile yapışkan katman (ve görünüm altı) arasındaki nefes. */
export const FOCUS_GAP_PX = 16
/** Ölçülemeyen ortamda (başlık yok) güvenli başlık payı. */
const HEADER_FALLBACK_PX = 64
/** Yapışkan kutu sticky top'una bu kadar yakınsa yapışık sayılır (alt-piksel yuvarlama). */
const STUCK_TOLERANCE_PX = 1

/**
 * Toolbar, kendi kapsayıcısı (main) içinde KENDİSİNDEN SONRA gelen öğeler
 * görünürken yapışık durur → o öğelerin üstünü örter.
 */
function coveredByToolbar(toolbar, el) {
  if (toolbar.contains(el)) return false
  const follows = toolbar.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING
  return Boolean(follows) && Boolean(toolbar.parentElement?.contains(el))
}

/**
 * `el` görünür alana getirildiğinde üstünü örtecek yapışkan katmanın yüksekliği (px).
 * @param {Element|null} el
 * @returns {number}
 */
export function stickyChromeHeight(el) {
  if (typeof document === 'undefined') return 0
  const header = document.querySelector(HEADER_SELECTOR)
  const headerH = header ? header.getBoundingClientRect().height : HEADER_FALLBACK_PX
  const toolbar = document.getElementById(TOOLBAR_ID)
  if (!toolbar || !el || !coveredByToolbar(toolbar, el)) return headerH
  return headerH + toolbar.getBoundingClientRect().height
}

/** Hesaplanmış px dizgesinin sayısı (sayı değilse 0). */
const pxOf = (value) => {
  const n = parseFloat(value)
  return Number.isFinite(n) ? n : 0
}

/** Yapışkan öğenin hesaplanmış `top`u (px); `auto` / sayı değil → null. */
function stickyTopOf(el) {
  const n = parseFloat(getComputedStyle(el).top)
  return Number.isFinite(n) ? n : null
}

/**
 * Örtülmemiş bandın ÜST sınırı (görünüm px'i; saf — birim testli). Araç
 * çubuğundan SONRAKİ hedeflerde çubuğun YAPIŞIK son hâli esas alınır: krom alt
 * kenarı = max(başlık, çubuğun sticky top'u + yüksekliği). Nefes payı, hedefin
 * çubuğun AKIŞTAKİ alt kenarına uzaklığıyla sınırlanır: çubuğa bitişik hedef
 * (ızgara bölümü) çubuk yapışınca zaten hemen altındadır; tam 16px için çubuğun
 * yapışmadan ÖNCE durması gerekir ve boşluk başlık ile çubuk ARASINA düşerdi
 * (başlık 61 → çubuk 77 → ızgara 149). İçerideki hedefler (kartlar) tam nefes alır.
 * @param {{ headerH: number, toolbarStuckBottom?: number|null,
 *   distanceBelowToolbar?: number, gap?: number }} m
 *   toolbarStuckBottom: null → hedefi çubuk örtmez (çubuktan önce / çubuğun içinde)
 * @returns {number}
 */
export function bandTopBelowChrome({
  headerH,
  toolbarStuckBottom = null,
  distanceBelowToolbar = Infinity,
  gap = FOCUS_GAP_PX,
}) {
  if (toolbarStuckBottom == null) return headerH + gap
  const chrome = Math.max(headerH, toolbarStuckBottom)
  return chrome + Math.min(gap, Math.max(0, distanceBelowToolbar))
}

/**
 * Araç çubuğunun AKIŞTAKİ üst kenarı (görünüm koordinatı). Yapışmamışken kutunun
 * kendisi; yapışıkken kutu ötelenmiştir (offsetTop da ötelemeyi içerir) → önceki
 * kardeşin dönüşümsüz alt kenarı + aradaki (çöken) dış boşluk. Ölçülemezse null.
 */
function toolbarFlowTop(toolbar) {
  const top = toolbar.getBoundingClientRect().top
  const stickyTop = stickyTopOf(toolbar)
  if (stickyTop == null || top > stickyTop + 0.5) return top
  const prev = toolbar.previousElementSibling
  if (!(prev instanceof HTMLElement) || !prev.offsetParent) return null
  const margin = Math.max(pxOf(getComputedStyle(prev).marginBottom), pxOf(getComputedStyle(toolbar).marginTop))
  return layoutRect(prev).bottom + margin
}

/**
 * `el` için örtülmemiş bandın üst sınırı (görünüm px'i): programatik iniş
 * (scrollToId, çapa) ve klavye odağı açığa alma AYNI kuralı kullanır → iniş sonrası
 * odak düzeltmesi ikinci bir kaydırma yapmaz.
 * @param {Element|null} el
 * @returns {number}
 */
export function chromeBandTop(el) {
  if (typeof document === 'undefined') return 0
  const header = document.querySelector(HEADER_SELECTOR)
  const headerH = header ? header.getBoundingClientRect().height : HEADER_FALLBACK_PX
  const toolbar = document.getElementById(TOOLBAR_ID)
  if (!toolbar || !el || !coveredByToolbar(toolbar, el)) return bandTopBelowChrome({ headerH })
  const toolbarH = toolbar.getBoundingClientRect().height
  const flowTop = toolbarFlowTop(toolbar)
  return bandTopBelowChrome({
    headerH,
    toolbarStuckBottom: (stickyTopOf(toolbar) ?? headerH) + toolbarH,
    distanceBelowToolbar: flowTop == null ? Infinity : layoutRect(el).top - (flowTop + toolbarH),
  })
}

/** Görünümün ALTINA sabitlenen katmanlar (ör. PDF yükleme uyarısı) bu özniteliği taşır. */
export const BOTTOM_OVERLAY_SELECTOR = '[data-bottom-overlay]'

/**
 * Alttaki sabit katmanların görünümün altından örttüğü yükseklik (saf — birim testli).
 * Görünür (yüksekliği olan, görünüme taşan) katmanlardan en yükseği alınır.
 * @param {Array<{top:number, bottom:number}>} rects görünüm koordinatı
 * @param {number} viewportH
 * @returns {number}
 */
export function coveredFromBottom(rects, viewportH) {
  return rects.reduce((max, r) => {
    const visible = r.bottom > r.top && r.top < viewportH && r.bottom > 0
    return visible ? Math.max(max, viewportH - Math.max(0, r.top)) : max
  }, 0)
}

/**
 * Hesaplanmış `transform` dizgesinin dikey ötelemesi (px; saf — birim testli).
 * `none`/tanınmayan → 0. matrix(a,b,c,d,e,f) → f; matrix3d(…16) → 14. değer.
 * @param {string|null|undefined} transform getComputedStyle(el).transform
 * @returns {number}
 */
export function translateYOf(transform) {
  const match = /^matrix(3d)?\(([^)]*)\)$/.exec(transform ?? '')
  if (!match) return 0
  const values = match[2].split(',').map(Number)
  const ty = match[1] ? values[13] : values[5]
  return Number.isFinite(ty) ? ty : 0
}

/** Katmanın dönüşümsüz kutusu: giriş animasyonunun translateY'si düşülür (uyarı
 *  bağlandığı karede 8px aşağıda başlar; ölçü animasyon bitince de doğru kalsın). */
function untranslatedRect(el) {
  const rect = el.getBoundingClientRect()
  const ty = translateYOf(getComputedStyle(el).transform)
  return { top: rect.top - ty, bottom: rect.bottom - ty }
}

/**
 * Görünümün altında odağı örtebilecek sabit katmanların toplam payı (px).
 * @param {Element|null} [skip] ölçüme katılmayacak katman (ör. ayrılmakta olan)
 * @returns {number}
 */
export function bottomOverlayHeight(skip = null) {
  if (typeof document === 'undefined') return 0
  const rects = [...document.querySelectorAll(BOTTOM_OVERLAY_SELECTOR)]
    .filter((el) => el !== skip)
    .map(untranslatedRect)
  return coveredFromBottom(rects, window.innerHeight)
}

/**
 * Odak, alttaki sabit katmanın örttüğü şeride (nefes payı dahil) giriyor mu
 * (saf — birim testli)? Görünümün tümüyle dışındaki odak (kullanıcı başka yere
 * kaydırmış) için false: katman belirince ya da boyu değişince yalnız GERÇEKTEN
 * arkasında kalan odak kaydırılır, sayfa durup dururken sıçramaz.
 * @param {{top:number, bottom:number}} rect odaklı öğe (görünüm koordinatı)
 * @param {number} bandBottom örtülmemiş bandın alt sınırı (katman üstü − nefes)
 * @param {number} viewportH
 * @returns {boolean}
 */
export function hiddenBehindBottom(rect, bandBottom, viewportH) {
  return rect.bottom > bandBottom && rect.top < viewportH && rect.bottom > 0
}

/**
 * Öğenin ait olduğu en yakın yapışkan/sabit katman (başlık, araç çubuğu, atlama
 * bağlantısı; öğenin kendisi dahil) — yoksa null. Bunlar üstten örtülmez.
 * @param {Element} el
 * @returns {Element|null}
 */
export function pinnedLayerOf(el) {
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    const { position } = getComputedStyle(node)
    if (position === 'fixed' || position === 'sticky') return node
  }
  return null
}

/** Öğe yapışkan/sabit bir katmanın parçası mı? */
export function isInPinnedLayer(el) {
  return pinnedLayerOf(el) !== null
}

/**
 * Sayfa kaydırmasının bir sabit/yapışkan katmanı daha NE KADAR yukarı taşıyabileceği
 * (px; saf — birim testli). Sabit katman ve YAPIŞIK yapışkan katman kaydırmayla
 * kımıldamaz → 0: kaydırmak odağı uyarının arkasından çıkaramaz, yalnız sayfayı
 * kaydırır (568×320'de yapışık açık filtre panelinde her Tab 11–64px kaydırıp
 * paneli 120px eşiğinde kapatıyordu). Akıştaki yapışkan katman yapışana dek
 * (üst − sticky top) içerik gibi kayar; iç kaydırma kabındaki ya da `top`suz
 * yapışkan katman sayfayla serbest kayar → sınırsız.
 * @param {{ position: string, rectTop: number, stickyTop: number|null, pageScroller: boolean }} m
 * @returns {number}
 */
export function pinnedScrollRoom({ position, rectTop, stickyTop, pageScroller }) {
  if (position === 'fixed') return 0
  if (!pageScroller || stickyTop == null) return Infinity
  const room = rectTop - stickyTop
  // ≤ 1px: yapışık say (useFilterPanel isStuck ile aynı tolerans; WebKit yapışık
  // çubuğu 60.x'e yuvarlıyor → her Tab 1px kaydırıyordu).
  return room <= STUCK_TOLERANCE_PX ? 0 : room
}

/** Yapışkan katman SAYFAYA mı yapışır (arada kaydırma kabı oluşturan taşma yok)? */
function sticksToPage(node) {
  for (let p = node.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(p)
    if (![overflowX, overflowY].every((v) => v === 'visible' || v === 'clip')) return false
  }
  return true
}

/**
 * DOM: sayfa kaydırmasının `layer`ı daha ne kadar yukarı taşıyabileceği (px).
 * @param {Element} layer pinnedLayerOf sonucu
 * @returns {number}
 */
export function pinnedRoom(layer) {
  return pinnedScrollRoom({
    position: getComputedStyle(layer).position,
    rectTop: layer.getBoundingClientRect().top,
    stickyTop: stickyTopOf(layer),
    pageScroller: sticksToPage(layer),
  })
}

/**
 * Alttaki katman açıkken içerik kökü (#root) boy değiştirince odağın yeniden
 * denetlenip denetlenmeyeceği (DOM'suz — birim testli). Kural: son açığa almadan
 * beri kaydırma olduysa (kullanıcı ya da tarayıcının kaydırma çapası: scrollY
 * bizim bıraktığımız yerden saptı) içerik-boyu denetimleri BİR SONRAKİ klavye
 * focusin'ine dek kapalıdır. Eskiden yalnız İLK boy değişimi atlanıyor, ikincisi
 * kullanıcının uyarının arkasına kaydırdığı odağı geri çekiyordu.
 * @param {number} y başlangıç konumu (scrollY)
 * @returns {{ settled: (y:number) => void, reopen: (y:number) => void, allows: (y:number) => boolean }}
 */
export function createRevealGate(y) {
  let atY = y
  let open = true
  return {
    /** Açığa alma / denetim bitti: konum bizim kararımız (kapalı kapıyı AÇMAZ). */
    settled(nextY) {
      atY = nextY
    },
    /** Klavye odağı ya da yeni katman: kapı açılır, taban burası. */
    reopen(nextY) {
      open = true
      atY = nextY
    },
    /** İçerik boyu değişti: yeniden denetlensin mi? Kaydırma görülürse kapı kapanır. */
    allows(nextY) {
      if (open && nextY !== atY) open = false
      return open
    },
  }
}

/**
 * Öğeyi örtülmemiş bant [bandTop, bandBottom] içine tamamen getirmek için
 * gereken dikey kaydırma (px; + aşağı). Zaten tümüyle görünürse 0. Üstten
 * örtülü ya da banttan uzunsa üst kenar hizalanır; yalnız alttan taşıyorsa en
 * küçük kaydırmayla alt kenar hizalanır (gereksiz sıçrama yok).
 * @param {{top:number, bottom:number}} rect
 * @param {number} bandTop
 * @param {number} bandBottom
 * @returns {number}
 */
export function revealDelta(rect, bandTop, bandBottom) {
  if (rect.top >= bandTop && rect.bottom <= bandBottom) return 0
  const tallerThanBand = rect.bottom - rect.top > bandBottom - bandTop
  if (rect.top < bandTop || tallerThanBand) return rect.top - bandTop
  return rect.bottom - bandBottom
}

/**
 * Öğenin DÖNÜŞÜMSÜZ yerleşim kutusu (görünüm koordinatı). getBoundingClientRect
 * henüz açılmamış bir kartın giriş kaymasını (data-reveal='false' →
 * translateY) içerir; odak o kartı açınca kart kayar ve hizalama bozulurdu.
 * offsetTop zinciri transform'u yok sayar; ara kaydırma kaplarının scrollTop'u düşülür.
 * @param {HTMLElement} el
 * @returns {{ top: number, bottom: number }}
 */
export function layoutRect(el) {
  let docTop = 0
  for (let node = el; node instanceof HTMLElement; node = node.offsetParent) {
    docTop += node.offsetTop + (node.offsetParent?.clientTop ?? 0)
  }
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    if (node !== document.documentElement) docTop -= node.scrollTop
  }
  const top = docTop - window.scrollY
  return { top, bottom: top + el.offsetHeight }
}
