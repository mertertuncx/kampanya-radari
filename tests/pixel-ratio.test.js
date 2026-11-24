import { describe, it, expect, vi, afterEach } from 'vitest'
import { watchPixelRatio } from '../src/motion/render-loop.js'

/** Minimal matchMedia stub: each query gets its own list that can be fired. */
function stubWindow(initialDpr) {
  const lists = []
  const win = {
    devicePixelRatio: initialDpr,
    matchMedia: (query) => {
      const listeners = new Set()
      const mql = {
        query,
        addEventListener: (_type, fn) => listeners.add(fn),
        removeEventListener: (_type, fn) => listeners.delete(fn),
        fire: () => [...listeners].forEach((fn) => {
          listeners.delete(fn) // { once: true }
          fn()
        }),
        listenerCount: () => listeners.size,
      }
      lists.push(mql)
      return mql
    },
  }
  vi.stubGlobal('window', win)
  return { win, lists }
}

afterEach(() => vi.unstubAllGlobals())

describe('watchPixelRatio — devicePixelRatio changes (HiDPI move / zoom)', () => {
  it('reports the new ratio and re-arms on the new resolution', () => {
    const { win, lists } = stubWindow(1)
    const onChange = vi.fn()
    watchPixelRatio(onChange)
    expect(lists.at(-1).query).toBe('(resolution: 1dppx)')

    win.devicePixelRatio = 2
    lists.at(-1).fire()
    expect(onChange).toHaveBeenCalledWith(2)
    expect(lists.at(-1).query).toBe('(resolution: 2dppx)')

    win.devicePixelRatio = 1.5
    lists.at(-1).fire()
    expect(onChange).toHaveBeenLastCalledWith(1.5)
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('stops listening after cleanup', () => {
    const { lists } = stubWindow(1)
    const onChange = vi.fn()
    const stop = watchPixelRatio(onChange)
    stop()
    expect(lists.at(-1).listenerCount()).toBe(0)
  })
})
