import { flushSync } from 'react-dom'
import { prefersReducedMotionNow } from '../../hooks/usePrefersReducedMotion.js'

/**
 * Filtre geçişlerini View Transitions API ile koreografiye bağlar: kalan kartlar
 * yeni konumlarına morph olur, giren/çıkanlar yumuşak biner. Desteksiz tarayıcı
 * ve reduced-motion'da düz (anlık) güncelleme — zarif bozulma, ek kütüphane yok.
 *
 * Her iki yolda da DOM güncellemesi flushSync ile SENKRON yapılır ve `after`
 * (ör. sonuca kaydırma) DOM güncellendikten SONRA çalışır — eskiden kaydırma,
 * geçişin asenkron güncelleme geri çağrısından önce eski yerleşimle hesaplanıyordu.
 *
 * YALNIZ ayrık eylemler (çip, token, sıfırla, harita/kapsam seçimi) içindir.
 * Kontrollü <select>/<input> değişimleri BURADAN GEÇMEZ: güncelleme asenkron geri
 * çağrıya ertelenince React kontrollü değeri arada eskiye geri yazar ve klavyede
 * ok tuşu adımları kaybolur.
 *
 * Güncelleme geri çağrısı BEKLENİRKEN (eski hâlin yakalanması, ~1 kare) gelen Tab bayat
 * sayfada işlenirdi: kapsam düğümünde Enter'dan 0–30 ms sonraki Tab sıradaki düğüme
 * gidiyordu (odak taşıması henüz kurulmamıştı). O Tab'da geçiş atlanır, güncelleme ve
 * `after` HEMEN — tarayıcının Tab varsayılan eyleminden ÖNCE — uygulanır; `after` bekleyen
 * bir odak taşıması döndürdüyse ({ finish }, page-scroll.js focusWhenScrollSettles) Tab
 * ona iletilir → sıradaki odak güncel sayfadan, hedeften seçilir.
 * @param {() => void} update
 * @param {() => ({ finish?: () => void } | void)} [after]
 */
export function withTransition(update, after) {
  const supported =
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !prefersReducedMotionNow()
  if (!supported) {
    flushSync(update)
    after?.()
    return
  }
  let applied = false
  let followed = false
  const apply = () => {
    if (applied) return
    applied = true
    window.removeEventListener('keydown', onEarlyTab, true)
    flushSync(update)
  }
  const follow = () => {
    if (followed) return undefined
    followed = true
    return after?.()
  }
  // Dinleyici geçişten ÖNCE bağlanır: geri çağrı eşzamanlı koşarsa (gizli belge) onu söker.
  window.addEventListener('keydown', onEarlyTab, true)
  const transition = document.startViewTransition(apply)
  function onEarlyTab(e) {
    if (e.key !== 'Tab') return
    transition.skipTransition()
    apply()
    follow()?.finish?.()
  }
  // Üst üste binen ya da atlanan geçişte `ready` AbortError ("Transition was
  // skipped") ile reddolur — BEKLENEN durum (güncelleme yine uygulanır). Geri
  // çağrının kendi hatası updateCallbackDone'da raporlanır; burada ikinci kez değil.
  transition.ready.catch(() => {})
  transition.updateCallbackDone.then(
    () => follow(),
    (err) => globalThis.reportError?.(err),
  )
}
