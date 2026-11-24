import { createContext, useContext } from 'react'

/**
 * @typedef {{
 *   reduced: boolean,
 *   lenis: import('react').RefObject<import('lenis').default|null>,
 *   scrollToId: (id: string, offset?: number) => void,
 *   bottomOverlayRef: (node: HTMLElement|null) => (void | (() => void)),
 * }} MotionCtx
 */
export const MotionContext = createContext(
  /** @type {MotionCtx} */ ({
    reduced: false,
    lenis: { current: null },
    scrollToId: () => {},
    bottomOverlayRef: () => {},
  }),
)

/** Uygulama-kökü motion bağlamı (reduced flag + lenis ref + scrollToId +
 *  alttaki sabit katmanların ref geri çağrısı bottomOverlayRef). */
export const useMotion = () => useContext(MotionContext)
