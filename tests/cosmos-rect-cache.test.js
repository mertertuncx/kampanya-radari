import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  attachPointer,
  createInteractionState,
  createRectCache,
} from '../src/components/cosmos/cosmos-interaction.js'

// node ortamı: DOM yok. Pencere = Node EventTarget; ResizeObserver = elle
// tetiklenen taklit (belge boyu değişimini simüle eder); kap = ölçüsü testte
// değiştirilen sahte eleman (yerleşim kayması = scroll/resize OLAYI YOK).
class FakeResizeObserver {
  static instances = []
  constructor(cb) {
    this.cb = cb
    this.targets = []
    this.disconnected = false
    FakeResizeObserver.instances.push(this)
  }
  observe(target) {
    this.targets.push(target)
  }
  disconnect() {
    this.disconnected = true
  }
  /** Tarayıcının belge boyu değişince yaptığı bildirim. */
  fire() {
    if (!this.disconnected) this.cb([])
  }
}

class FakeElement extends EventTarget {
  constructor() {
    super()
    this.style = {}
  }
  closest() {
    return null
  }
}

/** Ölçüsü değiştirilebilen kap; getBoundingClientRect çağrıları sayılır. */
function fakeWrap(top) {
  const wrap = { top, reads: 0 }
  wrap.getBoundingClientRect = () => {
    wrap.reads += 1
    return { left: 0, top: wrap.top, width: 400, height: 400 }
  }
  return wrap
}

function pointer(type, { x = 200, y = 250, pointerType = 'mouse' } = {}) {
  const e = new Event(type)
  e.clientX = x
  e.clientY = y
  e.pointerType = pointerType
  return e
}

const DOC = { documentElement: { nodeName: 'HTML' } }

describe('createRectCache — the cached canvas rect follows layout shifts', () => {
  let win
  beforeEach(() => {
    win = new EventTarget()
    FakeResizeObserver.instances = []
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('measures once and serves the cached rect until something can move the canvas', () => {
    const wrap = fakeWrap(300)
    const rects = createRectCache(wrap, { win, doc: DOC })
    rects.get()
    rects.get()
    expect(wrap.reads).toBe(1)
    rects.detach()
  })

  it.each(['scroll', 'resize'])('re-measures after a window %s event', (type) => {
    const wrap = fakeWrap(300)
    const rects = createRectCache(wrap, { win, doc: DOC })
    rects.get()
    wrap.top = 276
    win.dispatchEvent(new Event(type))
    expect(rects.get().top).toBe(276)
    rects.detach()
  })

  it('re-measures after the document resizes without any scroll/resize event (font swap above the canvas)', () => {
    const wrap = fakeWrap(325.5)
    const rects = createRectCache(wrap, { win, doc: DOC })
    const [ro] = FakeResizeObserver.instances
    expect(ro.targets).toEqual([DOC.documentElement])
    expect(rects.get().top).toBe(325.5)
    wrap.top = 301.5 // bant başlığı bir satır kısaldı → tuval 24 px yukarı
    ro.fire()
    expect(rects.get().top).toBe(301.5)
    rects.detach()
  })

  it('detach removes every invalidation source', () => {
    const wrap = fakeWrap(300)
    const rects = createRectCache(wrap, { win, doc: DOC })
    const [ro] = FakeResizeObserver.instances
    rects.detach()
    expect(ro.disconnected).toBe(true)
    rects.get()
    win.dispatchEvent(new Event('scroll'))
    rects.get()
    expect(wrap.reads).toBe(1)
  })

  it('still works where ResizeObserver is unavailable (scroll/resize only)', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const wrap = fakeWrap(300)
    const rects = createRectCache(wrap, { win, doc: DOC })
    rects.get()
    wrap.top = 280
    win.dispatchEvent(new Event('scroll'))
    expect(rects.get().top).toBe(280)
    rects.detach()
  })
})

describe('cosmos pointer — a press always hit-tests against the live canvas rect', () => {
  // Gezegen istemci y=250'de (tuval üstü 0 iken tuval-yerel 250). Pick, verilen
  // dikdörtgene göre tuval-yerel y hesaplar; yalnız 245–255 arası gezegendir.
  const PLANET = { kind: 'hub', ref: { h: { slug: 'agesa', name: 'AgeSA' } } }
  const PLANET_LOCAL_Y = 250

  function setup({ coarse }) {
    const win = new EventTarget()
    vi.stubGlobal('window', win)
    vi.stubGlobal('Element', FakeElement)
    vi.stubGlobal('ResizeObserver', undefined) // kayma sinyali KAÇSIN: yalnız basış tazeler
    const wrap = fakeWrap(0)
    const rects = createRectCache(wrap, { win, doc: DOC })
    const canvas = new FakeElement()
    const state = createInteractionState()
    const select = vi.fn()
    const pick = vi.fn((_x, y, rect) => (Math.abs(y - rect.top - PLANET_LOCAL_Y) <= 5 ? PLANET : null))
    const detach = attachPointer({
      canvas,
      tipEl: new FakeElement(),
      group: { rotation: { x: 0, y: 0 } },
      state,
      coarse,
      rects,
      pick,
      project: () => ({ x: 200, y: 250, r: 10 }),
      requestDraw: () => {},
      select,
      clearFocus: () => {},
    })
    return { wrap, canvas, state, select, pick, detach: () => (detach(), rects.detach()) }
  }

  /** İşaretçi tuvalde durur (önbellek dolar), sonra üstteki içerik 24 px kısalır. */
  function restThenShift({ wrap, canvas }) {
    canvas.dispatchEvent(pointer('pointermove', { x: 30, y: 30 }))
    wrap.top = -24 // tuval 24 px yukarı; gezegen artık istemci y=226'da
  }

  function clickAt(canvas, y) {
    canvas.dispatchEvent(pointer('pointerdown', { y }))
    window.dispatchEvent(pointer('pointerup', { y }))
  }

  afterEach(() => vi.unstubAllGlobals())

  it('coarse: clicking the planet where it now is opens its card after the canvas moved under a resting mouse', () => {
    const ctx = setup({ coarse: true })
    restThenShift(ctx)
    clickAt(ctx.canvas, PLANET_LOCAL_Y - 24)
    expect(ctx.state.hoverNode).toBe(PLANET)
    ctx.detach()
  })

  it('fine: clicking the planet where it now is selects it after the canvas moved under a resting mouse', () => {
    const ctx = setup({ coarse: false })
    restThenShift(ctx)
    clickAt(ctx.canvas, PLANET_LOCAL_Y - 24)
    expect(ctx.select).toHaveBeenCalledWith('agesa', 'AgeSA')
    ctx.detach()
  })

  it('pointer moves between presses keep using the cached rect (no layout read per move)', () => {
    const ctx = setup({ coarse: false })
    ctx.canvas.dispatchEvent(pointer('pointermove', { x: 30, y: 30 }))
    ctx.canvas.dispatchEvent(pointer('pointermove', { x: 40, y: 40 }))
    ctx.canvas.dispatchEvent(pointer('pointermove', { x: 50, y: 50 }))
    expect(ctx.wrap.reads).toBe(1)
    clickAt(ctx.canvas, 60)
    expect(ctx.wrap.reads).toBe(2) // basış: tek taze ölçüm
    ctx.detach()
  })
})
