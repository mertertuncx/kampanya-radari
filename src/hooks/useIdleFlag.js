import { useEffect, useState } from 'react'

/** requestIdleCallback yoksa (Safari) iş bu kadar ms sonra koşar. */
export const IDLE_FALLBACK_MS = 1500
/** Tarayıcı hiç boşta kalmazsa iş en geç bu kadar ms sonra koşar. */
export const IDLE_TIMEOUT_MS = 4000

/**
 * `cb`'yi tarayıcı ilk boşta kalınca (en geç IDLE_TIMEOUT_MS) koşturur; boşta-kalma
 * API'si yoksa IDLE_FALLBACK_MS sonra. İptal işlevi döner. Bağımlılıklar
 * enjekte edilir (birim testli: tests/use-idle-flag.test.js).
 * @param {() => void} cb
 * @param {Pick<Window, 'setTimeout'|'clearTimeout'> & Partial<Pick<Window, 'requestIdleCallback'|'cancelIdleCallback'>>} [win]
 * @returns {() => void}
 */
export function scheduleWhenIdle(cb, win = window) {
  if (typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(() => cb(), { timeout: IDLE_TIMEOUT_MS })
    return () => win.cancelIdleCallback?.(id)
  }
  const id = win.setTimeout(cb, IDLE_FALLBACK_MS)
  return () => win.clearTimeout(id)
}

/**
 * İlk boyamadan sonra tarayıcı ilk kez BOŞTA kalınca (bir kez) `true` olur — ilk
 * yükün kritik yolundan çıkarılan ama sonradan gecikmeden yapılması gereken işler
 * için (ör. ertelenmiş ızgarayı gerçek boyuyla önceden çizmek).
 * @returns {boolean}
 */
export function useIdleFlag() {
  const [idle, setIdle] = useState(false)
  useEffect(() => scheduleWhenIdle(() => setIdle(true)), [])
  return idle
}
