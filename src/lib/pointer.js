/**
 * İşaretçi (pointer) tipi yardımcıları. Kaba işaretçi (dokunmatik) durumunda
 * hover-temelli mikro-etkileşimler (CursorGlow, Magnetic) anlamsızdır → kapatılır.
 * Önceden `COARSE_QUERY` + `isCoarsePointerNow` iki motion bileşeninde aynen
 * tekrar ediyordu; tek kaynak.
 */

const COARSE_QUERY = '(pointer: coarse)'

/**
 * Şu an kaba (dokunmatik) işaretçi mi? SSR / matchMedia yoksa `false`
 * (varsayılan: ince işaretçi, etkileşimler açık).
 * @returns {boolean}
 */
export function isCoarsePointerNow() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(COARSE_QUERY).matches
}
