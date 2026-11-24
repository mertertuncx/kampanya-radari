import { useCallback, useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.js'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import { MotionContext } from './motion-context.js'
import { startSmoothScroll } from './smooth-scroll.js'
import {
  BOTTOM_OVERLAY_SELECTOR,
  bottomOverlayHeight,
  chromeBandTop,
  createRevealGate,
  FOCUS_GAP_PX,
  hiddenBehindBottom,
  layoutRect,
  pinnedLayerOf,
  pinnedRoom,
  revealDelta,
} from './sticky-chrome.js'
import './focus-reveal.css'

/* gsap / ScrollTrigger YOK: Masthead'in kaydırmaya bağlı çıkışı saf CSS
   scroll-driven animation (geri düşüşü motion/scroll-exit.js), Lenis kendi
   istek-üzerine rAF saatiyle sürülür (motion/smooth-scroll.js). Böylece eager
   grafikte animasyon kütüphanesi yok, reduced-motion'da hiçbir şey inmez ve
   sayfa boştayken kalıcı rAF döngüsü dönmez. */

/** Bundan küçük düzeltme yapılmaz: kesirli scrollY'de (mobil DPR) açığa alma
 *  her karede −0.14px'lik no-op scrollTo atıyordu. */
const SUBPIXEL_PX = 1

/**
 * Klavye odağı yapışkan başlık/araç çubuğunun ALTINDA, alttaki sabit bir
 * uyarının ARKASINDA ya da görünüm dışında kaldıysa ANINDA örtülmemiş banda
 * getirir (WCAG 2.4.11). Pay sabit değil: öğenin konumunda üstünü örtecek GERÇEK
 * yapışkan katman ölçülür (chromeBandTop). Fare tıklaması (:focus-visible değil)
 * tarayıcıya bırakılır. Lenis varsa onun üzerinden (sanal kaydırma senkron).
 * @returns {boolean} klavye odağı mıydı (denetlendi mi)
 */
function revealFocused(el, lenis) {
  if (!isKeyboardFocus(el)) return false
  // Alttaki sabit uyarı (ör. "PDF raporu yüklenemedi") da odağı örtebilir.
  scrollByDelta(focusDelta(el, bottomOverlayHeight()), lenis)
  return true
}

/**
 * Alttaki sabit katman BELİRDİ ya da boyu değişti: ZATEN odakta olan öğe artık
 * onun arkasında kalıyorsa banda alınır. focusin burada ateşlenmez — uyarıyı
 * açan klavye yolu "PDF rapor"da Enter'dır ve odak düğmede kalır (WCAG 2.4.11).
 * Görünüm dışındaki odağa dokunulmaz (bkz. hiddenBehindBottom).
 */
function revealFocusBehindOverlay(lenis) {
  const el = document.activeElement
  if (!isKeyboardFocus(el)) return
  const overlayH = bottomOverlayHeight()
  if (overlayH <= 0) return
  const viewportH = window.innerHeight
  const rect = pinnedLayerOf(el) ? el.getBoundingClientRect() : layoutRect(el)
  if (!hiddenBehindBottom(rect, viewportH - overlayH - FOCUS_GAP_PX, viewportH)) return
  scrollByDelta(focusDelta(el, overlayH), lenis)
}

/** Klavye odağı mı (fare tıklaması değil) ve alttaki katmanın kendi öğesi değil mi? */
function isKeyboardFocus(el) {
  if (!(el instanceof HTMLElement) || el === document.body) return false
  if (document.activeElement !== el) return false // bu arada odak başka yere geçti
  return el.matches(':focus-visible') && !el.closest(BOTTOM_OVERLAY_SELECTOR)
}

/** Odağı örtülmemiş banda getiren dikey kaydırma (px; 0 = gerek yok). */
function focusDelta(el, overlayH) {
  const bandBottom = window.innerHeight - overlayH - FOCUS_GAP_PX
  const layer = pinnedLayerOf(el)
  return layer
    ? pinnedBottomDelta(el, layer, bandBottom)
    : revealDelta(layoutRect(el), chromeBandTop(el), bandBottom)
}

/**
 * Yapışkan/sabit katman öğesi: üstten örtülmez (katmanın kendisi); alt kenarı
 * bandın altına taşıyorsa (görünüm dışı ya da alttaki uyarının arkası) yukarı
 * alınır — ama en çok katmanın kaydırmayla GERÇEKTEN kayabileceği kadar
 * (pinnedRoom): yapışık çubuk/başlık ve sabit katman için 0, yani hiç.
 */
function pinnedBottomDelta(el, layer, bandBottom) {
  const overflow = el.getBoundingClientRect().bottom - bandBottom
  return overflow > 0 ? Math.min(overflow, pinnedRoom(layer)) : 0
}

/**
 * Lenis yolunda önce resize(): Lenis kaydırma sınırını (scrollHeight) ResizeObserver
 * + ~250ms gecikmeyle önbellekler. Belge az önce büyüdüyse (uyarının belge sonu
 * payı, content-visibility bölümlerinin açılması) eski sınır hedefi KIRPAR ve odak
 * görünüm dışına atılırdı. Ölçüm zaten yapılmış yerleşimi okur (ek reflow yok).
 */
function scrollByDelta(delta, lenis) {
  if (!(Math.abs(delta) >= SUBPIXEL_PX)) return
  const top = Math.max(0, window.scrollY + delta)
  if (!lenis) {
    window.scrollTo({ top, behavior: 'instant' })
    return
  }
  lenis.resize()
  lenis.scrollTo(top, { immediate: true, force: true })
}

/** Odak taşındıktan sonra kaç kare boyunca odak yeniden banda alınır (odak
 *  kaydırması → content-visibility gövdesinin açılması → yerleşim: ~2 kare). */
const FOCUS_SETTLE_FRAMES = 4

/** Ölçülen alt katman örtüsü; print-pending.css belge sonu payını bundan hesaplar. */
const OVERLAY_VAR = '--bottom-overlay-h'

function writeOverlayVar(px) {
  const root = document.documentElement
  if (px > 0) root.style.setProperty(OVERLAY_VAR, `${Math.ceil(px)}px`)
  else root.style.removeProperty(OVERLAY_VAR)
}

/**
 * Bir [data-bottom-overlay] katmanını izler: bağlandığı commit'te (boyamadan
 * önce) ve boyu değiştikçe örtüyü html'e yazar + `onChange` ile odağı yeniden
 * denetler. Ayrılırken örtü, kalan katmanlardan yeniden hesaplanır. Temizlik döner.
 *
 * Katman açıkken içerik kökünün (#root) boyu da izlenir: geç yüklenen bir bölüm
 * (ör. 3D kozmos) odağı uyarının arkasına itebilir. Bu yeniden denetim `gate`
 * açıkken yapılır (createRevealGate): son açığa almadan beri kaydırma olduysa
 * BİR SONRAKİ klavye focusin'ine dek kapalı — kullanıcı odağı bilerek uyarının
 * arkasına kaydırdıysa onunla dövüşmeyiz. #root belge sonu payını (body padding)
 * içermez → ölçü/kaydırma döngüsü yok.
 */
function watchBottomOverlay(node, onChange, gate) {
  const check = () => {
    onChange()
    gate.settled(window.scrollY)
  }
  const onOverlayResize = () => {
    writeOverlayVar(bottomOverlayHeight())
    check()
  }
  const onContentResize = () => {
    if (gate.allows(window.scrollY)) check()
  }
  onOverlayResize()
  gate.reopen(window.scrollY) // yeni katman: taze sözleşme
  const release = () => writeOverlayVar(bottomOverlayHeight(node))
  if (typeof ResizeObserver === 'undefined') return release
  const overlayRo = new ResizeObserver(onOverlayResize)
  const contentRo = new ResizeObserver(onContentResize)
  overlayRo.observe(node)
  const contentRoot = document.getElementById('root')
  if (contentRoot) contentRo.observe(contentRoot)
  return () => {
    overlayRo.disconnect()
    contentRo.disconnect()
    release()
  }
}

/** Lenis'i dinamik yükleyip kurar (RM/dokunmatikte HİÇ indirilmez); temizlik döner. */
function loadSmoothScroll(sessionRef, lenisRef) {
  let cancelled = false
  let session = null
  import('lenis').then(
    ({ default: Lenis }) => {
      if (cancelled) return
      session = startSmoothScroll(Lenis)
      sessionRef.current = session
      lenisRef.current = session.lenis
    },
    () => {
      // Chunk inmedi (ağ): native kaydırma işlevsel geri düşüş olarak kalır.
    },
  )
  return () => {
    cancelled = true
    if (!session) return
    session.destroy()
    sessionRef.current = null
    lenisRef.current = null
  }
}

/**
 * İçerik kökünün (#root) boyu değiştiğinde `onResize`ı koşturan gözlemci; temizlik
 * döner. ResizeObserver geri çağrısı yerleşimden SONRA, boyamadan ÖNCE koşar.
 */
function observeContentResize(onResize) {
  const root = document.getElementById('root')
  if (!root || typeof ResizeObserver === 'undefined') return () => {}
  const ro = new ResizeObserver(onResize)
  ro.observe(root)
  return () => ro.disconnect()
}

/**
 * Klavye focusin'inden sonra yerleşim oturana dek odağı banda alan kare döngüsü.
 * Düzeltme bir SONRAKİ karede (boyamadan önce) yapılır: tarayıcının kendi odak
 * kaydırması focusin'den SONRA koşup (scroll-margin'e göre) bizim konumu ezmesin.
 * Ardından FOCUS_SETTLE_FRAMES kare yeniden denetlenir: odak kaydırması görünümün
 * üstündeki ertelenmiş (content-visibility) gövdeyi açıp odağı itebilir. Bu açılma
 * karenin rAF'ından SONRA yerleşimde olur: rAF denetimi onu ancak bir kare sonra
 * görüyordu → odak bir kare ekran dışında BOYANIYORDU (ızgara 749 → 2116 px, odak
 * 486 → 1853 px). Pencere açıkken (#root ResizeObserver) aynı denetim büyüme
 * karesinde, yerleşimden sonra boyamadan önce de koşar. Pencere son rAF denetiminin
 * karesini de kapsar (kapanış bir sonraki rAF'ta). Odak bantta kaldıkça her denetim
 * no-op'tur; odak başka yere geçerse durur. Her klavye denetimi alttaki katmanın
 * içerik-boyu kapısını yeniden açar. Döngünün iptali `settleRef.current`tadır:
 * programatik iniş (scrollToId) onu keser — yoksa az önce Enter'a basılan tetik
 * (kapsam düğümü) sayfayı kendine geri çekiyordu.
 */
function useFocusSettle(sessionRef, gate, settleRef) {
  useEffect(() => {
    let frame = 0
    let target = null
    const reband = () => {
      if (revealFocused(target, sessionRef.current?.lenis ?? null)) gate.reopen(window.scrollY)
    }
    const cancel = () => {
      cancelAnimationFrame(frame)
      frame = 0
    }
    const close = () => {
      frame = 0
    }
    // frame ≠ 0 ⇔ pencere açık; odak başka öğeye geçtiyse revealFocused zaten no-op.
    const stopObserving = observeContentResize(() => {
      if (frame && document.activeElement === target) reband()
    })
    settleRef.current = cancel
    const onFocusIn = (e) => {
      cancel()
      target = e.target
      let left = FOCUS_SETTLE_FRAMES
      const check = () => {
        reband()
        left -= 1
        const live = document.activeElement === target
        frame = live ? requestAnimationFrame(left > 0 ? check : close) : 0
      }
      frame = requestAnimationFrame(check)
    }
    document.addEventListener('focusin', onFocusIn)
    return () => {
      cancel()
      stopObserving()
      target = null
      settleRef.current = () => {}
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [sessionRef, gate, settleRef])
}

const maxScrollTop = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight)

/**
 * Hedefin üstünü yapışkan kromun YAPIŞIK son hâlinin hemen altına getiren scrollY.
 * `offset` verilirse (eski imza) hedef üstü + offset.
 */
function landingTop(el, offset) {
  const bandTop = offset == null ? chromeBandTop(el) : -offset
  return Math.max(0, Math.round(window.scrollY + layoutRect(el).top - bandTop))
}

/**
 * Uygulama-kökü motion bağlamı. Hareket AÇIK + ince işaretçi: Lenis (dinamik
 * import, autoRaf KAPALI) yalnız yumuşak kaydırma sürerken kendi rAF saatinden
 * sürülür → boşta RAF yok. Dokunmatikte Lenis kurulmaz (dokunuşu zaten
 * yumuşatmaz). reduced-motion'da (OS ya da sayfa-içi data-motion="off") Lenis
 * HİÇ yüklenmez; tercih canlı değişirse kurulur/sökülür. StrictMode çift-mount'a
 * karşı tam idempotent teardown.
 */
export default function MotionProvider({ children }) {
  const reduced = usePrefersReducedMotion()
  const coarse = useMediaQuery('(pointer: coarse)')
  const sessionRef = useRef(null)
  const lenisRef = useRef(null)
  const settleRef = useRef(() => {})
  const [gate] = useState(() => createRevealGate(0))

  useEffect(() => {
    if (reduced || coarse) return undefined
    return loadSmoothScroll(sessionRef, lenisRef)
  }, [reduced, coarse])

  useFocusSettle(sessionRef, gate, settleRef)

  // Programatik kaydırma TEK hareket: hedef sayısal hesaplanır (chromeBandTop —
  // odak açığa almayla aynı kural, iniş sonrası düzeltme yok). Lenis aktifse onun
  // üzerinden, önce resize() (bayat sınır hedefi kırpmasın) ve hedef çözücüyle
  // (driver.aim); değilse native (CSS scroll-behavior: yumuşak / RM'de anlık).
  const scrollToId = useCallback((id, offset) => {
    if (typeof document === 'undefined') return
    const el = document.getElementById(id)
    if (!el) return
    settleRef.current()
    const top = landingTop(el, offset)
    const session = sessionRef.current
    if (!session) {
      window.scrollTo({ top })
      return
    }
    session.lenis.resize()
    session.lenis.scrollTo(top)
    // Yol sırasında tarayıcı konumu öteleyince (çapa) hedef öğenin canlı konumundan okunur.
    session.driver.aim(() => Math.min(landingTop(el, offset), maxScrollTop()))
  }, [])

  // Görünümün altına sabitlenen katmanın (data-bottom-overlay) ref geri çağrısı
  // (React 19: dönen işlev ayrılırken temizlik). Kararlı kimlik → yeniden bağlanmaz.
  const bottomOverlayRef = useCallback(
    (node) => {
      if (!node) return undefined
      return watchBottomOverlay(node, () => revealFocusBehindOverlay(sessionRef.current?.lenis ?? null), gate)
    },
    [gate],
  )

  return (
    <MotionContext.Provider value={{ reduced, lenis: lenisRef, scrollToId, bottomOverlayRef }}>
      {children}
    </MotionContext.Provider>
  )
}
