import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { attachPointer, createInteractionState } from '../src/components/cosmos/cosmos-interaction.js'

// node ortamı: DOM yok. Tuval/pencere/tooltip için en küçük olay hedefi taklidi
// (Node'un yerleşik EventTarget'ı); `Element` global'i bununla değiştirilir ki
// tooltip tıklaması (onTipTap: `e.target instanceof Element`) çalışsın.
class FakeElement extends EventTarget {
  constructor(closestResult = null) {
    super()
    this.style = {}
    this.closestResult = closestResult
  }
  closest() {
    return this.closestResult
  }
}

function pointer(type, { x = 50, y = 50, pointerType = 'touch' } = {}) {
  const e = new Event(type)
  e.clientX = x
  e.clientY = y
  e.pointerType = pointerType
  return e
}

const NODE = { kind: 'sat', sat: { slug: 'agesa', insurer: 'AgeSA', name: 'BES İade' } }
// CTA bandı tuvalin alt şeridinde (istemci px) — opak, ayrı katman.
const CTA_RECT = { left: 0, right: 100, top: 80, bottom: 100 }

/** `under.hit` = işaretçinin altındaki düğüm (test boyunca değiştirilebilir). */
function setup({ coarse = true } = {}) {
  const canvas = new FakeElement()
  const cta = { getBoundingClientRect: () => CTA_RECT }
  const tipEl = new FakeElement(cta)
  const state = createInteractionState()
  const under = { hit: NODE }
  const select = vi.fn()
  const clearFocus = vi.fn()
  const rect = { left: 0, top: 0, width: 100, height: 100 }
  const detach = attachPointer({
    canvas,
    tipEl,
    group: { rotation: { x: 0, y: 0 } },
    state,
    coarse,
    rects: { get: () => rect, invalidate: () => {} },
    pick: () => under.hit,
    project: () => ({ x: 50, y: 50, r: 10 }),
    requestDraw: () => {},
    select,
    clearFocus,
  })
  return { canvas, tipEl, state, under, select, clearFocus, detach }
}

/** Sürüklemesiz dokunuş/tık: tuvalde pointerdown, pencerede pointerup (attachPointer gibi). */
function tap(canvas, pointerType, at = {}) {
  canvas.dispatchEvent(pointer('pointerdown', { pointerType, ...at }))
  window.dispatchEvent(pointer('pointerup', { pointerType, ...at }))
}

/** Tarayıcının pointerup SONRASI attığı ayrılış çifti. */
function leave(canvas, pointerType) {
  canvas.dispatchEvent(pointer('pointerout', { pointerType }))
  canvas.dispatchEvent(pointer('pointerleave', { pointerType }))
}

describe('cosmos pointer — coarse mode: a tap-opened card is owned by the tap, not by hover', () => {
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('Element', FakeElement)
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each(['touch', 'pen', 'mouse'])(
    'a %s tap opens the card and the trailing pointerout/pointerleave does not clear it',
    (pointerType) => {
      const { canvas, state, detach } = setup()
      tap(canvas, pointerType)
      expect(state.hoverNode).toBe(NODE)
      leave(canvas, pointerType)
      expect(state.hoverNode).toBe(NODE)
      detach()
    },
  )

  it('a no-hover stylus (iPad + Pencil) keeps the card when pointerleave fires right after pointerup', () => {
    const { canvas, state, detach } = setup()
    canvas.dispatchEvent(pointer('pointerdown', { pointerType: 'pen' }))
    window.dispatchEvent(pointer('pointerup', { pointerType: 'pen' }))
    canvas.dispatchEvent(pointer('pointerleave', { pointerType: 'pen' }))
    expect(state.hoverNode).toBe(NODE)
    detach()
  })

  it('a hover pen (S-Pen) moving over the canvas after the tap and then out of range keeps the card', () => {
    const { canvas, state, under, detach } = setup()
    tap(canvas, 'pen')
    under.hit = null // kalem boşluğun üstünden süzülür: kaba modda hover kartı değiştirmez
    canvas.dispatchEvent(pointer('pointermove', { pointerType: 'pen', x: 5, y: 5 }))
    leave(canvas, 'pen')
    expect(state.hoverNode).toBe(NODE)
    detach()
  })

  it('a mouse can travel from the planet onto the CTA (leaving the canvas) and select from it', () => {
    const { canvas, tipEl, state, under, select, detach } = setup()
    tap(canvas, 'mouse')
    leave(canvas, 'mouse') // CTA bandı ayrı katman: ona gitmek tuvalden ayrılmaktır
    expect(state.hoverNode).toBe(NODE)
    under.hit = null // bandın altında başka düğüm yok → CTA'nın işi: seç
    tipEl.dispatchEvent(pointer('click', { pointerType: 'mouse', x: 50, y: 90 }))
    expect(select).toHaveBeenCalledWith('agesa', 'AgeSA')
    expect(state.hoverNode).toBeNull()
    detach()
  })

  it.each(['touch', 'pen', 'mouse'])('a %s tap on empty canvas still closes the card', (pointerType) => {
    const { canvas, state, under, clearFocus, detach } = setup()
    tap(canvas, pointerType)
    expect(state.hoverNode).toBe(NODE)
    under.hit = null
    tap(canvas, pointerType, { x: 5, y: 5 })
    expect(state.hoverNode).toBeNull()
    expect(clearFocus).toHaveBeenCalledTimes(1)
    detach()
  })
})

describe('cosmos pointer — fine mode: the hover card follows the hovering pointer', () => {
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('Element', FakeElement)
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each(['mouse', 'pen'])('a %s leaving the canvas clears the hover card', (pointerType) => {
    const { canvas, state, detach } = setup({ coarse: false })
    canvas.dispatchEvent(pointer('pointermove', { pointerType }))
    expect(state.hoverNode).toBe(NODE)
    canvas.dispatchEvent(pointer('pointerleave', { pointerType }))
    expect(state.hoverNode).toBeNull()
    detach()
  })

  it('a click selects directly — fine mode never opens a tap card', () => {
    const { canvas, state, select, detach } = setup({ coarse: false })
    tap(canvas, 'mouse')
    expect(select).toHaveBeenCalledWith('agesa', 'AgeSA')
    expect(state.hoverNode).toBeNull()
    detach()
  })
})
