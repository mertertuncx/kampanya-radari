import { describe, it, expect } from 'vitest'
import { frameMode, FRAME_MAX_DT, SETTLE_MAX_DT } from '../src/components/cosmos/cosmos-motion.js'

describe('frameMode — animated path (hardware GPU, motion allowed)', () => {
  it('every frame is live, eased and capped like before; never asks for extra frames', () => {
    for (const intro of [0, 0.5, 1]) {
      for (const drawn of [false, true]) {
        expect(frameMode({ reduced: false, still: false, intro, drawn })).toEqual({
          live: true,
          snap: false,
          again: false,
          maxDt: FRAME_MAX_DT,
        })
      }
    }
  })
})

describe('frameMode — reduced motion', () => {
  it('time is frozen and transitions snap (one frame per request)', () => {
    expect(frameMode({ reduced: true, still: true, intro: 1, drawn: true })).toMatchObject({
      live: false,
      snap: true,
      again: false,
    })
  })
})

describe('frameMode — static path (software rasteriser, motion allowed)', () => {
  it('the first frame matches the animated first frame (same dt cap, same easing)', () => {
    const first = frameMode({ reduced: false, still: true, intro: 0, drawn: false })
    const animatedFirst = frameMode({ reduced: false, still: false, intro: 0, drawn: false })
    expect(first.live).toBe(animatedFirst.live)
    expect(first.snap).toBe(animatedFirst.snap)
    expect(first.maxDt).toBe(animatedFirst.maxDt)
  })

  it('plays the intro on wall-clock time, then settles in one snapped frame and parks', () => {
    expect(frameMode({ reduced: false, still: true, intro: 0.4, drawn: true })).toEqual({
      live: true,
      snap: false,
      again: true,
      maxDt: SETTLE_MAX_DT,
    })
    expect(frameMode({ reduced: false, still: true, intro: 1, drawn: true })).toMatchObject({
      live: false,
      snap: true,
      again: false,
    })
  })

  it('a simulated intro at 2 fps finishes within a bounded number of frames', () => {
    const INTRO_S = 2.2
    let intro = 0
    let drawn = false
    let frames = 0
    for (;;) {
      const m = frameMode({ reduced: false, still: true, intro, drawn })
      frames += 1
      drawn = true
      if (!m.again) break
      intro = Math.min(1, intro + Math.min(0.5, m.maxDt) / INTRO_S)
      expect(frames).toBeLessThan(20)
    }
    expect(frames).toBeLessThanOrEqual(Math.ceil(INTRO_S / SETTLE_MAX_DT) + 2)
  })
})
