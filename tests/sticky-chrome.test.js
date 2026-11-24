import { describe, it, expect } from 'vitest'
import {
  bandTopBelowChrome,
  coveredFromBottom,
  createRevealGate,
  hiddenBehindBottom,
  pinnedScrollRoom,
  revealDelta,
  translateYOf,
} from '../src/motion/sticky-chrome.js'

// Desktop numbers from the finding: header 61px + stuck toolbar 118px = 179px chrome.
const BAND_TOP = 179 + 16
const BAND_BOTTOM = 900 - 16

describe('revealDelta — keep keyboard focus out from under the sticky chrome', () => {
  it('returns 0 when the element is fully inside the unobscured band', () => {
    expect(revealDelta({ top: 300, bottom: 340 }, BAND_TOP, BAND_BOTTOM)).toBe(0)
  })

  it('scrolls up so an element hidden under the stuck toolbar lands just below it', () => {
    // The finding: "KAYNAĞI GÖR" placed at top≈100 by the old fixed 100px offset.
    expect(revealDelta({ top: 100, bottom: 125 }, BAND_TOP, BAND_BOTTOM)).toBe(100 - BAND_TOP)
  })

  it('scrolls the minimum amount for an element cut off at the bottom', () => {
    expect(revealDelta({ top: 860, bottom: 900 }, BAND_TOP, BAND_BOTTOM)).toBe(900 - BAND_BOTTOM)
  })

  it('aligns the top edge of an element taller than the band', () => {
    expect(revealDelta({ top: 600, bottom: 1600 }, BAND_TOP, BAND_BOTTOM)).toBe(600 - BAND_TOP)
  })

  it('handles an element entirely above the viewport (Shift+Tab upward)', () => {
    expect(revealDelta({ top: -400, bottom: -360 }, BAND_TOP, BAND_BOTTOM)).toBe(-400 - BAND_TOP)
  })
})

describe('coveredFromBottom — fixed bottom overlays (PDF load alert) that can hide focus', () => {
  it('returns 0 without overlays', () => {
    expect(coveredFromBottom([], 800)).toBe(0)
  })

  it('measures from the overlay top to the viewport bottom', () => {
    expect(coveredFromBottom([{ top: 661, bottom: 784 }], 800)).toBe(139)
  })

  it('takes the tallest of several overlays', () => {
    expect(coveredFromBottom([{ top: 700, bottom: 780 }, { top: 600, bottom: 790 }], 800)).toBe(200)
  })

  it('ignores hidden (zero-height) and off-screen overlays', () => {
    expect(coveredFromBottom([{ top: 0, bottom: 0 }], 800)).toBe(0)
    expect(coveredFromBottom([{ top: 900, bottom: 1000 }], 800)).toBe(0)
    expect(coveredFromBottom([{ top: -200, bottom: -10 }], 800)).toBe(0)
  })

  it('caps an overlay taller than the viewport at the viewport height', () => {
    expect(coveredFromBottom([{ top: -50, bottom: 900 }], 800)).toBe(800)
  })
})

describe('hiddenBehindBottom — re-check the focus that is already there when an overlay appears', () => {
  // 600x980 finding: alert top 892 → band bottom 892 - 16 = 876.
  const VIEWPORT_H = 980
  const ALERT_BAND_BOTTOM = 892 - 16

  it('flags the focused "PDF rapor" trigger fully inside the alert box', () => {
    expect(hiddenBehindBottom({ top: 919, bottom: 956 }, ALERT_BAND_BOTTOM, VIEWPORT_H)).toBe(true)
  })

  it('flags a partly covered element and one that only reaches into the breathing gap', () => {
    expect(hiddenBehindBottom({ top: 870, bottom: 905 }, ALERT_BAND_BOTTOM, VIEWPORT_H)).toBe(true)
    expect(hiddenBehindBottom({ top: 850, bottom: 880 }, ALERT_BAND_BOTTOM, VIEWPORT_H)).toBe(true)
  })

  it('leaves an element that already clears the alert alone', () => {
    expect(hiddenBehindBottom({ top: 820, bottom: 876 }, ALERT_BAND_BOTTOM, VIEWPORT_H)).toBe(false)
  })

  it('does not chase a focus the user scrolled out of view (no surprise jump)', () => {
    expect(hiddenBehindBottom({ top: 1400, bottom: 1440 }, ALERT_BAND_BOTTOM, VIEWPORT_H)).toBe(false)
    expect(hiddenBehindBottom({ top: VIEWPORT_H, bottom: 1020 }, ALERT_BAND_BOTTOM, VIEWPORT_H)).toBe(false)
    expect(hiddenBehindBottom({ top: -300, bottom: -260 }, -100, VIEWPORT_H)).toBe(false)
  })
})

describe('translateYOf — measure the alert without its 8px entry slide', () => {
  it('returns 0 for no transform or an unknown value', () => {
    expect(translateYOf('none')).toBe(0)
    expect(translateYOf('')).toBe(0)
    expect(translateYOf(undefined)).toBe(0)
    expect(translateYOf('translateY(8px)')).toBe(0)
  })

  it('reads ty from a 2D matrix (computed style of translateY(8px))', () => {
    expect(translateYOf('matrix(1, 0, 0, 1, 0, 8)')).toBe(8)
    expect(translateYOf('matrix(1, 0, 0, 1, 12, -3.5)')).toBe(-3.5)
  })

  it('reads ty from a 3D matrix', () => {
    expect(translateYOf('matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, 6.25, 0, 1)')).toBe(6.25)
  })

  it('returns 0 for a malformed matrix', () => {
    expect(translateYOf('matrix(1, 0)')).toBe(0)
  })

  it('combined with coveredFromBottom gives the settled coverage mid-animation', () => {
    // Alert mounted at 892..964 but still drawn 8px lower by the entry keyframe.
    const drawn = { top: 900, bottom: 972 }
    const ty = translateYOf('matrix(1, 0, 0, 1, 0, 8)')
    const settled = { top: drawn.top - ty, bottom: drawn.bottom - ty }
    expect(coveredFromBottom([settled], 980)).toBe(88)
  })
})

describe('bandTopBelowChrome — land in the toolbar’s final STUCK state', () => {
  // 1280×800 numbers: header 61px, toolbar sticky top 60px, toolbar 72px tall.
  const HEADER_H = 61
  const STUCK_BOTTOM = 60 + 72

  it('targets before the toolbar only clear the header (+ breathing gap)', () => {
    expect(bandTopBelowChrome({ headerH: HEADER_H })).toBe(61 + 16)
  })

  it('a target flush under the toolbar (results grid) lands right under the stuck toolbar', () => {
    // Old rule: 61 + 72 + 16 = 149 → toolbar unstuck at 77, the 16px gap between header and toolbar.
    expect(
      bandTopBelowChrome({ headerH: HEADER_H, toolbarStuckBottom: STUCK_BOTTOM, distanceBelowToolbar: 0 }),
    ).toBe(132)
  })

  it('the breathing gap is capped by the real distance below the toolbar', () => {
    expect(
      bandTopBelowChrome({ headerH: HEADER_H, toolbarStuckBottom: STUCK_BOTTOM, distanceBelowToolbar: 9 }),
    ).toBe(141)
  })

  it('targets well inside the grid (cards) get the full gap under the stuck toolbar', () => {
    expect(
      bandTopBelowChrome({ headerH: HEADER_H, toolbarStuckBottom: STUCK_BOTTOM, distanceBelowToolbar: 40 }),
    ).toBe(132 + 16)
  })

  it('negative distance (visually-hidden heading with -1px margin) counts as flush', () => {
    expect(
      bandTopBelowChrome({ headerH: HEADER_H, toolbarStuckBottom: STUCK_BOTTOM, distanceBelowToolbar: -1 }),
    ).toBe(132)
  })

  it('unknown distance falls back to the full gap; a toolbar shorter than the header never shrinks the chrome', () => {
    expect(bandTopBelowChrome({ headerH: HEADER_H, toolbarStuckBottom: STUCK_BOTTOM })).toBe(148)
    expect(bandTopBelowChrome({ headerH: 80, toolbarStuckBottom: 70, distanceBelowToolbar: 0 })).toBe(80)
  })
})

describe('pinnedScrollRoom — scrolling cannot move a stuck/fixed layer', () => {
  it('fixed layers (skip link) never move with the page', () => {
    expect(pinnedScrollRoom({ position: 'fixed', rectTop: 400, stickyTop: null, pageScroller: true })).toBe(0)
  })

  it('a STUCK sticky toolbar (568×320 open panel) gives 0 → no per-Tab scroll creep', () => {
    expect(pinnedScrollRoom({ position: 'sticky', rectTop: 60, stickyTop: 60, pageScroller: true })).toBe(0)
    expect(pinnedScrollRoom({ position: 'sticky', rectTop: 59.6, stickyTop: 60, pageScroller: true })).toBe(0)
    // WebKit rounds the stuck box to 61 under a 61px header: still stuck, no 1px scroll per Tab.
    expect(pinnedScrollRoom({ position: 'sticky', rectTop: 61, stickyTop: 60, pageScroller: true })).toBe(0)
  })

  it('an in-flow sticky toolbar can move up until it sticks', () => {
    expect(pinnedScrollRoom({ position: 'sticky', rectTop: 700, stickyTop: 60, pageScroller: true })).toBe(640)
  })

  it('sticky inside an inner scroller or without a top offset moves freely with the page', () => {
    expect(pinnedScrollRoom({ position: 'sticky', rectTop: 0, stickyTop: 0, pageScroller: false })).toBe(Infinity)
    expect(pinnedScrollRoom({ position: 'sticky', rectTop: 300, stickyTop: null, pageScroller: true })).toBe(Infinity)
  })
})

describe('createRevealGate — content-resize re-checks while a bottom overlay is open', () => {
  it('re-checks while nothing scrolled since the last reveal', () => {
    const gate = createRevealGate(500)
    expect(gate.allows(500)).toBe(true)
    gate.settled(560) // our own reveal scrolled
    expect(gate.allows(560)).toBe(true)
  })

  it('once the user scrolled, EVERY later resize stays suppressed (not just the first)', () => {
    const gate = createRevealGate(6224)
    expect(gate.allows(5964)).toBe(false) // user scrolled the focus behind the alert
    expect(gate.allows(5964)).toBe(false) // second resize used to pull the page back
    expect(gate.allows(5964)).toBe(false)
  })

  it('a reveal while closed does not reopen; only the next keyboard focus does', () => {
    const gate = createRevealGate(100)
    gate.allows(300)
    gate.settled(300)
    expect(gate.allows(300)).toBe(false)
    gate.reopen(320)
    expect(gate.allows(320)).toBe(true)
    expect(gate.allows(321)).toBe(false)
  })
})
