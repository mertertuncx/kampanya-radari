import { describe, it, expect } from 'vitest'
import { placeBeside, placeDocked, discOverlap } from '../src/components/cosmos/cosmos-overlay.js'

/** Card rectangle from its centre. */
const rectOf = ({ tx, ty }, tipW, tipH) => ({
  left: tx - tipW / 2,
  right: tx + tipW / 2,
  top: ty - tipH / 2,
  bottom: ty + tipH / 2,
})
/** Does the card overlap the node disc (centre sx,sy radius r)? */
function overlapsDisc(rect, sx, sy, r) {
  const nx = Math.max(rect.left, Math.min(sx, rect.right))
  const ny = Math.max(rect.top, Math.min(sy, rect.bottom))
  return Math.hypot(nx - sx, ny - sy) < r
}

describe('placeBeside — desktop tooltip sits next to the node, never on it', () => {
  const box = { w: 1440, h: 540 }
  const card = { tipW: 320, tipH: 260 }

  it('places a full-width (320px) card to the right without covering the planet', () => {
    const g = { sx: 600, sy: 270, r: 40, ...card, ...box }
    const rect = rectOf(placeBeside(g), card.tipW, card.tipH)
    expect(rect.left).toBeGreaterThanOrEqual(600 + 40)
    expect(overlapsDisc(rect, 600, 270, 40)).toBe(false)
  })

  it('flips to the left near the right edge and stays inside the canvas', () => {
    const g = { sx: 1300, sy: 270, r: 30, ...card, ...box }
    const rect = rectOf(placeBeside(g), card.tipW, card.tipH)
    expect(rect.right).toBeLessThanOrEqual(1300 - 30)
    expect(rect.left).toBeGreaterThanOrEqual(0)
  })

  it('goes above/below when neither side has room (narrow canvas) and still avoids the node', () => {
    const g = { sx: 410, sy: 400, r: 30, tipW: 320, tipH: 200, w: 820, h: 680 }
    const rect = rectOf(placeBeside(g), 320, 200)
    expect(overlapsDisc(rect, 410, 400, 30)).toBe(false)
    expect(rect.top).toBeGreaterThanOrEqual(0)
    expect(rect.bottom).toBeLessThanOrEqual(680)
  })
})

describe('placeDocked — touch card docks to the edge that leaves the tapped planet visible', () => {
  const box = { w: 412, h: 460 }
  const card = { tipW: 320, tipH: 180 }

  it('docks at the bottom when the planet is near the top', () => {
    const rect = rectOf(placeDocked({ sx: 200, sy: 120, r: 30, ...card, ...box }), 320, 180)
    expect(rect.bottom).toBeCloseTo(460 - 8)
    expect(overlapsDisc(rect, 200, 120, 30)).toBe(false)
  })

  it('docks at the top when the planet is near the bottom', () => {
    const rect = rectOf(placeDocked({ sx: 200, sy: 380, r: 30, ...card, ...box }), 320, 180)
    expect(rect.top).toBeCloseTo(8)
    expect(overlapsDisc(rect, 200, 380, 30)).toBe(false)
  })

  it('avoids the planet even just below the middle (the old sy > h/2 rule covered it)', () => {
    // Reproduction: HDI centre 242px in a 460px canvas, card 241px tall.
    const tall = { tipW: 320, tipH: 200 }
    const rect = rectOf(placeDocked({ sx: 220, sy: 242, r: 20, ...tall, ...box }), 320, 200)
    expect(overlapsDisc(rect, 220, 242, 20)).toBe(false)
  })
})

describe('placeDocked — the CTA band never lands on another visible planet when a free placement exists', () => {
  const box = { w: 412, h: 460 }
  const card = { tipW: 318, tipH: 186 }
  // CTA band = bottom 44px of the card (offset from the card top)
  const band = { top: 142, height: 44 }
  const bandRect = (p) => {
    const top = p.ty - card.tipH / 2 + band.top
    return { left: p.tx - card.tipW / 2, right: p.tx + card.tipW / 2, top, bottom: top + band.height }
  }

  it('switches to the bottom dock when the top band would cover another hub (HDI repro)', () => {
    // HDI tapped mid-canvas, Garanti sits right where a top-docked band would be.
    const garanti = { x: 127, y: 150, r: 44 }
    const p = placeDocked({ sx: 200, sy: 242, r: 20, ...card, ...box, band, obstacles: [garanti] })
    expect(p.side).toBe('bottom')
    expect(overlapsDisc(bandRect(p), garanti.x, garanti.y, garanti.r)).toBe(false)
    expect(overlapsDisc(rectOf(p, card.tipW, card.tipH), 200, 242, 20)).toBe(false)
  })

  it('shifts the card sideways when the dock side is forced and a narrower card can clear the hub', () => {
    const narrow = { tipW: 200, tipH: 120 }
    const nb = { top: 76, height: 44 }
    const other = { x: 330, y: 100, r: 24 } // under a right-aligned band
    const p = placeDocked({ sx: 300, sy: 360, r: 30, ...narrow, ...box, band: nb, obstacles: [other] })
    expect(p.side).toBe('top')
    const top = p.ty - narrow.tipH / 2 + nb.top
    const br = { left: p.tx - 100, right: p.tx + 100, top, bottom: top + nb.height }
    expect(overlapsDisc(br, other.x, other.y, other.r)).toBe(false)
    expect(p.tx - 100).toBeGreaterThanOrEqual(8)
  })

  it('still never covers the tapped planet to free the band (node first)', () => {
    // Planet low in the canvas: bottom dock would cover it → top, even though the top band hits a hub.
    const blocker = { x: 200, y: 160, r: 40 }
    const p = placeDocked({ sx: 206, sy: 380, r: 40, ...card, ...box, band, obstacles: [blocker] })
    expect(p.side).toBe('top')
    expect(overlapsDisc(rectOf(p, card.tipW, card.tipH), 206, 380, 40)).toBe(false)
  })

  it('ignores a 1px graze of an atmosphere halo', () => {
    const grazing = { x: 200, y: 452 - 44 - 30 + 1, r: 30 } // touches the bottom band by 1px
    const p = placeDocked({ sx: 200, sy: 120, r: 30, ...card, ...box, band, obstacles: [grazing] })
    expect(p.side).toBe('bottom')
  })

  it('keeps the previous choice while it stays clean (no flip-flop as the scene drifts)', () => {
    const g = { sx: 200, sy: 230, r: 10, ...card, ...box, band, obstacles: [] }
    const first = placeDocked(g)
    // Node drifts across the middle: the "farther edge" preference alone flips sides…
    const moved = { ...g, sy: first.side === 'top' ? 210 : 250 }
    expect(placeDocked(moved).side).not.toBe(first.side)
    // …but with the previous (still clean) choice the card stays put.
    expect(placeDocked(moved, first).side).toBe(first.side)
  })

  it('drops a stale previous choice once its band starts covering a hub', () => {
    const g = { sx: 200, sy: 242, r: 20, ...card, ...box, band }
    const prev = { side: 'top', tx: 206 }
    const p = placeDocked({ ...g, obstacles: [{ x: 150, y: 160, r: 40 }] }, prev)
    expect(p.side).toBe('bottom')
  })

  it('without band info behaves like before (legacy callers)', () => {
    const p = placeDocked({ sx: 200, sy: 120, r: 30, tipW: 320, tipH: 180, w: 412, h: 460 })
    expect(p.side).toBe('bottom')
  })
})

describe('discOverlap — disc vs rectangle penetration', () => {
  const rect = { left: 0, right: 100, top: 0, bottom: 50 }
  it('is 0 when the disc is clear of the rectangle', () => {
    expect(discOverlap(rect, 150, 25, 40)).toBe(0)
  })
  it('measures how far an outside disc reaches in', () => {
    expect(discOverlap(rect, 120, 25, 30)).toBeCloseTo(10)
  })
  it('grows with depth when the centre is inside', () => {
    expect(discOverlap(rect, 50, 25, 10)).toBeCloseTo(35)
  })
})
