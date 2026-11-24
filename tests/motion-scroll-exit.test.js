import { describe, it, expect, vi } from 'vitest'
import {
  EXIT_VAR,
  bindScrollExit,
  exitProgress,
  scrollExitMode,
  supportsScrollTimeline,
} from '../src/motion/scroll-exit.js'

describe('exitProgress — old ScrollTrigger range "top top" → "bottom top"', () => {
  it('is 0 while the section top is at or below the viewport top', () => {
    expect(exitProgress(961, 900)).toBe(0)
    expect(exitProgress(0, 900)).toBe(0)
  })

  it('is linear while the section crosses the viewport top', () => {
    expect(exitProgress(-150, 900)).toBeCloseTo(1 / 6)
    expect(exitProgress(-450, 900)).toBe(0.5)
  })

  it('clamps to 1 once the section bottom has passed the viewport top', () => {
    expect(exitProgress(-900, 900)).toBe(1)
    expect(exitProgress(-5000, 900)).toBe(1)
  })

  it('returns 0 for degenerate geometry instead of NaN/Infinity', () => {
    expect(exitProgress(-100, 0)).toBe(0)
    expect(exitProgress(Number.NaN, 900)).toBe(0)
  })
})

describe('supportsScrollTimeline / scrollExitMode', () => {
  it('uses the pure-CSS timeline when CSS.supports says so', () => {
    const css = { supports: vi.fn(() => true) }
    expect(supportsScrollTimeline(css)).toBe(true)
    expect(scrollExitMode(css)).toBe('timeline')
    expect(css.supports).toHaveBeenCalledWith('animation-timeline: view()')
  })

  it('falls back to the JS driver without support or without a CSS object (SSR/node)', () => {
    expect(scrollExitMode({ supports: () => false })).toBe('js')
    expect(scrollExitMode({})).toBe('js')
    expect(supportsScrollTimeline(undefined)).toBe(false)
  })
})

/** Minimal DOM doubles: element with a mutable rect + inline style, window with listeners. */
function setup({ top = 0, height = 900, withIO = true } = {}) {
  const rect = { top, height }
  const style = new Map()
  const el = {
    getBoundingClientRect: () => ({ ...rect }),
    style: {
      setProperty: (k, v) => style.set(k, v),
      removeProperty: (k) => style.delete(k),
    },
  }
  const listeners = new Map()
  const win = {
    addEventListener: vi.fn((type, fn) => listeners.set(type, fn)),
    removeEventListener: vi.fn((type) => listeners.delete(type)),
  }
  let frames = []
  const raf = vi.fn((cb) => {
    frames.push(cb)
    return frames.length
  })
  const caf = vi.fn()
  const flush = () => {
    const due = frames
    frames = []
    due.forEach((cb) => cb(0))
  }
  let ioCallback = null
  const io = { observe: vi.fn(), disconnect: vi.fn() }
  const IO = withIO
    ? vi.fn(function FakeIO(cb) {
        ioCallback = cb
        return io
      })
    : undefined
  const intersect = (isIntersecting) => ioCallback([{ isIntersecting }])
  const scroll = () => listeners.get('scroll')?.()
  return { rect, style, el, win, listeners, raf, caf, flush, IO, io, intersect, scroll }
}

describe('bindScrollExit — JS fallback for browsers without scroll timelines', () => {
  it('writes the initial progress once (page may open already scrolled)', () => {
    const t = setup({ top: -450 })
    bindScrollExit(t.el, t)
    t.flush()
    expect(t.style.get(EXIT_VAR)).toBe('0.5000')
  })

  it('listens to scroll only while the hero is visible, one rAF per burst of events', () => {
    const t = setup({ top: 0 })
    bindScrollExit(t.el, t)
    t.flush()
    expect(t.listeners.has('scroll')).toBe(false)
    t.intersect(true)
    expect(t.listeners.has('scroll')).toBe(true)
    t.flush()
    t.rect.top = -300
    t.scroll()
    t.scroll()
    t.scroll()
    expect(t.raf).toHaveBeenCalledTimes(3) // initial + intersect + ONE for the burst
    t.flush()
    expect(Number(t.style.get(EXIT_VAR))).toBeCloseTo(1 / 3, 4)
  })

  it('detaches when the hero leaves the view and writes the final end state', () => {
    const t = setup({ top: 0 })
    bindScrollExit(t.el, t)
    t.intersect(true)
    t.flush()
    t.rect.top = -2000 // fast jump far past the hero: no scroll frame in between
    t.intersect(false)
    expect(t.listeners.has('scroll')).toBe(false)
    expect(t.listeners.has('resize')).toBe(false)
    t.flush()
    expect(t.style.get(EXIT_VAR)).toBe('1.0000')
  })

  it('skips redundant style writes when the progress did not change', () => {
    const t = setup({ top: 100 })
    const setProperty = vi.spyOn(t.el.style, 'setProperty')
    bindScrollExit(t.el, t)
    t.intersect(true)
    t.flush()
    t.scroll()
    t.flush()
    expect(setProperty).toHaveBeenCalledTimes(1)
  })

  it('without IntersectionObserver it still works, event-driven', () => {
    const t = setup({ top: -900, withIO: false })
    bindScrollExit(t.el, t)
    expect(t.listeners.has('scroll')).toBe(true)
    t.flush()
    expect(t.style.get(EXIT_VAR)).toBe('1.0000')
  })

  it('cleanup removes listeners, cancels the pending frame and restores natural styles', () => {
    const t = setup({ top: -450 })
    const cleanup = bindScrollExit(t.el, t)
    t.intersect(true)
    t.flush()
    t.scroll() // leaves a frame pending
    cleanup()
    expect(t.io.disconnect).toHaveBeenCalled()
    expect(t.listeners.size).toBe(0)
    expect(t.caf).toHaveBeenCalled()
    expect(t.style.has(EXIT_VAR)).toBe(false)
  })
})
