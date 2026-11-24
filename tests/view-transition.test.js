import { describe, it, expect, vi, afterEach } from 'vitest'
import { withTransition } from '../src/components/app/view-transition.js'

// Coverage node "kampanyalarını listele" with motion on: the filter update and the
// follow-up (scroll + pending focus move) wait for the View Transition's update callback.
// Live: a Tab 0–30 ms after Enter went to the NEXT coverage node — the pending focus
// move had not been armed yet. A Tab in that gap now applies the update + follow-up first.

/** Fake View Transitions document + window keydown listeners (capture). */
function fakeEnv({ supported = true } = {}) {
  const listeners = new Map()
  let pendingCallback = null
  let resolveDone = () => {}
  const transition = {
    skipTransition: vi.fn(),
    ready: Promise.resolve(),
    updateCallbackDone: new Promise((resolve) => {
      resolveDone = resolve
    }),
  }
  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: false }),
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type, fn) => {
      if (listeners.get(type) === fn) listeners.delete(type)
    },
  })
  vi.stubGlobal('document', {
    documentElement: { getAttribute: () => null },
    ...(supported
      ? {
          startViewTransition: (cb) => {
            pendingCallback = cb
            return transition
          },
        }
      : {}),
  })
  /** The browser runs the update callback (old state captured), then resolves updateCallbackDone. */
  const runCallback = async () => {
    pendingCallback?.()
    resolveDone()
    await transition.updateCallbackDone
    await Promise.resolve()
  }
  const key = (k) => listeners.get('keydown')?.({ type: 'keydown', key: k })
  return { transition, runCallback, key, listeners }
}

describe('withTransition — update, then the follow-up', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('without View Transitions: update and follow-up run synchronously, in order', () => {
    fakeEnv({ supported: false })
    const order = []
    withTransition(() => order.push('update'), () => order.push('after'))
    expect(order).toEqual(['update', 'after'])
  })

  it('with View Transitions: the follow-up waits for the update callback', async () => {
    const env = fakeEnv()
    const order = []
    withTransition(() => order.push('update'), () => order.push('after'))
    expect(order).toEqual([])
    await env.runCallback()
    expect(order).toEqual(['update', 'after'])
    expect(env.listeners.has('keydown')).toBe(false) // gap listener removed with the update
  })

  it('Tab while the update callback is pending: skip, update + follow-up NOW, pending focus finished — once', async () => {
    const env = fakeEnv()
    const order = []
    const finish = vi.fn(() => order.push('finish'))
    withTransition(
      () => order.push('update'),
      () => {
        order.push('after')
        return { finish }
      },
    )
    env.key('Tab')
    expect(env.transition.skipTransition).toHaveBeenCalledTimes(1)
    expect(order).toEqual(['update', 'after', 'finish'])
    // The browser still invokes the (skipped) callback later: nothing runs twice.
    await env.runCallback()
    expect(order).toEqual(['update', 'after', 'finish'])
  })

  it('a follow-up without a pending handle is fine (chips: scroll only)', () => {
    const env = fakeEnv()
    const after = vi.fn()
    withTransition(() => {}, after)
    expect(() => env.key('Tab')).not.toThrow()
    expect(after).toHaveBeenCalledTimes(1)
  })

  it('other keys in the gap leave the transition alone', async () => {
    const env = fakeEnv()
    const order = []
    withTransition(() => order.push('update'), () => order.push('after'))
    env.key('Shift')
    env.key('ArrowDown')
    expect(order).toEqual([])
    expect(env.transition.skipTransition).not.toHaveBeenCalled()
    await env.runCallback()
    expect(order).toEqual(['update', 'after'])
  })
})
