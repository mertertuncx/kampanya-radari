/* ============================================================
   Yatay kaydırmalı tabloda klavye odağı yapışkan İLK kolonun altında ya da
   kutunun sağ kenarının dışında kalmasın (WCAG 2.4.11 Focus Not Obscured).
   Tarayıcının kendi odak kaydırması yapışkan kolonu hesaba katmaz: Shift+Tab ile
   gelinen başlık "ŞİRKET" kolonunun ALTINA kayabiliyordu.
   ============================================================ */

/** Odaklanan öğe ile yapışkan kolon / kutu kenarı arasındaki nefes (px). */
export const CELL_FOCUS_GAP_PX = 8

/**
 * Öğeyi görünür yatay bant [visibleLeft, visibleRight] içine getirmek için
 * gereken kaydırma (px; + sağa). Zaten içindeyse 0; banttan genişse sol kenar
 * hizalanır (saf — birim testli).
 * @param {{left:number, right:number}} rect
 * @param {number} visibleLeft
 * @param {number} visibleRight
 * @returns {number}
 */
export function horizontalRevealDelta(rect, visibleLeft, visibleRight) {
  if (rect.left >= visibleLeft && rect.right <= visibleRight) return 0
  const widerThanBand = rect.right - rect.left > visibleRight - visibleLeft
  if (rect.left < visibleLeft || widerThanBand) return rect.left - visibleLeft
  return rect.right - visibleRight
}

/**
 * Kaydırma kutusundaki odaklanan öğeyi (yapışkan olmayan hücredeyse) görünür
 * banda kaydırır. Yapışkan kolonun kendi öğeleri hep görünür → dokunulmaz.
 * YALNIZ klavye odağı (:focus-visible) düzeltilir — MotionProvider.revealFocused
 * ile aynı kural. Fare/dokunuş odağı tarayıcıya bırakılır: mousedown düğmeyi
 * odaklar, bir sonraki karedeki kaydırma onu imlecin altından çekerse mouseup
 * başka öğeye düşer ve `click` hiç oluşmaz (kenardaki sıralama başlığı tıklaması
 * kaybolurdu); ortadan tıklamada da tablo boşuna yana zıplardı.
 * @param {HTMLElement} box `.dtable__scroll`
 * @param {EventTarget|null} target odaklanan öğe
 */
export function revealCellInBox(box, target) {
  if (!(target instanceof HTMLElement) || target === box || !box.contains(target)) return
  if (document.activeElement !== target) return // bu arada odak başka yere geçti
  if (!target.matches(':focus-visible')) return // fare/dokunuş odağı: tıklamayı bozma
  const cell = target.closest('th, td')
  if (!cell || cell.hasAttribute('data-sticky')) return
  const boxRect = box.getBoundingClientRect()
  const innerLeft = boxRect.left + box.clientLeft
  const lead = box.querySelector('thead th[data-sticky]')
  const leadRight = lead ? lead.getBoundingClientRect().right : innerLeft
  const visibleLeft = Math.max(innerLeft, leadRight) + CELL_FOCUS_GAP_PX
  const visibleRight = innerLeft + box.clientWidth - CELL_FOCUS_GAP_PX
  const dx = horizontalRevealDelta(target.getBoundingClientRect(), visibleLeft, visibleRight)
  if (dx) box.scrollBy({ left: dx, behavior: 'instant' })
}

/**
 * React `onFocus` (focusin kabarcığı) işleyicisi. Düzeltme bir SONRAKİ karede
 * yapılır: tarayıcının kendi odak kaydırması bizim konumu ezmesin.
 * @param {import('react').FocusEvent<HTMLElement>} e
 */
export function onScrollBoxFocus(e) {
  const box = e.currentTarget
  const target = e.target
  requestAnimationFrame(() => revealCellInBox(box, target))
}
