/* ============================================================
   "PDF raporu yüklenemedi" uyarısı kapanınca odağın gideceği yer. Kapat düğmesi
   DOM'dan kalkınca odak <body>'ye düşüyordu (sonraki Tab belgenin başından/
   sonundan başlar). Sıra: uyarıyı doğuran eylem ("PDF rapor" tetiği) → uyarı
   belirmeden önce odakta olan öğe. Odak `preventScroll` ile taşınır: görünür alana
   alma MotionProvider'ın klavye odağı kuralıyla yapılır (yapışık araç çubuğunda
   kaydırma yok; ekran dışındaysa en küçük kaydırmayla bandın içine).
   ============================================================ */

/** Uyarıyı açan eylem — Toolbar'ın "PDF rapor" düğmesi. */
export const EXPORT_TRIGGER_SELECTOR = '.toolbar__export'

/**
 * Öğe şu an odak alabilir mi: bağlı, görünür, devre dışı/inert/gizli değil ve
 * `container`ın (kalkmakta olan uyarı) dışında.
 * @param {Element|null|undefined} el
 * @param {Element|null} [container]
 * @returns {boolean}
 */
export function canTakeFocus(el, container = null) {
  if (!el || typeof el.focus !== 'function' || !el.isConnected) return false
  if (el === el.ownerDocument?.body || container?.contains(el)) return false
  if (el.disabled || el.closest('[inert], [hidden], [aria-hidden="true"]')) return false
  if (el.getClientRects().length === 0) return false
  return el.checkVisibility?.({ visibilityProperty: true }) ?? true
}

/**
 * Adayları sırayla dener; odağı GERÇEKTEN alan ilkini döner (tabIndex'siz bir
 * öğe .focus()'u sessizce yok sayar → sıradakine geçilir). Hiçbiri olmazsa null.
 * @param {Array<Element|null|undefined>} candidates
 * @param {Element|null} container
 * @returns {Element|null}
 */
export function moveFocusToFirst(candidates, container) {
  for (const el of candidates) {
    if (!canTakeFocus(el, container)) continue
    el.focus({ preventScroll: true })
    if (el.ownerDocument.activeElement === el) return el
  }
  return null
}

/**
 * Uyarı kapanırken odak İÇİNDEYSE onu sıradaki makul hedefe taşır.
 * @param {Element|null} alertNode
 * @param {Element|null} priorFocus uyarı belirmeden önce odakta olan öğe
 * @returns {Element|null} odağın taşındığı öğe (taşınmadıysa null)
 */
export function restoreFocusFromAlert(alertNode, priorFocus) {
  const doc = alertNode?.ownerDocument
  if (!doc || !alertNode.contains(doc.activeElement)) return null
  return moveFocusToFirst([doc.querySelector(EXPORT_TRIGGER_SELECTOR), priorFocus], alertNode)
}

/**
 * Uyarı bağlanırken odakta olan öğe (uyarının içi ve <body> değil) — geri dönüş adayı.
 * @param {Element} alertNode
 * @returns {Element|null}
 */
export function focusBeforeAlert(alertNode) {
  const active = alertNode.ownerDocument.activeElement
  if (!active || active === alertNode.ownerDocument.body || alertNode.contains(active)) return null
  return active
}
