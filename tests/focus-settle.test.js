import { describe, it, expect, vi, afterEach } from 'vitest'
import { focusWhenScrollSettles, pendingFocusKeyAction, settleStep } from '../src/components/app/page-scroll.js'

// Skip link / "kampanyalarını listele": focus moves to the results heading only once
// the page has STOPPED scrolling. Live trace (Lenis, 1280×800, 5.6k px jump): the old
// 1800 ms ceiling ran out in the lerp tail, focus moved with 2–5 px still to go and
// the page kept sliding after focus (toolbar measured at 62.05 instead of 60).

const STILL = 10 // page-scroll.js SETTLE_STILL_FRAMES
const FRAME_MS = 16

describe('settleStep — per-frame settle decision', () => {
  const base = { y: 100, lastY: 100, stillFrames: 0, busy: false, elapsedMs: 0 }

  it('counts unchanged frames and settles after the still streak', () => {
    expect(settleStep({ ...base, stillFrames: STILL - 2 })).toEqual({ stillFrames: STILL - 1, done: false, capped: false })
    expect(settleStep({ ...base, stillFrames: STILL - 1 })).toEqual({ stillFrames: STILL, done: true, capped: false })
  })

  it('a moved frame resets the streak', () => {
    expect(settleStep({ ...base, y: 101, stillFrames: 7 })).toEqual({ stillFrames: 0, done: false, capped: false })
  })

  it('a busy Lenis frame counts as moving even when scrollY did not change (sub-pixel tail)', () => {
    expect(settleStep({ ...base, busy: true, stillFrames: STILL - 1 })).toEqual({ stillFrames: 0, done: false, capped: false })
  })

  it('without Lenis the 1800 ms ceiling still forces focus during an endless scroll', () => {
    expect(settleStep({ ...base, y: 200, elapsedMs: 1799 }).done).toBe(false)
    expect(settleStep({ ...base, y: 200, elapsedMs: 1800 }).done).toBe(true)
  })

  it('while Lenis is landing the ceiling is extended, but not unbounded', () => {
    expect(settleStep({ ...base, busy: true, elapsedMs: 2500 }).done).toBe(false)
    expect(settleStep({ ...base, busy: true, elapsedMs: 5000 })).toMatchObject({ done: true, capped: true })
  })

  it('a still streak that completes at the ceiling is a settle, not a cap', () => {
    expect(settleStep({ ...base, stillFrames: STILL - 1, elapsedMs: 1800 })).toMatchObject({ done: true, capped: false })
  })

  it('does not mutate its input', () => {
    const input = Object.freeze({ ...base, stillFrames: 3 })
    expect(() => settleStep(input)).not.toThrow()
    expect(input.stillFrames).toBe(3)
  })
})

/** DOM-less window + manual frame clock. */
function fakeEnv() {
  let now = 0
  let queue = []
  const listeners = new Map()
  const win = {
    scrollY: 0,
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
  }
  vi.stubGlobal('window', win)
  vi.stubGlobal('performance', { now: () => now })
  vi.stubGlobal('requestAnimationFrame', (cb) => queue.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => {
    queue = []
  })
  const frame = () => {
    now += FRAME_MS
    const due = queue
    queue = []
    due.forEach((cb) => cb(now))
  }
  const frames = (n) => Array.from({ length: n }).forEach(frame)
  const fire = (type, init = {}) => listeners.get(type)?.({ type, ...init })
  return { win, frame, frames, fire, listeners, elapsed: () => now }
}

describe('focusWhenScrollSettles — focus only after the landing', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('Lenis tail: waits past 1800 ms while Lenis is still smooth-scrolling, focuses once it finishes', () => {
    const env = fakeEnv()
    const el = { focus: vi.fn() }
    const lenisRef = { current: { isScrolling: 'smooth' } }
    focusWhenScrollSettles(el, lenisRef)
    env.win.scrollY = 5580 // the tail: sub-pixel steps, scrollY stuck on one integer
    env.frames(Math.ceil(2200 / FRAME_MS))
    expect(env.elapsed()).toBeGreaterThan(1800)
    expect(el.focus).not.toHaveBeenCalled()
    env.win.scrollY = 5585
    lenisRef.current = { isScrolling: false } // Lenis reached its target
    env.frame()
    expect(el.focus).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('without Lenis (reduced motion / touch): focuses after the still streak, as before', () => {
    const env = fakeEnv()
    const el = { focus: vi.fn() }
    focusWhenScrollSettles(el, { current: null })
    env.win.scrollY = 6879
    env.frames(STILL)
    expect(el.focus).not.toHaveBeenCalled()
    env.frame()
    expect(el.focus).toHaveBeenCalledTimes(1)
  })

  it('user input during the landing wins: focus is left alone', () => {
    const env = fakeEnv()
    const el = { focus: vi.fn() }
    focusWhenScrollSettles(el, { current: { isScrolling: 'smooth' } })
    env.frames(5)
    env.fire('wheel')
    env.frames(400)
    expect(el.focus).not.toHaveBeenCalled()
  })

  // Live repro (Chromium 1280×800, Lenis): Tab 200–1200 ms after the skip link's Enter
  // went to the header wordmark (y stayed 5586), the next Tab to a coverage node and the
  // page jumped back to 2319 — the pending move was cancelled by the Tab keydown itself.
  it('Tab while the move is pending: focus moves NOW (before the browser handles Tab), no later re-focus', () => {
    const env = fakeEnv()
    const el = { focus: vi.fn() }
    focusWhenScrollSettles(el, { current: { isScrolling: 'smooth' } })
    env.frames(18) // ~300 ms into the glide
    env.fire('keydown', { key: 'Tab' })
    expect(el.focus).toHaveBeenCalledTimes(1)
    expect(el.focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(env.listeners.size).toBe(0) // all input listeners removed
    env.frames(400)
    expect(el.focus).toHaveBeenCalledTimes(1)
  })

  it('Shift+Tab: the Shift keydown that comes first keeps the move pending; Tab then finishes it', () => {
    const env = fakeEnv()
    const el = { focus: vi.fn() }
    focusWhenScrollSettles(el, { current: { isScrolling: 'smooth' } })
    env.frames(5)
    env.fire('keydown', { key: 'Shift', shiftKey: true })
    expect(env.listeners.has('keydown')).toBe(true)
    env.fire('keydown', { key: 'Tab', shiftKey: true })
    expect(el.focus).toHaveBeenCalledTimes(1)
  })

  it('any other key still cancels the move (the user acts on their own)', () => {
    const env = fakeEnv()
    const el = { focus: vi.fn() }
    focusWhenScrollSettles(el, { current: null })
    env.frames(3)
    env.fire('keydown', { key: 'PageUp' })
    env.frames(400)
    expect(el.focus).not.toHaveBeenCalled()
  })

  it('Tab with a landing target: the glide is finished instantly on the scrollToId landing, then focus', () => {
    const env = fakeEnv()
    class FakeElement {}
    vi.stubGlobal('HTMLElement', FakeElement)
    // No header/toolbar in this DOM → chromeBandTop = header fallback (64) + gap (16) = 80.
    vi.stubGlobal('document', {
      querySelector: () => null,
      getElementById: () => null,
      body: null,
      documentElement: { scrollHeight: 20_000 },
    })
    env.win.innerHeight = 800
    const order = []
    const lenis = {
      isScrolling: 'smooth',
      resize: vi.fn(),
      scrollTo: vi.fn((top, opts) => order.push(['scrollTo', top, opts])),
    }
    const section = Object.assign(new FakeElement(), { offsetTop: 5666, offsetParent: null, parentElement: null, offsetHeight: 2000 })
    const el = { focus: vi.fn(() => order.push(['focus'])) }
    focusWhenScrollSettles(el, { current: lenis }, { landOn: section })
    env.win.scrollY = 3000 // mid-glide
    env.frames(18)
    env.fire('keydown', { key: 'Tab' })
    expect(lenis.resize).toHaveBeenCalled()
    expect(order).toEqual([['scrollTo', 5666 - 80, { immediate: true, force: true }], ['focus']])
  })

  // Live (desktop, motion on, 6 workers + SwiftShader): the 5 s ceiling moved focus while
  // Lenis was still gliding (252 px short); the next Tab came after the pending listener was
  // gone, its focus scroll overshot 193 px and the still-running glide pulled back (reversal).
  describe('ceiling reached while Lenis is still gliding: the glide is finished first, then focus', () => {
    const LANDING = 5666 - 80 // section offsetTop − (header fallback 64 + gap 16)
    function landingSetup() {
      const env = fakeEnv()
      class FakeElement {}
      vi.stubGlobal('HTMLElement', FakeElement)
      vi.stubGlobal('document', {
        querySelector: () => null,
        getElementById: () => null,
        body: null,
        documentElement: { scrollHeight: 20_000 },
      })
      env.win.innerHeight = 800
      const order = []
      const lenis = {
        isScrolling: 'smooth',
        resize: vi.fn(),
        scrollTo: vi.fn((top, opts) => {
          order.push(['scrollTo', top, opts])
          env.win.scrollY = top
        }),
      }
      const section = Object.assign(new FakeElement(), { offsetTop: 5666, offsetParent: null, parentElement: null, offsetHeight: 2000 })
      const el = { focus: vi.fn(() => order.push(['focus'])) }
      return { env, lenis, section, el, order }
    }

    it('cap while busy: instant landing on the scrollToId target BEFORE focus (no focus mid-glide)', () => {
      const { env, lenis, section, el, order } = landingSetup()
      focusWhenScrollSettles(el, { current: lenis }, { landOn: section })
      env.win.scrollY = LANDING - 252 // the measured gap at the ceiling
      env.frames(Math.ceil(5000 / FRAME_MS) + 1)
      expect(order).toEqual([['scrollTo', LANDING, { immediate: true, force: true }], ['focus']])
      expect(env.win.scrollY).toBe(LANDING)
    })

    it('cap without a landing target: focus only (nothing to finish)', () => {
      const { env, lenis, el, order } = landingSetup()
      focusWhenScrollSettles(el, { current: lenis })
      env.frames(Math.ceil(5000 / FRAME_MS) + 1)
      expect(order).toEqual([['focus']])
    })

    it('a normal settle (Lenis done, page still) does not jump', () => {
      const { env, lenis, section, el, order } = landingSetup()
      focusWhenScrollSettles(el, { current: lenis }, { landOn: section })
      env.win.scrollY = LANDING
      lenis.isScrolling = false
      env.frames(STILL + 1)
      expect(order).toEqual([['focus']])
    })

    it('finish() (Tab forwarded by withTransition before the listener existed): same path, once', () => {
      const { env, lenis, section, el, order } = landingSetup()
      const pending = focusWhenScrollSettles(el, { current: lenis }, { landOn: section })
      env.win.scrollY = 1200
      pending.finish()
      pending.finish()
      env.frames(400)
      expect(order).toEqual([['scrollTo', LANDING, { immediate: true, force: true }], ['focus']])
    })

    it('finish() after the move already happened is a no-op', () => {
      const { env, lenis, el } = landingSetup()
      const pending = focusWhenScrollSettles(el, { current: lenis })
      lenis.isScrolling = false
      env.frames(STILL + 1)
      pending.finish()
      expect(el.focus).toHaveBeenCalledTimes(1)
    })
  })

  // Live trace (Pixel 7, native CSS smooth scroll, 6 workers): Tab → instant jump to 6879 →
  // next frame 7568 (the compositor added one more animation step on top) → focus band 7260.
  describe('after the instant landing (native smooth scroll): stray compositor step is undone', () => {
    const LANDING = 5666 - 80 // section offsetTop − (header fallback 64 + gap 16)
    function nativeSetup({ active = undefined } = {}) {
      const env = fakeEnv()
      class FakeElement {}
      vi.stubGlobal('HTMLElement', FakeElement)
      vi.stubGlobal('document', {
        querySelector: () => null,
        getElementById: () => null,
        body: null,
        activeElement: active?.(FakeElement),
        documentElement: { scrollHeight: 20_000 },
      })
      env.win.innerHeight = 800
      env.win.scrollTo = vi.fn(({ top }) => {
        env.win.scrollY = top
      })
      const section = Object.assign(new FakeElement(), { offsetTop: 5666, offsetParent: null, parentElement: null, offsetHeight: 2000 })
      const el = { focus: vi.fn() }
      focusWhenScrollSettles(el, { current: null }, { landOn: section })
      env.win.scrollY = 321 // mid-glide (native smooth scroll)
      env.frames(5)
      env.fire('keydown', { key: 'Tab' })
      return env
    }

    it('re-asserts the landing on the next frame when the page drifts with no user input', () => {
      const env = nativeSetup()
      expect(env.win.scrollY).toBe(LANDING)
      env.win.scrollY = LANDING + 689 // stray compositor step
      env.frame()
      expect(env.win.scrollY).toBe(LANDING)
      expect(env.win.scrollTo).toHaveBeenLastCalledWith({ top: LANDING, behavior: 'instant' })
    })

    it('leaves the browser’s own focus scroll alone when the focused element would be hidden at the landing', () => {
      // Focused element 300 px below the viewport bottom at the landing → browser scrolled to it.
      const env = nativeSetup({
        active: (FakeElement) => Object.assign(new FakeElement(), { getBoundingClientRect: () => ({ top: 700, bottom: 724 }) }),
      })
      env.win.scrollY = LANDING + 400
      env.frame()
      expect(env.win.scrollY).toBe(LANDING + 400)
    })

    it('user input ends the guard', () => {
      const env = nativeSetup()
      env.fire('wheel')
      env.win.scrollY = LANDING + 200
      env.frames(3)
      expect(env.win.scrollY).toBe(LANDING + 200)
    })
  })

  it('pendingFocusKeyAction: Tab finishes, bare modifiers are ignored, other keys cancel', () => {
    expect(pendingFocusKeyAction('Tab')).toBe('finish')
    for (const key of ['Shift', 'Control', 'Alt', 'Meta']) expect(pendingFocusKeyAction(key)).toBe('ignore')
    for (const key of ['Enter', ' ', 'ArrowDown', 'PageDown', 'End', 'a']) expect(pendingFocusKeyAction(key)).toBe('cancel')
  })

  it('a missing target is a no-op (no frame loop is started), with an inert handle', () => {
    const env = fakeEnv()
    const raf = vi.fn()
    vi.stubGlobal('requestAnimationFrame', raf)
    const pending = focusWhenScrollSettles(null)
    env.frames(3)
    expect(raf).not.toHaveBeenCalled()
    expect(() => pending.finish()).not.toThrow()
  })
})
