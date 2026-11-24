import { describe, it, expect, vi } from 'vitest'
import {
  createWebGLProbe,
  rendererName,
  animates3D,
  webglSupported,
  SOFTWARE_RENDERER_RE,
} from '../src/components/cosmos/webgl-support.js'

const GL_RENDERER = 0x1f01
const UNMASKED_RENDERER_WEBGL = 0x9246

/**
 * Sahte tuval fabrikası. `renderer` = RENDERER metni (Chrome/Safari'de genel
 * "WebKit WebGL"), `unmasked` = WEBGL_debug_renderer_info adı (null → eklenti yok),
 * `caveat` = failIfMajorPerformanceCaveat:true bağlamı verilir mi.
 */
function fakeCanvasFactory({
  webgl2 = true,
  webgl = true,
  renderer = 'WebKit WebGL',
  unmasked = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)',
  caveat = true,
} = {}) {
  const loseContext = vi.fn()
  const getExtension = vi.fn((name) => {
    if (name === 'WEBGL_lose_context') return { loseContext }
    if (name === 'WEBGL_debug_renderer_info' && unmasked !== null) {
      return { UNMASKED_RENDERER_WEBGL }
    }
    return null
  })
  const ctx = {
    getExtension,
    getParameter: (p) => (p === GL_RENDERER ? renderer : p === UNMASKED_RENDERER_WEBGL ? unmasked : null),
  }
  const getContext = vi.fn((kind, attrs) => {
    if (attrs?.failIfMajorPerformanceCaveat && !caveat) return null
    if (kind === 'webgl2') return webgl2 ? ctx : null
    if (kind === 'webgl') return webgl ? ctx : null
    return null
  })
  const createCanvas = vi.fn(() => ({ getContext }))
  return { createCanvas, getContext, getExtension, loseContext }
}

describe('createWebGLProbe — tier', () => {
  it('reports a hardware GPU as "hardware" and releases every probe context', () => {
    const f = fakeCanvasFactory()
    const probe = createWebGLProbe(f.createCanvas)
    expect(probe()).toBe('hardware')
    // ad yoklaması + performans-uyarısı yoklaması: ikisi de anında bırakılır
    expect(f.loseContext).toHaveBeenCalledTimes(2)
    expect(f.getContext).toHaveBeenCalledWith('webgl2', { failIfMajorPerformanceCaveat: true })
  })

  it.each([
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'llvmpipe (LLVM 15.0.7, 256 bits)',
    'softpipe',
    'Mesa OffScreen / swrast',
  ])('reports a CPU rasteriser as "software": %s', (unmasked) => {
    const f = fakeCanvasFactory({ unmasked })
    const probe = createWebGLProbe(f.createCanvas)
    expect(probe()).toBe('software')
    expect(f.loseContext).toHaveBeenCalledTimes(1)
  })

  it('asks the browser (failIfMajorPerformanceCaveat) when the renderer name is masked', () => {
    const f = fakeCanvasFactory({ unmasked: null, caveat: false })
    const probe = createWebGLProbe(f.createCanvas)
    expect(probe()).toBe('software')
  })

  it('a masked name with no performance caveat stays "hardware" (Safari "Apple GPU")', () => {
    const f = fakeCanvasFactory({ unmasked: 'Apple GPU' })
    expect(createWebGLProbe(f.createCanvas)()).toBe('hardware')
  })

  it('falls back to webgl1 when webgl2 is unavailable', () => {
    const f = fakeCanvasFactory({ webgl2: false })
    const probe = createWebGLProbe(f.createCanvas)
    expect(probe()).toBe('hardware')
    expect(f.getContext).toHaveBeenCalledWith('webgl')
  })

  it('reports "none" when no context can be created', () => {
    const f = fakeCanvasFactory({ webgl2: false, webgl: false })
    const probe = createWebGLProbe(f.createCanvas)
    expect(probe()).toBe('none')
    expect(f.loseContext).not.toHaveBeenCalled()
  })

  it('memoises: probes the GPU only once however often it is asked', () => {
    const f = fakeCanvasFactory()
    const probe = createWebGLProbe(f.createCanvas)
    probe()
    probe()
    probe()
    expect(f.createCanvas).toHaveBeenCalledTimes(2) // ad + uyarı yoklaması, bir kez
  })

  it('treats a throwing canvas factory as "none"', () => {
    const probe = createWebGLProbe(() => {
      throw new Error('no DOM')
    })
    expect(probe()).toBe('none')
  })
})

describe('rendererName', () => {
  it('trusts an informative RENDERER (Firefox) without touching the deprecated extension', () => {
    const f = fakeCanvasFactory({ renderer: 'llvmpipe, or similar' })
    const gl = f.createCanvas().getContext('webgl2')
    expect(rendererName(gl)).toBe('llvmpipe, or similar')
    expect(f.getExtension).not.toHaveBeenCalledWith('WEBGL_debug_renderer_info')
  })

  it('unmasks the generic Chrome/Safari name through WEBGL_debug_renderer_info', () => {
    const f = fakeCanvasFactory({ unmasked: 'ANGLE (Intel, Intel(R) UHD Graphics 630)' })
    expect(rendererName(f.createCanvas().getContext('webgl2'))).toBe('ANGLE (Intel, Intel(R) UHD Graphics 630)')
  })

  it('does not mistake real GPUs for software rasterisers', () => {
    for (const gpu of [
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'Apple M2',
      'Mali-G710',
      'Adreno (TM) 740',
    ]) {
      expect(SOFTWARE_RENDERER_RE.test(gpu), gpu).toBe(false)
    }
  })
})

describe('animates3D — continuous 3D loop decision', () => {
  it('hardware GPU with motion allowed keeps the continuous loop (behaviour unchanged)', () => {
    expect(animates3D({ reduced: false, tier: 'hardware' })).toBe(true)
  })

  it('reduced motion always takes the cheap static path', () => {
    expect(animates3D({ reduced: true, tier: 'hardware' })).toBe(false)
    expect(animates3D({ reduced: true, tier: 'software' })).toBe(false)
  })

  it('a software rasteriser takes the same static path as reduced motion', () => {
    expect(animates3D({ reduced: false, tier: 'software' })).toBe(false)
  })

  it('end to end: a probed GPU renderer yields the animated loop', () => {
    const tier = createWebGLProbe(fakeCanvasFactory().createCanvas)()
    expect(animates3D({ reduced: false, tier })).toBe(true)
  })
})

describe('webglSupported (module-level probe)', () => {
  it('is false without a DOM (SSR / node) instead of throwing', () => {
    expect(webglSupported()).toBe(false)
  })
})
