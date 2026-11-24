import { describe, it, expect, vi } from 'vitest'
import {
  IDLE_FALLBACK_MS,
  IDLE_TIMEOUT_MS,
  scheduleWhenIdle,
} from '../src/hooks/useIdleFlag.js'

// Izgaranın boşta önceden çizimi (CampaignGrid → useIdleFlag) bu zamanlayıcıya dayanır:
// boşta-kalma API'si varsa onu (üst sınırla), yoksa (Safari) sabit bir gecikmeyi kullanır.
function fakeWin({ idle = true } = {}) {
  const idleCbs = new Map()
  const timers = new Map()
  let next = 1
  return {
    ...(idle && {
      requestIdleCallback: vi.fn((cb, opts) => {
        idleCbs.set(next, { cb, opts })
        return next++
      }),
      cancelIdleCallback: vi.fn((id) => idleCbs.delete(id)),
    }),
    setTimeout: vi.fn((cb, ms) => {
      timers.set(next, { cb, ms })
      return next++
    }),
    clearTimeout: vi.fn((id) => timers.delete(id)),
    idleCbs,
    timers,
  }
}

describe('scheduleWhenIdle — deferred work runs once the browser is idle', () => {
  it('uses requestIdleCallback with an upper bound when available', () => {
    const win = fakeWin()
    const cb = vi.fn()
    scheduleWhenIdle(cb, win)
    expect(win.timers.size).toBe(0)
    const [{ cb: idleCb, opts }] = [...win.idleCbs.values()]
    expect(opts).toEqual({ timeout: IDLE_TIMEOUT_MS })
    idleCb({ didTimeout: false, timeRemaining: () => 10 })
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it('falls back to a fixed delay where requestIdleCallback is missing (Safari)', () => {
    const win = fakeWin({ idle: false })
    const cb = vi.fn()
    scheduleWhenIdle(cb, win)
    const [{ cb: timerCb, ms }] = [...win.timers.values()]
    expect(ms).toBe(IDLE_FALLBACK_MS)
    timerCb()
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it('cancel() withdraws the pending work on both paths (unmount before idle)', () => {
    for (const idle of [true, false]) {
      const win = fakeWin({ idle })
      scheduleWhenIdle(vi.fn(), win)()
      expect(win.idleCbs.size + win.timers.size).toBe(0)
    }
  })
})
