import { describe, it, expect, vi } from 'vitest'
import { createRenderLoop } from '../src/motion/render-loop.js'

/** Elle ilerletilen sahte RAF: run() kuyruktaki tüm callback'leri bir "kare" olarak çalıştırır. */
function fakeRaf() {
  let next = 1
  const queue = new Map()
  return {
    raf: (cb) => {
      const id = next++
      queue.set(id, cb)
      return id
    },
    caf: (id) => queue.delete(id),
    pending: () => queue.size,
    run(t = 0) {
      const cbs = [...queue.values()]
      queue.clear()
      cbs.forEach((cb) => cb(t))
    },
  }
}

describe('createRenderLoop — continuous (animated) mode', () => {
  it('renders every frame while all gates are open', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: true, raf: f.raf, caf: f.caf })
    loop.requestDraw()
    f.run()
    f.run()
    f.run()
    expect(render).toHaveBeenCalledTimes(3)
  })

  it('stops scheduling frames while the canvas is off-screen and resumes on re-entry', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: true, raf: f.raf, caf: f.caf })
    loop.requestDraw()
    f.run()
    loop.setGate('offscreen', true)
    expect(f.pending()).toBe(0)
    f.run()
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
    loop.setGate('offscreen', false)
    f.run()
    expect(render).toHaveBeenCalledTimes(2)
    expect(f.pending()).toBe(1)
  })

  it('pauses on hidden tab and on lost WebGL context independently', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: true, raf: f.raf, caf: f.caf })
    loop.requestDraw()
    loop.setGate('hidden', true)
    loop.setGate('lost', true)
    f.run()
    expect(render).not.toHaveBeenCalled()
    loop.setGate('hidden', false)
    f.run()
    expect(render).not.toHaveBeenCalled() // context still lost
    loop.setGate('lost', false)
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('never schedules more than one pending frame', () => {
    const f = fakeRaf()
    const loop = createRenderLoop({ render: () => {}, continuous: true, raf: f.raf, caf: f.caf })
    loop.requestDraw()
    loop.requestDraw()
    loop.setGate('offscreen', false)
    expect(f.pending()).toBe(1)
  })
})

describe('createRenderLoop — on-demand (reduced-motion) mode', () => {
  it('draws once per requestDraw and then parks', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: false, raf: f.raf, caf: f.caf })
    loop.requestDraw()
    f.run()
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
    expect(f.pending()).toBe(0)
  })

  it('keeps a draw requested while gated and flushes it on resume', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: false, raf: f.raf, caf: f.caf })
    loop.setGate('offscreen', true)
    loop.requestDraw()
    f.run()
    expect(render).not.toHaveBeenCalled()
    loop.setGate('offscreen', false)
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('does not draw on resume when nothing was requested', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: false, raf: f.raf, caf: f.caf })
    loop.requestDraw()
    f.run()
    loop.setGate('hidden', true)
    loop.setGate('hidden', false)
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
  })
})

describe('createRenderLoop — lifecycle and errors', () => {
  it('stop() cancels the pending frame and ignores later requests', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: true, raf: f.raf, caf: f.caf })
    loop.requestDraw()
    loop.stop()
    expect(f.pending()).toBe(0)
    loop.requestDraw()
    f.run()
    expect(render).not.toHaveBeenCalled()
  })

  it('stops and reports when render throws (no error-per-frame spam)', () => {
    const f = fakeRaf()
    const onError = vi.fn()
    const boom = new Error('gl gone')
    const render = vi.fn(() => {
      throw boom
    })
    const loop = createRenderLoop({ render, continuous: true, raf: f.raf, caf: f.caf, onError })
    loop.requestDraw()
    f.run()
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(boom)
    expect(f.pending()).toBe(0)
  })

  it('passes the RAF timestamp to render', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: false, raf: f.raf, caf: f.caf })
    loop.requestDraw()
    f.run(1234)
    expect(render).toHaveBeenCalledWith(1234)
  })
})

describe('createRenderLoop — prewarm (one frame just before the canvas scrolls in)', () => {
  it('draws exactly one frame while only the offscreen gate is closed (continuous loop stays parked)', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: true, raf: f.raf, caf: f.caf })
    loop.setGate('offscreen', true)
    loop.prewarm()
    f.run()
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
    expect(f.pending()).toBe(0)
  })

  it('never prewarms through a hidden tab, a lost context or an in-flight shader compile', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: true, raf: f.raf, caf: f.caf })
    loop.setGate('offscreen', true)
    for (const gate of ['hidden', 'lost', 'compiling']) {
      loop.setGate(gate, true)
      loop.prewarm()
      f.run()
      loop.cancelPrewarm() // tuval yeniden uzaklaştı → kapı açılınca ısıtılacak bir şey yok
      loop.setGate(gate, false)
      f.run()
    }
    expect(render).not.toHaveBeenCalled()
    expect(f.pending()).toBe(0)
  })

  it('a prewarm held by the shader compile runs once compilation finishes (no blank canvas on scroll-in)', () => {
    for (const continuous of [true, false]) {
      const f = fakeRaf()
      const render = vi.fn()
      const loop = createRenderLoop({ render, continuous, raf: f.raf, caf: f.caf })
      loop.setGate('compiling', true)
      loop.requestDraw() // mount: ilk çizim istenir
      loop.setGate('offscreen', true) // tuval katlamanın hemen altında
      loop.prewarm() // ön-ısıtma payında — derleme sürüyor, çizilemez
      f.run()
      expect(render).not.toHaveBeenCalled()
      loop.setGate('compiling', false)
      f.run()
      f.run()
      expect(render).toHaveBeenCalledTimes(1) // tek ısıtma karesi, döngü ekran dışında park
      expect(f.pending()).toBe(0)
    }
  })

  it('a canvas that left the prewarm margin is not warmed when a gate opens later', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: false, raf: f.raf, caf: f.caf })
    loop.setGate('compiling', true)
    loop.requestDraw()
    loop.setGate('offscreen', true)
    loop.prewarm()
    loop.cancelPrewarm()
    loop.setGate('compiling', false)
    f.run()
    expect(render).not.toHaveBeenCalled()
    loop.setGate('offscreen', false) // gerçekten ekrana girince bekleyen çizim yapılır
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('hands over to the continuous loop when the canvas is already on screen', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: true, raf: f.raf, caf: f.caf })
    loop.prewarm()
    f.run()
    f.run()
    expect(render).toHaveBeenCalledTimes(2)
    expect(f.pending()).toBe(1)
  })
})

describe('createRenderLoop — compiling gate (async shader warm-up)', () => {
  it('holds the first requested frame until compilation finishes, then draws it', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: false, raf: f.raf, caf: f.caf })
    loop.setGate('compiling', true)
    loop.requestDraw()
    f.run()
    expect(render).not.toHaveBeenCalled()
    loop.setGate('compiling', false)
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
  })
})

describe('createRenderLoop — bounded settle in static mode (render returns true)', () => {
  it('keeps drawing while render reports a transition, then parks for good', () => {
    const f = fakeRaf()
    let left = 3 // ör. intro uçuşunun kalan kareleri
    const render = vi.fn(() => left-- > 0)
    const loop = createRenderLoop({ render, continuous: false, raf: f.raf, caf: f.caf })
    loop.requestDraw()
    for (let i = 0; i < 10; i++) f.run()
    expect(render).toHaveBeenCalledTimes(4) // 3 geçiş karesi + son (oturmuş) kare
    expect(f.pending()).toBe(0)
  })

  it('pauses a transition while gated and resumes it when the gate opens', () => {
    const f = fakeRaf()
    let left = 2
    const render = vi.fn(() => left-- > 0)
    const loop = createRenderLoop({ render, continuous: false, raf: f.raf, caf: f.caf })
    loop.requestDraw()
    f.run()
    loop.setGate('offscreen', true)
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
    loop.setGate('offscreen', false)
    for (let i = 0; i < 5; i++) f.run()
    expect(render).toHaveBeenCalledTimes(3)
    expect(f.pending()).toBe(0)
  })

  it('continuous mode ignores the return value (hardware path unchanged)', () => {
    for (const ret of [undefined, false, true]) {
      const f = fakeRaf()
      const render = vi.fn(() => ret)
      const loop = createRenderLoop({ render, continuous: true, raf: f.raf, caf: f.caf })
      loop.requestDraw()
      for (let i = 0; i < 5; i++) f.run()
      expect(render).toHaveBeenCalledTimes(5)
      expect(f.pending()).toBe(1)
    }
  })
})

describe('createRenderLoop — prewarm in static mode', () => {
  it('requests no frame at all when nothing is pending (no idle rAF)', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const raf = vi.fn(f.raf)
    const loop = createRenderLoop({ render, continuous: false, raf, caf: f.caf })
    loop.requestDraw()
    f.run()
    loop.setGate('offscreen', true)
    loop.prewarm()
    expect(raf).toHaveBeenCalledTimes(1)
    expect(f.pending()).toBe(0)
  })

  it('warms a pending draw before the canvas scrolls in, and only once', () => {
    const f = fakeRaf()
    const render = vi.fn()
    const loop = createRenderLoop({ render, continuous: false, raf: f.raf, caf: f.caf })
    loop.setGate('offscreen', true)
    loop.requestDraw()
    loop.prewarm()
    f.run()
    loop.setGate('offscreen', false)
    f.run()
    expect(render).toHaveBeenCalledTimes(1)
    expect(f.pending()).toBe(0)
  })
})
