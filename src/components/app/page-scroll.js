import { useEffect, useLayoutEffect } from 'react'
import { holdInstantScroll } from '../../motion/smooth-scroll.js'
import { chromeBandTop, layoutRect } from '../../motion/sticky-chrome.js'
import { onWebFontsChange, webFontsSettled } from '../../lib/fonts.js'

/**
 * Sayfa düzeyi kaydırma yardımcıları (App). Yapışkan katman ÖLÇÜMÜ tek kaynaktır:
 * motion/sticky-chrome.js (MotionProvider'ın odak/scrollToId payıyla aynı).
 *
 * - useStickyChromeVars: başlık + araç çubuğu yüksekliklerini html'e CSS
 *   değişkeni olarak yazar → base.css odaklanabilir öğelere `scroll-margin-top`
 *   verir (tarayıcının KENDİ odak kaydırması da kromun altına yerleşir).
 * - useInitialHashScroll: soğuk yüklemede `/#nabiz` gibi çapalara iner; yenilemede /
 *   geri-ileride kayıtlı kaydırma konumunu sayfa kendisi geri yükler (useRestoredScroll).
 */

const HEADER_SELECTOR = '.site-header'
const TOOLBAR_ID = 'filtreler'
const HEADER_FALLBACK_PX = 60
const HASH_ID = /^[A-Za-z][\w-]*$/
const CHROME_VARS = ['--sticky-header-h', '--sticky-toolbar-h', '--sticky-h']

const heightOf = (el) => (el ? el.getBoundingClientRect().height : 0)
const isSticky = (el) => Boolean(el) && getComputedStyle(el).position === 'sticky'

/**
 * html'e satır içi: --sticky-header-h, --sticky-toolbar-h (yapışkan değilse 0),
 * --sticky-h (toplam). Panel aç/kapa, kırılım, token şeridi → ResizeObserver.
 */
export function useStickyChromeVars() {
  useEffect(() => {
    const root = document.documentElement
    const header = document.querySelector(HEADER_SELECTOR)
    const toolbar = document.getElementById(TOOLBAR_ID)
    const write = () => {
      const headerH = Math.round(header ? heightOf(header) : HEADER_FALLBACK_PX)
      const toolbarH = Math.round(isSticky(toolbar) ? heightOf(toolbar) : 0)
      root.style.setProperty('--sticky-header-h', `${headerH}px`)
      root.style.setProperty('--sticky-toolbar-h', `${toolbarH}px`)
      root.style.setProperty('--sticky-h', `${headerH + toolbarH}px`)
    }
    write()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(write)
    for (const el of [header, toolbar]) if (el) ro.observe(el)
    // Kırılımda sticky ↔ statik değişebilir (boyut aynı kalsa da) → yeniden yaz.
    window.addEventListener('resize', write)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', write)
      for (const name of CHROME_VARS) root.style.removeProperty(name)
    }
  }, [])
}

/** scrollY bu kadar ardışık karede değişmezse kaydırma "durdu" sayılır (~160ms). */
const SETTLE_STILL_FRAMES = 10
/** Uzun/kesintisiz kaydırmada odak en geç bu kadar ms sonra taşınır. */
const SCROLL_SETTLE_MAX_MS = 1800
/** Lenis yumuşak inişi SÜRERKEN tavan: uzun iniş (lerp 0.1 kuyruğu ~1.6 s; takılan
 *  karede adım smooth-scroll.js MAX_STEP_MS'e kırpılır → yükte daha uzun) bitmeden
 *  odak taşınmaz. Yine de sonsuza dek beklenmez. */
const SMOOTH_SETTLE_MAX_MS = 5000
const USER_INPUTS = ['wheel', 'touchstart', 'keydown', 'pointerdown']

/**
 * Kare başına duruş kararı (saf — birim testli). Lenis yumuşak inişi sürerken
 * (`busy`) kare HAREKETLİ sayılır: lerp kuyruğu piksel altı adımlarla ilerler ve
 * scrollY karelerce aynı kalabilir; tavan da o sırada uzar. Eskiden 1800 ms tavanı
 * 5.6k px'lik inişin kuyruğunda doluyordu → odak (ve odak halkası) iniş bitmeden,
 * 2–5 px kala taşınıyor, sayfa odaktan SONRA kaymaya devam ediyordu.
 * `capped`: duruş değil TAVAN bitirdi — sayfa hâlâ kayıyor olabilir (focusWhenScrollSettles
 * o zaman inişi anında bitirir).
 * @param {{ y: number, lastY: number, stillFrames: number, busy: boolean, elapsedMs: number }} s
 * @returns {{ stillFrames: number, done: boolean, capped: boolean }}
 */
export function settleStep({ y, lastY, stillFrames, busy, elapsedMs }) {
  const still = busy || y !== lastY ? 0 : stillFrames + 1
  const capMs = busy ? SMOOTH_SETTLE_MAX_MS : SCROLL_SETTLE_MAX_MS
  const settled = still >= SETTLE_STILL_FRAMES
  const capped = !settled && elapsedMs >= capMs
  return { stillFrames: still, done: settled || capped, capped }
}

/** Lenis programatik (yumuşak) kaydırma yürütüyor mu? Lenis yoksa (RM/dokunmatik) false. */
const smoothScrollBusy = (lenisRef) => lenisRef?.current?.isScrolling === 'smooth'

/** Tek başına varsayılan eylemi olmayan tuşlar: Shift+Tab'da Tab'dan ÖNCE Shift'in
 *  keydown'ı gelir — bekleyen odak taşımasını o iptal etmemeli. */
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn', 'OS'])

/**
 * Odak taşıması BEKLERKEN gelen tuşun kararı (saf — birim testli):
 * - 'finish': Tab / Shift+Tab — kullanıcı sıralı gezinmeyi hedeften sürdürmek istiyor.
 *   Eskiden her tuş taşımayı iptal ediyordu: iniş bitmeden (yükte 5 s'yi aşıyor) basılan
 *   Tab odağı tetikten (atlama bağlantısı → başlıktaki wordmark; kapsam düğümü → sonraki
 *   düğüm) sürdürüyor, sayfa 5586'dan 2319'a geri zıplıyordu (WCAG 2.4.1 / 2.4.3).
 * - 'ignore': yalnız değiştirici tuş (MODIFIER_KEYS).
 * - 'cancel': başka her tuş (kaydırma tuşları dahil) — kullanıcının eylemi kazanır.
 * @param {string} key KeyboardEvent.key
 * @returns {'finish'|'ignore'|'cancel'}
 */
export function pendingFocusKeyAction(key) {
  if (key === 'Tab') return 'finish'
  return MODIFIER_KEYS.has(key) ? 'ignore' : 'cancel'
}

/** İniş tamam sayılan sapma (px; alt-piksel / yuvarlama). */
const LANDING_TOLERANCE_PX = 1
/** Anlık inişten sonra konumun korunduğu kare sayısı (guardLanding). */
const LANDING_GUARD_FRAMES = 5

/** `el`'in scrollToId ile AYNI iniş konumu: dönüşümsüz yerleşim + yapışkan kromun yapışık son hâli. */
const landingTopOf = (el) =>
  Math.min(maxScrollY(), Math.max(0, Math.round(window.scrollY + layoutRect(el).top - chromeBandTop(el))))

/**
 * Sürmekte olan inişi `el` için ANINDA bitirir (Lenis yumuşak inişi immediate scrollTo ile
 * durur; native yumuşak kaydırma anlık scrollTo ile kesilir). Atladıysa true.
 */
function finishLanding(el, lenisRef) {
  const top = landingTopOf(el)
  if (!smoothScrollBusy(lenisRef) && Math.abs(top - window.scrollY) <= LANDING_TOLERANCE_PX) return false
  jumpTo(top, lenisRef?.current ?? null)
  return true
}

/** Konum `drift` px geri alınınca odaklı öğe örtülmemiş bantta ve görünümde kalır mı? */
function focusVisibleAfter(drift) {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || el === document.body) return true
  const r = el.getBoundingClientRect()
  return r.top + drift >= chromeBandTop(el) - LANDING_TOLERANCE_PX && r.bottom + drift <= window.innerHeight
}

/**
 * Anlık inişten sonraki birkaç karede konumu korur. Native (CSS) yumuşak kaydırma sürerken
 * yapılan anlık kaydırmada Chromium'un bileşikleyicisi iptali bir commit SONRA alır ve o arada
 * ilerlettiği animasyon adımını yeni konumun ÜSTÜNE ekliyordu (ölçüm, Pixel 7: Tab → 6879 →
 * sonraki karede 7568 → odak bandına geri 7260 — aşağı-yukarı zıplama, 48 denemede 9). Sapma
 * rAF'te (boyamadan önce) geri alınır; yalnız odak inişte görünür kalacaksa — tarayıcının kendi
 * odak kaydırması (odak inişte görünmüyorsa) ezilmez. Kullanıcı girdisi korumayı keser.
 */
function guardLanding(el, lenisRef) {
  let left = LANDING_GUARD_FRAMES
  let raf = 0
  const stop = () => {
    cancelAnimationFrame(raf)
    for (const type of USER_INPUTS) window.removeEventListener(type, stop, true)
  }
  const frame = () => {
    const top = landingTopOf(el)
    const drift = window.scrollY - top
    if (Math.abs(drift) > LANDING_TOLERANCE_PX && focusVisibleAfter(drift)) jumpTo(top, lenisRef?.current ?? null)
    left -= 1
    if (left > 0) raf = requestAnimationFrame(frame)
    else stop()
  }
  for (const type of USER_INPUTS) window.addEventListener(type, stop, { capture: true, passive: true })
  raf = requestAnimationFrame(frame)
}

/**
 * Odağı `el`'e, sayfa kaydırması DURDUKTAN sonra (kaydırmadan) taşır. Önce odak
 * verilseydi MotionProvider odağı anında görünür alana iterdi (başlamış yumuşak
 * kaydırmayı keser, sonuç yanlış yerde kalırdı); durduktan sonra öğe zaten
 * örtülmemiş bantta → ek kaydırma yok. Duruş scroll OLAYIYLA değil kare başına
 * scrollY ile ölçülür: filtre View Transition'ı sırasında tarayıcı scroll olayı
 * atmıyor (sayfa kayarken bile); Lenis inişi sürerken ayrıca onun durumu sorulur
 * (settleStep). Bu arada kullanıcı kendisi kaydırır ya da bir tuşa basarsa odak
 * ELLENMEZ (kullanıcının eylemi kazanır) — Tab / Shift+Tab hariç (pendingFocusKeyAction):
 * o zaman iniş (`landOn` verildiyse) anında bitirilir ve odak HEMEN `el`'e taşınır; bu
 * dinleyici yakalama evresinde, tarayıcının Tab varsayılan eyleminden ÖNCE koşar →
 * sıradaki odak `el`'den seçilir.
 * Tavan dolduğunda iniş hâlâ sürüyorsa (yükte Lenis kuyruğu 5 s'yi aşıyor) AYNI 'finish'
 * yolu koşar: eskiden odak iniş SÜRERKEN taşınıyordu (252 px kala), sonra gelen Tab'ın
 * odak kaydırması 193 px aşıp hâlâ süren iniş sayfayı geri çekiyordu (yön dönüşü).
 * Dönen tutamacın `finish()`ı aynı 'finish' yolunu dışarıdan koşar (bekleme sürüyorsa):
 * Tab, bu dinleyici bağlanmadan ÖNCE geldiyse (View Transition güncellemesi beklenirken —
 * withTransition) çağıran onu iletir.
 * @param {HTMLElement|null} el
 * @param {{ current: object | null } | null} [lenisRef] useMotion().lenis
 * @param {{ landOn?: HTMLElement|null }} [opts] landOn: programatik inişin hedefi (scrollToId)
 * @returns {{ finish: () => void }}
 */
export function focusWhenScrollSettles(el, lenisRef = null, { landOn = null } = {}) {
  if (!el) return { finish: () => {} }
  const startedAt = performance.now()
  let state = { lastY: window.scrollY, stillFrames: 0 }
  let raf = 0
  let pending = true
  const cleanup = () => {
    pending = false
    cancelAnimationFrame(raf)
    for (const type of USER_INPUTS) window.removeEventListener(type, onUserInput, true)
  }
  /** Sürmekte olan inişi anında bitirip korur, sonra odağı taşır (Tab ve tavan yolu). */
  const landAndFocus = () => {
    if (landOn && finishLanding(landOn, lenisRef)) guardLanding(landOn, lenisRef)
    el.focus({ preventScroll: true })
  }
  function onUserInput(e) {
    const action = e.type === 'keydown' ? pendingFocusKeyAction(e.key) : 'cancel'
    if (action === 'ignore') return
    cleanup()
    if (action === 'finish') landAndFocus()
  }
  const frame = () => {
    const y = window.scrollY
    const busy = smoothScrollBusy(lenisRef)
    const step = settleStep({ ...state, y, busy, elapsedMs: performance.now() - startedAt })
    state = { lastY: y, stillFrames: step.stillFrames }
    if (!step.done) {
      raf = requestAnimationFrame(frame)
      return
    }
    cleanup()
    if (step.capped) landAndFocus()
    else el.focus({ preventScroll: true })
  }
  for (const type of USER_INPUTS) window.addEventListener(type, onUserInput, { capture: true, passive: true })
  raf = requestAnimationFrame(frame)
  return {
    finish: () => {
      if (!pending) return
      cleanup()
      landAndFocus()
    },
  }
}

/** Tarayıcının kaydırma konumunu GERİ YÜKLEDİĞİ gezinme mi (yenileme / geri-ileri)?
 *  Soğuk yükleme çapası buna dokunmaz; ızgara bu gezinmelerde ertelenmeden çizilir. */
export function isRestoredNavigation() {
  const [nav] = performance.getEntriesByType?.('navigation') ?? []
  return nav?.type === 'reload' || nav?.type === 'back_forward'
}

/** ANINDA `top`a kaydırır. Lenis'in `immediate` yolu kendi sürücüsünü beklemez
 *  (senkron) ve iç durumunu eşitler; önce resize(): Lenis sınırı ~250ms gecikmeyle
 *  önbellekler, az önce büyüyen belgede bayat sınır hedefi kırpardı. */
function jumpTo(top, lenis) {
  if (!lenis) {
    window.scrollTo({ top, behavior: 'instant' })
    return
  }
  lenis.resize()
  lenis.scrollTo(top, { immediate: true, force: true })
}

/** `el`'in üstü yapışkan katmanın (yapışık son hâli) hemen altına gelecek şekilde
 *  ANINDA kaydırır — scrollToId ve odak açığa almayla aynı kural (chromeBandTop). */
function jumpBelowChrome(el, lenis) {
  jumpTo(Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - chromeBandTop(el))), lenis)
}

/*
 * Yenileme / geri-ileri: KAYIT VARSA kaydırma konumunu sayfa KENDİSİ geri yükler
 * (history.scrollRestoration = 'manual', modül değerlendirilirken — ilk render'dan
 * önce). Neden tarayıcıya bırakılmıyor: Chrome kendi kayıtlı PİKSEL konumunu yükleme
 * (load) olayında YENİDEN uygular (programatik kaydırma "kullanıcı kaydırdı" sayılmaz).
 * Önceki sayfa dipte daha kısaysa (ızgara henüz boşta önceden çizilmemiş: End → F5)
 * o piksel artık dip değildir: eski tamamlama dibe indiriyor, load'da sayfa 1.0–2.4k px
 * yukarı sıçrıyordu; load tamamlamayla aynı karede ya da 3 s penceresinden sonra
 * gelince hiç tamamlanmıyordu. 'manual' ile tarayıcı bu yüklemede HİÇ geri yüklemez →
 * tek sahip, yarış yok. Ölçüm (yalın sayfa, load bekletilerek): Chromium 'auto' → sayfa
 * 9000'e kaydırsa da load'da kendi 5000'ini yeniden uyguluyor; 'manual' → 9000 kalıyor.
 * WebKit load'da yeniden uygulamıyor; 'manual' orada da yalnız bizim inişimizi bırakır.
 * Kayıt yoksa (depolama kapalı / başka adres) 'auto': geri yüklemeyi tarayıcı yapar.
 * 'manual' geçmiş girdisinde KALIR; her yükleme kararını burada yeniden verir. Pencere
 * kapanıp load GEÇTİKTEN sonra 'auto'ya dönülür (returnRestorationAfterLoad): load'dan
 * önce dönülseydi Chrome bekleyen kendi geri yüklemesini load'da yapardı; hiç dönülmeyince
 * de sonraki çapa gezinmesi + Geri konumu geri yüklemiyordu (1000 → #resmi 8481 → 8481).
 *
 * Kayıtlar GEÇMİŞ GİRDİSİ başınadır (history.state'teki girdi kimliği): aynı adresli iki
 * girdi (/ → başka sayfa → / yeni girdi) tek kaydı paylaşınca geri-geri A'ya C'nin konumu
 * (5000 yerine 1000) uygulanıyordu. Kimlik modül değerlendirilirken replaceState ile
 * (mevcut durum korunarak) verilir; ölçüm (yalın sayfa): Chromium ve WebKit kendi geri
 * yüklemesini ve durumu yenileme + geri-ileride korur. pagehide'da verilen kimliği
 * Chromium yenilemede DÜŞÜRÜYOR → kimlik değerlendirmede ve hashchange'de (çapa yeni girdi
 * açar) verilir. Girdinin kaydı yoksa 'auto': o girdiyi tarayıcı kendisi geri yükler.
 */
const RESTORE_KEY = 'kampanya-radari:scroll'
/** history.state içinde girdi kimliğinin anahtarı (useCampaignFilters durumu korur). */
const ENTRY_STATE_KEY = 'kampanyaRadariEntry'
/** Saklanan girdi kaydı sayısı (en yeniler; sekme başına sessionStorage). */
const RESTORE_MAX_ENTRIES = 30
/** Dip niyeti: sayfa kullanıcının ALTINDA büyüdükten sonra en çok bu kadar ms sürer. */
const BOTTOM_INTENT_MS = 1000
/** Kayıt yokken (geri yüklemeyi tarayıcı yapar) anlık kaydırma bu kadar ms tutulur. */
const RESTORE_WINDOW_MS = 3000
/** Yükleme olayından sonra belge bu kadar ms VE bu kadar kare büyümezse pencere kapanır:
 *  geç büyüme (görsel/font) dip izlemesinde yakalanır; rAF aç kalsa da kare şartı. */
const RESTORE_QUIET_MS = 400
const RESTORE_SETTLE_FRAMES = 10
/** Pencere en çok bu kadar ms açık kalır (load asılı kalsa da — ör. harici font). */
const RESTORE_MAX_MS = 8000
/** Konum karşılaştırmasında alt-piksel / yuvarlama payı. */
const RESTORE_EPSILON_PX = 1
const maxScrollY = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
const pageKey = () => `${window.location.pathname}${window.location.search}`
const near = (a, b) => Math.abs(a - b) <= RESTORE_EPSILON_PX

/**
 * Geri yükleme penceresinde bir yerleşim adımının kararı (saf — birim testli).
 * - Dipte kaydedildiyse (Infinity) pencere boyunca DİP izlenir: sayfa büyüdükçe dibe.
 * - Ara konum belgeye henüz SIĞMIYORSA tarayıcı gibi HEMEN kırpılmış (dipte) inilir ve
 *   sayfa büyüdükçe dip izlenir; konum sığınca TEK düzeltmeyle ona inilir, pencere kapanır.
 *   Eskiden sığana dek tepede (y=0) bekleniyordu: hedefin yanındaki ertelenmiş gövde
 *   (.resmi__body, content-visibility) görünüme hiç girmediği için çizilmiyor, belge
 *   büyümüyor, hedef hiç sığmıyordu → tepe 0.4–3.7 s görünüp pencere kapanınca 400–1100 px
 *   kısa iniliyordu. Dipte inmek o gövdeyi görünüme alır → çizilir → hedef sığar.
 * - Son adımda dipteysek (biz bıraktık) konum oynasa da izlenir: iki RO geri çağrısı
 *   arasında belge önce kısalıp (tarayıcı konumu kırptı: 12372 → 12348) sonra büyüyebiliyor
 *   (+1299, .resmi__body). Dipte değilken konum bizim bıraktığımız yerden oynadıysa el
 *   çekilir. İzlemeyi ayrıca kullanıcı girdisi HEMEN keser (startRestore).
 * @param {{ savedY: number, y: number, lastY: number, prevMaxY: number, maxY: number }} m
 * @returns {{ to: number|null, done: boolean, landed: boolean }}
 *   to = gidilecek scrollY (yoksa null); done = pencere kapanabilir; landed = hedefe inildi
 */
export function restoreStep({ savedY, y, lastY, prevMaxY, maxY }) {
  const pinned = lastY >= prevMaxY - RESTORE_EPSILON_PX
  if (!near(y, lastY) && !pinned) return { to: null, done: true, landed: false }
  const toBottom = savedY === Infinity
  const reachable = toBottom || maxY >= savedY - RESTORE_EPSILON_PX
  const goal = Math.min(savedY, maxY)
  return { to: near(y, goal) ? null : goal, done: reachable && !toBottom, landed: reachable }
}

/**
 * Pencere kapanabilir mi (saf)? Yükleme olayı geçti ve belge hem RESTORE_QUIET_MS hem
 * RESTORE_SETTLE_FRAMES kare boyunca büyümedi.
 * @param {{ loaded: boolean, stillFrames: number, quietMs: number }} s
 */
export function restoreSettled({ loaded, stillFrames, quietMs }) {
  return loaded && stillFrames >= RESTORE_SETTLE_FRAMES && quietMs >= RESTORE_QUIET_MS
}

/**
 * Dip niyeti hâlâ geçerli mi (saf)? Kullanıcının son kaydırması dipte bitti (`bottomY`),
 * konum o zamandan beri aynı ve sayfa kullanıcının ALTINDA en çok BOTTOM_INTENT_MS önce
 * büyüdü (`grewAt`). Ölçülen yarış yalnız budur: dipteki ertelenmiş gövde F5'ten hemen
 * önce / boşaltma anında açılıyordu. Süresiz niyet, büyümeden SANİYELER sonra basılan F5'te
 * kullanıcının baktığı ara konumu atlayıp 1.0–1.3k px aşağı (dibe) açıyordu. Konum
 * değiştiyse (kaydırma olayı henüz gelmemiş, aç kalan kare) niyet yoktur.
 * @param {{ bottomY: number|null, y: number, grewAt: number|null, now: number }} s
 */
export function bottomIntentHolds({ bottomY, y, grewAt, now }) {
  if (bottomY == null || grewAt == null) return false
  return near(y, bottomY) && now - grewAt <= BOTTOM_INTENT_MS
}

/**
 * Girdi kaydı ekler/yeniler (saf): aynı kimliğin eski kaydı düşer, en yeni sonda,
 * en çok `max` kayıt.
 * @param {Array<{id: string}>} entries
 * @param {{ id: string, key: string, y: number, atBottom: boolean }} record
 */
export function putRecord(entries, record, max = RESTORE_MAX_ENTRIES) {
  return [...entries.filter((r) => r?.id !== record.id), record].slice(-max)
}

/**
 * Bu girdinin (kimlik + adres) kayıtlı hedefi (saf); yoksa null. Dipteyken kaydedildiyse
 * hedef "dip"tir (Infinity): yeniden yüklemede sayfa boyu birkaç yüz px farklı
 * çıkabilir (önceden çizilmemiş ızgara, geç görseller) — kullanıcının niyeti sayfanın sonu.
 * @param {Array<{ id: string, key: string, y: number, atBottom?: boolean }>} entries
 * @param {{ id: string, key: string }} entry
 * @returns {number|null}
 */
export function targetFor(entries, { id, key }) {
  const rec = entries.find((r) => r?.id === id && r.key === key && Number.isFinite(r.y))
  if (!rec) return null
  return rec.atBottom === true ? Infinity : rec.y
}

/** Kayıt listesi (sekme deposu); yoksa/bozuksa boş. Eski tek-kayıt biçimi yok sayılır. */
function readRecords() {
  const store = JSON.parse(window.sessionStorage.getItem(RESTORE_KEY) ?? 'null')
  return Array.isArray(store?.entries) ? store.entries : []
}

/** Bu girdinin kayıtlı hedefi; okunamazsa null. */
function readSavedScroll(entryId) {
  try {
    return targetFor(readRecords(), { id: entryId, key: pageKey() })
  } catch {
    // Depolama kapalı / bozuk kayıt: geri yükleme tarayıcının kendisine kalır.
    return null
  }
}

/**
 * Geçmiş girdisinin kimliği (history.state'te); yoksa verilir — mevcut durum korunur
 * (yalnız nesne / boş durum genişletilir). Verilemezse null (kayıt tutulmaz).
 */
function ensureEntryId() {
  try {
    const state = window.history.state
    if (state != null && typeof state !== 'object') return null
    const existing = state?.[ENTRY_STATE_KEY]
    if (typeof existing === 'string' && existing) return existing
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    window.history.replaceState({ ...state, [ENTRY_STATE_KEY]: id }, '')
    return id
  } catch {
    // Durum kopyalanamadı / korumalı belge: kimliksiz girdi → geri yükleme tarayıcıya kalır.
    return null
  }
}

/** history.scrollRestoration'ı ayarlar; tutunduysa true. */
function setScrollRestoration(mode) {
  try {
    if (!('scrollRestoration' in window.history)) return false
    if (window.history.scrollRestoration !== mode) window.history.scrollRestoration = mode
    return window.history.scrollRestoration === mode
  } catch {
    // Korumalı/sandbox belge: ayar reddedildi → geri yükleme tarayıcının kendisine kalır.
    return false
  }
}

/**
 * Sayfanın geri yüklemesi bitti: girdinin kaydırma geri yüklemesi tarayıcıya iade edilir —
 * load olayından SONRA, bir görev sonra (Chrome kendi bekleyen geri yüklemesini load
 * işlenirken uygular; o an geçmeden 'auto' onu geri getirirdi). Sonraki aynı-belge
 * gezinmeleri (çapa → Geri) tarayıcının olağan geri yüklemesini kullanır.
 */
function returnRestorationAfterLoad() {
  const give = () => window.setTimeout(() => setScrollRestoration('auto'), 0)
  if (document.readyState === 'complete') give()
  else window.addEventListener('load', give, { once: true })
}

const NO_RESTORE = { savedY: null, releaseInstant: () => {} }

/**
 * Modül değerlendirilirken (ilk render'dan ÖNCE) verilen geri yükleme kararı.
 * Chrome geri yüklemeyi kökün CSS `scroll-behavior: smooth`u ile YUMUŞAK oynatıyordu
 * (tepeden ~1.5 sn kayarak iniş) → geri yüklenen gezinmede kaydırma pencere boyunca
 * ANLIK tutulur (holdInstantScroll); pencere kapanınca / kullanıcı girdisinde bırakılır.
 * @returns {{ savedY: number|null, releaseInstant: () => void }} savedY null → tarayıcının işi
 */
function planRestore() {
  if (typeof document === 'undefined') return NO_RESTORE
  // Her gezinmede (soğuk yükleme dahil): sonraki kayıt bu girdiye bağlanır.
  const entryId = ensureEntryId()
  if (!isRestoredNavigation()) return NO_RESTORE
  const releaseInstant = holdInstantScroll()
  const savedY = typeof ResizeObserver === 'undefined' || !entryId ? null : readSavedScroll(entryId)
  const owned = savedY != null && setScrollRestoration('manual')
  if (!owned) setScrollRestoration('auto')
  return { savedY: owned ? savedY : null, releaseInstant }
}

const RESTORE_PLAN = planRestore()
/** Geri yükleme henüz inmediyse kayıt EZİLMEZ: ilk çizimden önce gelen ikinci F5
 *  konumu 0 diye yazıp kullanıcının yerini kaybederdi. */
let restorePending = false

/** Konumu bu girdiye kaydeder; dipte = şu an dipte YA DA dip niyeti sürüyor (trackBottomIntent). */
function saveScroll(intendsBottom) {
  if (restorePending) return
  try {
    const id = ensureEntryId()
    if (!id) return
    const y = Math.round(window.scrollY)
    const atBottom = y > 0 && (intendsBottom || y >= maxScrollY() - RESTORE_EPSILON_PX)
    const entries = putRecord(readRecords(), { id, key: pageKey(), y, atBottom })
    window.sessionStorage.setItem(RESTORE_KEY, JSON.stringify({ entries }))
  } catch {
    // Depolama kapalı (gizli mod/kota) / bozuk kayıt: geri yükleme tarayıcının kendisine kalır.
  }
}

/**
 * Dip NİYETİ (sınırlı — bottomIntentHolds): son kaydırma dipte bittiyse ve sayfa hemen
 * ardından (kaydırma olmadan) kullanıcının ALTINDA uzadıysa, kısa bir süre "dipte" sayılır.
 * Ölçüm (mobil, yükte): dipteki ertelenmiş gövde (.resmi__body: 1000 px tahmin → ~2.3k
 * gerçek) dibe inildikten 0.3 s sonra — hatta F5'in boşaltma anında — açılıp sayfayı
 * ~1.3k px uzatıyordu → kayıt "dipte değil" deyip yenilemede başka içerik gösteriliyordu
 * (24 denemenin 3'ü). Dip ölçüsü ResizeObserver'da önbelleklenir: kaydırma olayında zorla
 * yerleşim yapılmaz.
 * @returns {{ intendsBottom: () => boolean, stop: () => void }}
 */
function trackBottomIntent() {
  const root = document.getElementById('root')
  if (!root || typeof ResizeObserver === 'undefined') return { intendsBottom: () => false, stop: () => {} }
  let maxY = maxScrollY()
  let bottomY = null
  let grewAt = null
  const onScroll = () => {
    const y = window.scrollY
    bottomY = y > 0 && y >= maxY - RESTORE_EPSILON_PX ? y : null
    grewAt = null
  }
  const remeasure = () => {
    const next = maxScrollY()
    if (next > maxY + RESTORE_EPSILON_PX && bottomY != null && near(window.scrollY, bottomY)) grewAt = performance.now()
    maxY = next
  }
  onScroll()
  const ro = new ResizeObserver(remeasure)
  ro.observe(root)
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', remeasure)
  // Çapa (#…) yeni geçmiş girdisi açar: kaydı o girdiye bağlamak için kimlik şimdi verilir.
  window.addEventListener('hashchange', ensureEntryId)
  const stop = () => {
    ro.disconnect()
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('resize', remeasure)
    window.removeEventListener('hashchange', ensureEntryId)
  }
  const intendsBottom = () => {
    const now = performance.now()
    // Boşaltma anındaki zorunlu yerleşimde (kayıt okurken) ilk kez açılan büyüme: ne RO ne
    // kullanıcı gördü → "az önce büyüdü" sayılır.
    const grewUnseen = maxScrollY() > maxY + RESTORE_EPSILON_PX
    return bottomIntentHolds({ bottomY, y: window.scrollY, grewAt: grewUnseen ? now : grewAt, now })
  }
  return { intendsBottom, stop }
}

/**
 * Yenileme / geri-ileri gezinmesinde (kayıt varsa) konumu sayfa geri yükler — bkz.
 * RESTORE_KEY üstündeki karar notu. İlk iniş yerleşim efektinde (İLK boyamadan önce)
 * yapılır; belge büyüdükçe ResizeObserver'da (yerleşimden sonra, boyamadan ÖNCE —
 * büyümeyle aynı karede, ara kare görünmez) restoreStep ile sürdürülür. Pencere: hedefe
 * inince (ara konum), load + yerleşim sessizliğinde (restoreSettled), RESTORE_MAX_MS'te
 * ya da kullanıcı girdisinde (tekerlek/dokunuş/tuş/işaretçi) HEMEN kapanır. Konum
 * sayfa gizlenirken (pagehide / visibilitychange) sessionStorage'a yazılır.
 * @param {import('react').RefObject<import('lenis').default|null>} lenisRef
 */
function useRestoredScroll(lenisRef) {
  // Yerleşim efekti: ilk iniş İLK boyamadan önce. Pasif efekt boyamadan sonra koşar;
  // tepe bir kare görünür, ertelenmiş gövdeler açılınca büyüme de kaçabilirdi.
  useLayoutEffect(() => startRestore(lenisRef), [lenisRef])
  useEffect(() => {
    const intent = trackBottomIntent()
    const save = () => saveScroll(intent.intendsBottom())
    const onHide = () => {
      if (document.visibilityState === 'hidden') save()
    }
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      intent.stop()
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [])
}

/** Tek yerleşim adımını uygulayan işlev (son bırakılan konum + önceki dip kapanışta). */
function createRestorer(savedY, lenisRef) {
  let lastY = window.scrollY
  let prevMaxY = maxScrollY()
  /** @returns {boolean} pencere kapanabilir */
  return function apply() {
    const maxY = maxScrollY()
    const step = restoreStep({ savedY, y: window.scrollY, lastY, prevMaxY, maxY })
    if (step.to != null) jumpTo(step.to, lenisRef.current)
    if (step.landed) restorePending = false
    lastY = window.scrollY
    prevMaxY = maxY
    return step.done
  }
}

/** load + yerleşim sessizliği bekçisi: oturunca `onSettle` (kare döngüsü yalnız load'dan sonra). */
function createSettleWatch(onSettle) {
  let loaded = document.readyState === 'complete'
  let stillFrames = 0
  let changedAt = performance.now()
  let raf = 0
  const frame = () => {
    stillFrames += 1
    raf = 0
    if (restoreSettled({ loaded, stillFrames, quietMs: performance.now() - changedAt })) return onSettle()
    raf = requestAnimationFrame(frame)
    return undefined
  }
  const kick = () => {
    if (loaded && !raf) raf = requestAnimationFrame(frame)
  }
  const changed = () => {
    stillFrames = 0
    changedAt = performance.now()
    kick()
  }
  const markLoaded = () => {
    loaded = true
    changed()
  }
  return { changed, markLoaded, cancel: () => cancelAnimationFrame(raf) }
}

/** Geri yükleme penceresini kurar (geri yüklenen gezinme + kayıt varsa); sökücü döner. */
function startRestore(lenisRef) {
  const { savedY, releaseInstant } = RESTORE_PLAN
  const root = document.getElementById('root')
  if (savedY == null || !root) {
    const timer = window.setTimeout(releaseInstant, RESTORE_WINDOW_MS)
    return () => {
      window.clearTimeout(timer)
      releaseInstant()
    }
  }
  restorePending = true
  const apply = createRestorer(savedY, lenisRef)
  const settle = createSettleWatch(() => close(true))
  const ro = new ResizeObserver(() => {
    settle.changed()
    if (apply()) close(false)
  })
  const onLoad = () => {
    settle.markLoaded()
    if (apply()) close(false)
  }
  const onUserInput = () => close(false)
  const cap = window.setTimeout(() => close(true), RESTORE_MAX_MS)
  let open = true
  function close(final) {
    if (!open) return
    open = false
    if (final) apply()
    ro.disconnect()
    settle.cancel()
    window.clearTimeout(cap)
    window.removeEventListener('load', onLoad)
    for (const type of USER_INPUTS) window.removeEventListener(type, onUserInput, true)
    restorePending = false
    releaseInstant()
    returnRestorationAfterLoad()
  }
  for (const type of USER_INPUTS) window.addEventListener(type, onUserInput, { capture: true, passive: true })
  window.addEventListener('load', onLoad)
  ro.observe(root)
  if (apply()) close(false)
  else settle.changed()
  return () => close(false)
}

/** Hedefin istenen konumdan bu kadar (px) sapması yeniden hizalama gerektirir. */
const HASH_ALIGN_TOLERANCE_PX = 2
/** Sessizlik: bu kadar kare VE bu kadar ms hizalama / yerleşim / font değişimi yok. */
const HASH_QUIET_FRAMES = SETTLE_STILL_FRAMES
const HASH_QUIET_MS = 400
/** Hiç susmayan yerleşimde tavan: en az bu kadar kare VE bu kadar ms (fontlar oturmuşsa).
 *  Yalnız süre yetmez: yükte ~1 kare/s'de eski 2500 ms tavanı 2–3 kare demekti. */
const HASH_MAX_FRAMES = 120
const HASH_MAX_MS = 8000
/** Mutlak tavan (font isteği asılı kalsa, kare hiç gelmese de) — zamanlayıcıyla. */
const HASH_HARD_MAX_MS = 30_000

/**
 * Çapa hizalama penceresinin kare başına evresi (saf — birim testli).
 * - 'close': load geçti, web fontları oturdu (fonts.js webFontsSettled) ve sessizlik
 *   (HASH_QUIET_FRAMES kare VE HASH_QUIET_MS) sağlandı; ya da tavan.
 * - 'sleep': sessiz ama load / font bekleniyor → kare döngüsü durur, pencere AÇIK kalır
 *   (yerleşim, font ya da load olayı uyandırır).
 * - 'align': kare döngüsü sürer.
 * Fontlar oturmadan pencere yalnız mutlak tavanda kapanır: ölçüm (Pixel 7, font CSS'i
 * 600 ms gecikmeli): document.fonts.ready 174 ms'de (stil sayfası henüz yokken) çözülüyor,
 * CSS 636, yüzler 732 ms'de iniyor → takas #resmi'yi 50 px aşağı itiyordu (233 ≠ 183).
 * @param {{ loaded: boolean, fontsSettled: boolean, quietFrames: number, quietMs: number,
 *   frames: number, elapsedMs: number }} s
 * @returns {'align'|'sleep'|'close'}
 */
export function hashAlignPhase({ loaded, fontsSettled, quietFrames, quietMs, frames, elapsedMs }) {
  const quiet = quietFrames >= HASH_QUIET_FRAMES && quietMs >= HASH_QUIET_MS
  if (elapsedMs >= HASH_HARD_MAX_MS) return 'close'
  if (quiet && loaded && fontsSettled) return 'close'
  if (fontsSettled && frames >= HASH_MAX_FRAMES && elapsedMs >= HASH_MAX_MS) return 'close'
  return quiet ? 'sleep' : 'align'
}

/** Hedef örtülmemiş bandın üstünden sapmışsa ANINDA hizalar; hizaladıysa true. */
function alignHashTarget(el, lenis) {
  const drift = el.getBoundingClientRect().top - chromeBandTop(el)
  const canScroll = window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 1
  if (Math.abs(drift) <= HASH_ALIGN_TOLERANCE_PX || (drift > 0 && !canScroll)) return false
  jumpBelowChrome(el, lenis)
  return true
}

/** Pencerenin uyanma kaynakları: kök/hedef/araç çubuğu boyu, web fontu durumu, load. */
function watchHashWake(el, { onLayout, onLoad }) {
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onLayout)
  for (const node of [document.getElementById('root'), el, document.getElementById(TOOLBAR_ID)]) {
    if (node) ro?.observe(node)
  }
  const stopFonts = onWebFontsChange(onLayout)
  window.addEventListener('load', onLoad)
  return () => {
    ro?.disconnect()
    stopFonts()
    window.removeEventListener('load', onLoad)
  }
}

/**
 * Çapa hizalama penceresi (soğuk yükleme). Hiza kare döngüsünde VE ResizeObserver'da
 * (yerleşimden sonra, boyamadan ÖNCE — kayma karesi görünmez) doğrulanır; pencere load +
 * web fontu + sessizlikte (hashAlignPhase), tavanda ya da kullanıcı girdisinde kapanır.
 * @returns {() => void} sökücü
 */
function startHashAlign(id, lenisRef) {
  const startedAt = performance.now()
  let loaded = document.readyState === 'complete'
  let frames = 0
  let quiet = { frames: 0, at: startedAt }
  let raf = 0
  let open = true
  const el = () => document.getElementById(id)
  const align = () => {
    const target = el()
    if (target && alignHashTarget(target, lenisRef.current)) quiet = { frames: 0, at: performance.now() }
  }
  const kick = () => {
    if (open && !raf) raf = requestAnimationFrame(frame)
  }
  function frame() {
    raf = 0
    if (!el()) return close()
    frames += 1
    quiet = { ...quiet, frames: quiet.frames + 1 }
    align()
    const now = performance.now()
    const phase = hashAlignPhase({
      loaded,
      fontsSettled: webFontsSettled(),
      quietFrames: quiet.frames,
      quietMs: now - quiet.at,
      frames,
      elapsedMs: now - startedAt,
    })
    if (phase === 'close') return close()
    if (phase === 'align') kick()
    return undefined
  }
  const stopWake = watchHashWake(el(), {
    onLayout: () => {
      quiet = { frames: 0, at: performance.now() }
      align()
      kick()
    },
    onLoad: () => {
      loaded = true
      kick()
    },
  })
  const hardCap = window.setTimeout(() => close(), HASH_HARD_MAX_MS)
  function close() {
    if (!open) return
    open = false
    cancelAnimationFrame(raf)
    stopWake()
    window.clearTimeout(hardCap)
    for (const type of USER_INPUTS) window.removeEventListener(type, close, true)
  }
  for (const type of USER_INPUTS) window.addEventListener(type, close, { capture: true, passive: true })
  // Ebeveyn (MotionProvider) efektleri bu efektten SONRA koşar → ilk hiza bir kare sonra.
  kick()
  return close
}

/**
 * Soğuk yüklemede `/#nabiz`, `/#resmi` … çapasına iner: bölümler istemcide
 * render edildiğinden tarayıcının kendi çapa kaydırması boşa düşüyordu. Hiza, yerleşim
 * VE web fontları oturana dek korunur (startHashAlign): üstteki ertelenmiş
 * (content-visibility) bölümler ilk çizildiğinde gerçek boylarına büyür (tarayıcının
 * scroll anchoring'i bunu telafi etmiyor) ve geç inen font takası metni yeniden kırar.
 * Kullanıcı kaydırır, dokunur ya da tuşa basarsa hizalama hemen bırakılır. Yenileme /
 * geri-ileri gezinmesinde çapa yerine kayıtlı konum esastır (useRestoredScroll).
 * @param {import('react').RefObject<import('lenis').default|null>} lenisRef
 */
export function useInitialHashScroll(lenisRef) {
  useRestoredScroll(lenisRef)
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (!HASH_ID.test(id) || isRestoredNavigation()) return undefined
    return startHashAlign(id, lenisRef)
  }, [lenisRef])
}
