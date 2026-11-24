import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  horizontalRevealDelta,
  revealCellInBox,
  onScrollBoxFocus,
} from '../src/components/resmi/table-focus.js'

// 320px finding: sticky "ŞİRKET" column ends at x=137 (+8 gap); box inner right 303 (−8 gap).
const LEAD_RIGHT = 137
const BOX_RIGHT = 303
const LEFT = LEAD_RIGHT + 8
const RIGHT = BOX_RIGHT - 8

// Header rects from the finding: one sticks out past the right edge, one sits under the sticky column.
const PAST_RIGHT_EDGE = { left: 260, right: 330 }
const UNDER_STICKY = { left: 42, right: 147 }

describe('horizontalRevealDelta — keep a focused header clear of the sticky first column', () => {
  it('is 0 when the element is fully inside the visible band', () => {
    expect(horizontalRevealDelta({ left: 150, right: 250 }, LEFT, RIGHT)).toBe(0)
  })

  it('scrolls left (negative) when the element sits under the sticky column (Shift+Tab case)', () => {
    expect(horizontalRevealDelta(UNDER_STICKY, LEFT, RIGHT)).toBe(UNDER_STICKY.left - LEFT)
  })

  it('scrolls right by the minimum when the element overflows the right edge', () => {
    expect(horizontalRevealDelta(PAST_RIGHT_EDGE, LEFT, RIGHT)).toBe(PAST_RIGHT_EDGE.right - RIGHT)
  })

  it('aligns the left edge when the element is wider than the band', () => {
    expect(horizontalRevealDelta({ left: 200, right: 500 }, LEFT, RIGHT)).toBe(200 - LEFT)
  })
})

/**
 * Minimal DOM stand-in (Vitest runs in plain Node, no jsdom): a `.dtable__scroll`
 * box with a sticky lead header and one focused sort button. `focusVisible` is
 * what the browser reports for `:focus-visible` — true for Tab/Shift+Tab, false
 * for a mouse click or touch tap.
 */
function fakeTable({ rect, focusVisible, sticky = false }) {
  class FakeHTMLElement {}
  vi.stubGlobal('HTMLElement', FakeHTMLElement)
  const cell = { hasAttribute: (name) => name === 'data-sticky' && sticky }
  const lead = { getBoundingClientRect: () => ({ left: 0, right: LEAD_RIGHT }) }
  const target = Object.assign(new FakeHTMLElement(), {
    matches: (selector) => selector === ':focus-visible' && focusVisible,
    closest: (selector) => (selector === 'th, td' ? cell : null),
    getBoundingClientRect: () => rect,
  })
  const box = Object.assign(new FakeHTMLElement(), {
    clientLeft: 0,
    clientWidth: BOX_RIGHT,
    contains: (el) => el === target,
    getBoundingClientRect: () => ({ left: 0, right: BOX_RIGHT }),
    querySelector: (selector) => (selector === 'thead th[data-sticky]' ? lead : null),
    scrollBy: vi.fn(),
  })
  vi.stubGlobal('document', { activeElement: target })
  return { box, target }
}

describe('revealCellInBox — only keyboard focus moves the table', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['past the right edge', PAST_RIGHT_EDGE],
    ['under the sticky column', UNDER_STICKY],
  ])('leaves the box still for a mouse/touch focus on a header %s (the click must land)', (_, rect) => {
    const { box, target } = fakeTable({ rect, focusVisible: false })
    revealCellInBox(box, target)
    expect(box.scrollBy).not.toHaveBeenCalled()
  })

  it('scrolls a keyboard-focused header past the right edge into the visible band', () => {
    const { box, target } = fakeTable({ rect: PAST_RIGHT_EDGE, focusVisible: true })
    revealCellInBox(box, target)
    expect(box.scrollBy).toHaveBeenCalledWith({
      left: PAST_RIGHT_EDGE.right - RIGHT,
      behavior: 'instant',
    })
  })

  it('scrolls a keyboard-focused header out from under the sticky column', () => {
    const { box, target } = fakeTable({ rect: UNDER_STICKY, focusVisible: true })
    revealCellInBox(box, target)
    expect(box.scrollBy).toHaveBeenCalledWith({ left: UNDER_STICKY.left - LEFT, behavior: 'instant' })
  })

  it('does not touch the sticky column’s own controls', () => {
    const { box, target } = fakeTable({ rect: UNDER_STICKY, focusVisible: true, sticky: true })
    revealCellInBox(box, target)
    expect(box.scrollBy).not.toHaveBeenCalled()
  })

  it('does nothing when focus already moved on before the frame ran', () => {
    const { box, target } = fakeTable({ rect: PAST_RIGHT_EDGE, focusVisible: true })
    vi.stubGlobal('document', { activeElement: null })
    revealCellInBox(box, target)
    expect(box.scrollBy).not.toHaveBeenCalled()
  })

  it('does nothing when the scroll region itself takes focus', () => {
    const { box } = fakeTable({ rect: PAST_RIGHT_EDGE, focusVisible: true })
    vi.stubGlobal('document', { activeElement: box })
    revealCellInBox(box, box)
    expect(box.scrollBy).not.toHaveBeenCalled()
  })
})

describe('onScrollBoxFocus — focusin handler on the scroll region', () => {
  afterEach(() => vi.unstubAllGlobals())

  function focusIn(focusVisible) {
    const { box, target } = fakeTable({ rect: PAST_RIGHT_EDGE, focusVisible })
    const frames = []
    vi.stubGlobal('requestAnimationFrame', (cb) => frames.push(cb))
    onScrollBoxFocus({ currentTarget: box, target })
    return { box, frames }
  }

  it('defers the correction to the next frame (the browser’s own focus scroll runs first)', () => {
    const { box, frames } = focusIn(true)
    expect(box.scrollBy).not.toHaveBeenCalled()
    expect(frames).toHaveLength(1)
    frames[0]()
    expect(box.scrollBy).toHaveBeenCalledTimes(1)
  })

  it('a mouse press on a partly hidden header never scrolls, even after the frame', () => {
    const { box, frames } = focusIn(false)
    frames.forEach((run) => run())
    expect(box.scrollBy).not.toHaveBeenCalled()
  })
})
