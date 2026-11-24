import { describe, it, expect, vi } from 'vitest'
import {
  createLenisDriver,
  createRafTicker,
  followExternalScroll,
  holdInstantScroll,
} from '../src/motion/smooth-scroll.js'

describe('holdInstantScroll — shared scroll-behavior lock (Lenis + reload restoration)', () => {
  const fakeRoot = (behavior = '') => ({ style: { scrollBehavior: behavior } })

  it('forces auto while held and restores the original inline value', () => {
    const root = fakeRoot('smooth')
    const release = holdInstantScroll(root)
    expect(root.style.scrollBehavior).toBe('auto')
    release()
    expect(root.style.scrollBehavior).toBe('smooth')
  })

  it('one holder releasing does not undo the other holder’s auto (counted)', () => {
    const root = fakeRoot('')
    const restore = holdInstantScroll(root) // reload restoration window
    const lenis = holdInstantScroll(root) // Lenis starts meanwhile
    restore()
    expect(root.style.scrollBehavior).toBe('auto')
    lenis()
    expect(root.style.scrollBehavior).toBe('')
  })

  it('release is idempotent (a double teardown cannot drop another holder)', () => {
    const root = fakeRoot('')
    const a = holdInstantScroll(root)
    const b = holdInstantScroll(root)
    a()
    a()
    expect(root.style.scrollBehavior).toBe('auto')
    b()
    expect(root.style.scrollBehavior).toBe('')
  })
})

/** Ticker stand-in: run(delta) calls every listener once with (time, deltaMs). */
function fakeTicker() {
  const listeners = new Set()
  let time = 0
  return {
    add: (fn) => listeners.add(fn),
    remove: (fn) => listeners.delete(fn),
    size: () => listeners.size,
    run(deltaMs = 16) {
      time += deltaMs / 1000
      ;[...listeners].forEach((fn) => fn(time, deltaMs))
    },
  }
}

function fakeLenis() {
  return { raf: vi.fn(), isScrolling: false }
}

describe('createLenisDriver — Lenis only ticks while it is actually scrolling', () => {
  it('does not register a ticker listener until woken (idle page requests no frames)', () => {
    const ticker = fakeTicker()
    createLenisDriver(fakeLenis(), ticker)
    expect(ticker.size()).toBe(0)
  })

  it('keeps ticking during a smooth scroll and detaches a few frames after it ends', () => {
    const ticker = fakeTicker()
    const lenis = fakeLenis()
    const driver = createLenisDriver(lenis, ticker)
    driver.wake()
    lenis.isScrolling = 'smooth'
    for (let i = 0; i < 10; i++) ticker.run()
    expect(ticker.size()).toBe(1)
    lenis.isScrolling = false
    ticker.run()
    ticker.run()
    expect(driver.isAwake()).toBe(true)
    ticker.run()
    expect(driver.isAwake()).toBe(false)
    expect(ticker.size()).toBe(0)
  })

  it('does not feed the sleep gap to Lenis on wake (no jump on the first frame)', () => {
    const ticker = fakeTicker()
    const lenis = fakeLenis()
    const driver = createLenisDriver(lenis, ticker)
    driver.wake()
    lenis.isScrolling = 'smooth'
    ticker.run(16)
    ticker.run(16)
    const before = lenis.raf.mock.calls.at(-1)[0]
    lenis.isScrolling = false
    ticker.run(16)
    ticker.run(16)
    ticker.run(16) // asleep now
    driver.wake()
    ticker.run(5000) // first frame after a 5 s nap
    const afterWake = lenis.raf.mock.calls.at(-1)[0]
    expect(afterWake - lenis.raf.mock.calls.at(-2)[0]).toBe(0)
    expect(before).toBeGreaterThan(0)
  })

  it('caps a single long frame so a stalled main thread cannot teleport the scroll', () => {
    const ticker = fakeTicker()
    const lenis = fakeLenis()
    const driver = createLenisDriver(lenis, ticker)
    driver.wake()
    lenis.isScrolling = 'smooth'
    ticker.run(16)
    ticker.run(900)
    const [prev, last] = lenis.raf.mock.calls.slice(-2).map((c) => c[0])
    expect(last - prev).toBe(100)
  })

  it('wake() while already awake resets the idle countdown without double-registering', () => {
    const ticker = fakeTicker()
    const lenis = fakeLenis()
    const driver = createLenisDriver(lenis, ticker)
    driver.wake()
    ticker.run()
    ticker.run()
    driver.wake()
    ticker.run()
    ticker.run()
    expect(driver.isAwake()).toBe(true)
    expect(ticker.size()).toBe(1)
  })
})

/**
 * Lenis 1.3 shape mid-wheel: the animation runs from `from` to `to`, Lenis last
 * wrote `animatedScroll`; `actualScroll` is what the browser reports now.
 */
function smoothLenis({ animated = 7700, to = 7624, actual = animated } = {}) {
  return {
    isScrolling: 'smooth',
    animatedScroll: animated,
    targetScroll: to,
    actualScroll: actual,
    animate: { isRunning: true, from: 7824, to, value: animated },
    scrollTo: vi.fn(),
    raf: vi.fn(),
  }
}

describe('followExternalScroll — Lenis adopts the browser’s own scroll moves (scroll anchoring)', () => {
  it('shifts the whole running animation by the anchoring delta so the view does not jump back', () => {
    // The deferred grid above the viewport opened (+1411 px); the browser anchored.
    const lenis = smoothLenis({ animated: 7700, to: 7624, actual: 7700 + 1411 })
    expect(followExternalScroll(lenis)).toBe(1411)
    expect(lenis.animatedScroll).toBe(9111)
    expect(lenis.targetScroll).toBe(7624 + 1411)
    expect(lenis.animate).toMatchObject({ from: 7824 + 1411, to: 7624 + 1411, value: 9111 })
    // Remaining wheel travel is preserved (momentum not cut), no snap-scroll issued
    expect(lenis.animate.to - lenis.animate.value).toBe(7624 - 7700)
    expect(lenis.scrollTo).not.toHaveBeenCalled()
  })

  it('ignores sub-pixel rounding between what Lenis wrote and what scrollY reports', () => {
    const lenis = smoothLenis({ animated: 7700.4, actual: 7701 })
    expect(followExternalScroll(lenis)).toBe(0)
    expect(lenis.animatedScroll).toBe(7700.4)
  })

  it('leaves an idle / natively scrolling Lenis alone (it syncs itself from native scroll events)', () => {
    for (const isScrolling of [false, 'native']) {
      const lenis = { ...smoothLenis({ actual: 9000 }), isScrolling }
      expect(followExternalScroll(lenis)).toBe(0)
      expect(lenis.animatedScroll).toBe(7700)
    }
  })

  it('falls back to an immediate resync when the Lenis animation internals are not as expected', () => {
    const lenis = { ...smoothLenis({ actual: 9111 }), animate: undefined }
    expect(followExternalScroll(lenis)).toBe(1411)
    expect(lenis.scrollTo).toHaveBeenCalledWith(9111, { immediate: true, force: true })
  })

  it('is a no-op when the scroll position is unknown (never throws on a partial Lenis)', () => {
    expect(followExternalScroll({ isScrolling: 'smooth', raf: vi.fn() })).toBe(0)
  })

  it('a programmatic landing re-resolves its target instead of shifting it (drift came from BELOW the target)', () => {
    // WebKit: filtered grid cards changed under the viewport → anchoring moved scrollY −16,
    // but the target (grid top) stayed put. Blind shifting landed the grid 16px low.
    const lenis = smoothLenis({ animated: 7836, to: 6276, actual: 7820 })
    expect(followExternalScroll(lenis, () => 6276)).toBe(-16)
    expect(lenis.animate.to).toBe(6276)
    expect(lenis.targetScroll).toBe(6276)
    expect(lenis.animate.value).toBe(7820)
    expect(lenis.animatedScroll).toBe(7820)
  })

  it('a non-finite resolved target falls back to the shift', () => {
    const lenis = smoothLenis({ animated: 7700, to: 7624, actual: 7700 + 100 })
    followExternalScroll(lenis, () => NaN)
    expect(lenis.animate.to).toBe(7724)
  })

  it('driver.aim() feeds the resolver to the drift step; it is dropped when the animation ends or on disarm()', () => {
    const ticker = fakeTicker()
    const lenis = smoothLenis({ animated: 7836, to: 6276, actual: 7820 })
    const resolve = vi.fn(() => 6276)
    const driver = createLenisDriver(lenis, ticker)
    driver.aim(resolve)
    ticker.run()
    expect(resolve).toHaveBeenCalledTimes(1)
    // Animation over → resolver released; a later drift (user wheel) shifts as before.
    lenis.isScrolling = false
    ticker.run()
    Object.assign(lenis, smoothLenis({ animated: 7000, to: 6900, actual: 7050 }))
    ticker.run()
    expect(resolve).toHaveBeenCalledTimes(1)
    expect(lenis.animate.to).toBe(6950)

    driver.aim(resolve)
    driver.disarm()
    Object.assign(lenis, smoothLenis({ animated: 7000, to: 6900, actual: 7050 }))
    ticker.run()
    expect(resolve).toHaveBeenCalledTimes(1)
  })

  it('the driver adopts the drift BEFORE advancing Lenis, so the frame continues from the anchored spot', () => {
    const ticker = fakeTicker()
    const lenis = smoothLenis({ animated: 7700, actual: 7700 + 1368 })
    const seenAtRaf = []
    lenis.raf.mockImplementation(() => seenAtRaf.push(lenis.animatedScroll))
    createLenisDriver(lenis, ticker).wake()
    ticker.run()
    expect(seenAtRaf).toEqual([9068])
  })
})

/** Manual rAF: flush(ms) runs the frames queued so far at timestamp ms. */
function fakeRaf() {
  let queue = new Map()
  let nextId = 1
  return {
    raf: vi.fn((cb) => {
      const id = nextId++
      queue.set(id, cb)
      return id
    }),
    caf: vi.fn((id) => queue.delete(id)),
    pending: () => queue.size,
    flush(nowMs) {
      const due = queue
      queue = new Map()
      due.forEach((cb) => cb(nowMs))
    },
  }
}

describe('createRafTicker — on-demand rAF clock (replaces gsap.ticker)', () => {
  it('requests no frame while it has no listeners', () => {
    const r = fakeRaf()
    const ticker = createRafTicker(r)
    expect(r.pending()).toBe(0)
    expect(ticker.isRunning()).toBe(false)
  })

  it('runs while a listener is attached and passes (seconds, deltaMs) with a 0 first delta', () => {
    const r = fakeRaf()
    const ticker = createRafTicker(r)
    const fn = vi.fn()
    ticker.add(fn)
    r.flush(1000)
    r.flush(1016)
    r.flush(1050)
    expect(fn.mock.calls).toEqual([
      [1, 0],
      [1.016, 16],
      [1.05, 34],
    ])
    expect(r.pending()).toBe(1)
  })

  it('stops requesting frames once the last listener is removed (idle page = 0 rAF/s)', () => {
    const r = fakeRaf()
    const ticker = createRafTicker(r)
    const fn = vi.fn()
    ticker.add(fn)
    r.flush(0)
    ticker.remove(fn)
    expect(r.caf).toHaveBeenCalledTimes(1)
    expect(r.pending()).toBe(0)
    expect(ticker.isRunning()).toBe(false)
  })

  it('a listener removing itself inside its frame ends the loop without a stray frame', () => {
    const r = fakeRaf()
    const ticker = createRafTicker(r)
    const selfRemoving = vi.fn(() => ticker.remove(selfRemoving))
    ticker.add(selfRemoving)
    r.flush(0)
    expect(selfRemoving).toHaveBeenCalledTimes(1)
    expect(r.pending()).toBe(0)
  })

  it('re-adding inside a frame schedules exactly one next frame', () => {
    const r = fakeRaf()
    const ticker = createRafTicker(r)
    const fn = vi.fn(() => {
      ticker.remove(fn)
      ticker.add(fn)
    })
    ticker.add(fn)
    r.flush(0)
    expect(r.pending()).toBe(1)
  })

  it('does not count the sleep gap as a delta after restarting', () => {
    const r = fakeRaf()
    const ticker = createRafTicker(r)
    const fn = vi.fn()
    ticker.add(fn)
    r.flush(100)
    ticker.remove(fn)
    ticker.add(fn)
    r.flush(9000)
    expect(fn.mock.calls.at(-1)).toEqual([9, 0])
  })

  it('drives createLenisDriver end-to-end: wakes, scrolls, then goes fully idle', () => {
    const r = fakeRaf()
    const ticker = createRafTicker(r)
    const lenis = fakeLenis()
    const driver = createLenisDriver(lenis, ticker)
    expect(r.pending()).toBe(0)
    driver.wake()
    lenis.isScrolling = 'smooth'
    for (let t = 0; t < 10; t++) r.flush(t * 16)
    expect(lenis.raf).toHaveBeenCalledTimes(10)
    lenis.isScrolling = false
    r.flush(160)
    r.flush(176)
    r.flush(192)
    expect(driver.isAwake()).toBe(false)
    expect(r.pending()).toBe(0)
  })
})
