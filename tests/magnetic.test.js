import { describe, it, expect } from 'vitest'
import { magneticOffset } from '../src/motion/magnetic-math.js'

const STRENGTH = 0.4
// 100×40 button whose untransformed centre is (150, 120).
const BASE = { left: 100, top: 100, width: 100, height: 40 }
const shifted = (t) => ({ ...BASE, left: BASE.left + t.x, top: BASE.top + t.y })

describe('magneticOffset — pull measured from the untransformed centre', () => {
  it('pulls by exactly strength × cursor offset (not k/(1+k))', () => {
    const pull = magneticOffset({ x: 180, y: 120 }, BASE, { x: 0, y: 0 }, STRENGTH)
    expect(pull.x).toBeCloseTo(12)
    expect(pull.y).toBeCloseTo(0)
  })

  it('is a fixed point: re-measuring after applying the pull does not change it (no oscillation)', () => {
    const pointer = { x: 180, y: 130 }
    let t = { x: 0, y: 0 }
    const history = []
    for (let i = 0; i < 6; i++) {
      t = magneticOffset(pointer, shifted(t), t, STRENGTH)
      history.push(t.x)
    }
    expect(new Set(history.map((v) => v.toFixed(6))).size).toBe(1)
    expect(t.x).toBeCloseTo(12)
    expect(t.y).toBeCloseTo(4)
  })

  it('does not depend on the previous position (history-free resting point)', () => {
    const pointer = { x: 180, y: 120 }
    const fromRest = magneticOffset(pointer, BASE, { x: 0, y: 0 }, STRENGTH)
    const fromFar = magneticOffset(pointer, shifted({ x: 30, y: -8 }), { x: 30, y: -8 }, STRENGTH)
    expect(fromFar.x).toBeCloseTo(fromRest.x)
    expect(fromFar.y).toBeCloseTo(fromRest.y)
  })
})
