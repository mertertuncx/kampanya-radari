import { describe, it, expect } from 'vitest'
import {
  bottomIntentHolds,
  putRecord,
  restoreSettled,
  restoreStep,
  targetFor,
} from '../src/components/app/page-scroll.js'

// F5 at the very bottom (1280×800). The page restores the position itself
// (history.scrollRestoration = 'manual'): Chrome re-applied its OWN pixel offset at
// the load event, and when the pre-reload page was shorter (grid not yet idle-
// pre-rendered: 7843) that offset was no longer the bottom of the reloaded page
// (10292) → the view jumped back up 1.0–2.4k px after showing the bottom.
const step = (m) => restoreStep({ lastY: 0, prevMaxY: 0, ...m })

describe('restoreStep — bottom save (savedY = Infinity) follows the bottom', () => {
  it('lands on the bottom of the reloaded page, not the shorter pre-reload pixel', () => {
    expect(step({ savedY: Infinity, y: 0, maxY: 10292 })).toEqual({ to: 10292, done: false, landed: true })
  })

  it('keeps following the bottom as the page grows (window stays open)', () => {
    expect(step({ savedY: Infinity, y: 10292, lastY: 10292, prevMaxY: 10292, maxY: 10334 })).toEqual({
      to: 10334,
      done: false,
      landed: true,
    })
  })

  it('does nothing while already at the bottom', () => {
    expect(step({ savedY: Infinity, y: 10292, lastY: 10292, prevMaxY: 10292, maxY: 10292 }).to).toBeNull()
  })

  it('still counts as pinned after scroll anchoring moved the bottom (content above shrank)', () => {
    // anchoring: y 10292 → 10100 with the page 192px shorter — still the bottom
    expect(step({ savedY: Infinity, y: 10100, lastY: 10292, prevMaxY: 10292, maxY: 10100 })).toEqual({
      to: null,
      done: false,
      landed: true,
    })
  })

  it('keeps following when the page shrank (browser clamped y) and then grew between two callbacks', () => {
    // measured (Pixel 7, under load): landed 12372 → page −24 px (y clamped to 12348) → .resmi__body +1299
    expect(step({ savedY: Infinity, y: 12348, lastY: 12372, prevMaxY: 12372, maxY: 13647 })).toEqual({
      to: 13647,
      done: false,
      landed: true,
    })
  })

  it('also lands the bottom on the very first step from the top of the page', () => {
    expect(step({ savedY: Infinity, y: 0, lastY: 0, prevMaxY: 9254, maxY: 10292 }).to).toBe(10292)
  })
})

describe('restoreStep — mid-page save restores the pixel offset', () => {
  it('jumps straight to the saved offset when the page is tall enough, then closes', () => {
    expect(step({ savedY: 5090, y: 0, prevMaxY: 9254, maxY: 9254 })).toEqual({ to: 5090, done: true, landed: true })
  })

  it('lands CLAMPED at the bottom right away while the target is out of reach (like the browser)', () => {
    // measured (desktop): saved 9750/10250; reloaded page 9212 until .resmi__body (1000 px estimate)
    // renders. Waiting at y=0 kept that body off-screen → it never rendered → landed 538 px short.
    expect(step({ savedY: 9750, y: 0, prevMaxY: 9212, maxY: 9212 })).toEqual({ to: 9212, done: false, landed: false })
  })

  it('makes ONE final correction to the target once the grown page can reach it', () => {
    expect(step({ savedY: 9750, y: 9212, lastY: 9212, prevMaxY: 9212, maxY: 10250 })).toEqual({
      to: 9750,
      done: true,
      landed: true,
    })
  })

  it('keeps following the clamped bottom while the page grows in steps below the target', () => {
    expect(step({ savedY: 13171, y: 12372, lastY: 12372, prevMaxY: 12372, maxY: 12900 })).toEqual({
      to: 12900,
      done: false,
      landed: false,
    })
  })

  it('stays pinned when the browser clamped the clamped position (page shrank first)', () => {
    expect(step({ savedY: 13171, y: 12348, lastY: 12372, prevMaxY: 12372, maxY: 13671 })).toEqual({
      to: 13171,
      done: true,
      landed: true,
    })
  })

  it('is already there → no scroll, done', () => {
    expect(step({ savedY: 5090, y: 5090, lastY: 5090, prevMaxY: 9254, maxY: 9254 })).toEqual({
      to: null,
      done: true,
      landed: true,
    })
  })

  it('never fights a position the user (or anything else) moved while not pinned', () => {
    expect(step({ savedY: 5090, y: 1200, lastY: 0, prevMaxY: 9254, maxY: 9254 })).toEqual({
      to: null,
      done: true,
      landed: false,
    })
  })

  it('tolerates sub-pixel rounding (±1px)', () => {
    expect(step({ savedY: 5090, y: 5089, lastY: 5089, prevMaxY: 9254, maxY: 9254 }).to).toBeNull()
    expect(step({ savedY: 5090, y: 0, prevMaxY: 9254, maxY: 5089 }).landed).toBe(true)
  })
})

describe('restoreSettled — the window closes after load + a quiet, settled layout', () => {
  it('stays open before the load event, however quiet', () => {
    expect(restoreSettled({ loaded: false, stillFrames: 100, quietMs: 5000 })).toBe(false)
  })

  it('needs BOTH enough still frames and enough quiet time (starved rAF / fast frames)', () => {
    expect(restoreSettled({ loaded: true, stillFrames: 3, quietMs: 2000 })).toBe(false)
    expect(restoreSettled({ loaded: true, stillFrames: 60, quietMs: 100 })).toBe(false)
    expect(restoreSettled({ loaded: true, stillFrames: 10, quietMs: 400 })).toBe(true)
  })
})

describe('bottomIntentHolds — "at bottom" survives only growth right before unload', () => {
  const base = { bottomY: 9212, y: 9212, grewAt: 10_000 }

  it('holds when the page grew below the user just before F5 (measured race: growth at unload)', () => {
    expect(bottomIntentHolds({ ...base, now: 10_300 })).toBe(true)
  })

  it('expires after the grace window: the user has been viewing the grown page for seconds', () => {
    // measured: End → .resmi__body renders below (+1038/+1299 px) → 3 s / 10 s later F5 jumped past it
    expect(bottomIntentHolds({ ...base, now: 13_000 })).toBe(false)
    expect(bottomIntentHolds({ ...base, now: 20_000 })).toBe(false)
  })

  it('is void when the position changed since (scroll event not delivered yet on a starved device)', () => {
    expect(bottomIntentHolds({ ...base, y: 8700, now: 10_100 })).toBe(false)
  })

  it('needs both a bottom-ending scroll and a growth after it', () => {
    expect(bottomIntentHolds({ ...base, bottomY: null, now: 10_100 })).toBe(false)
    expect(bottomIntentHolds({ ...base, grewAt: null, now: 10_100 })).toBe(false)
  })
})

describe('per-entry records — two history entries with the same URL keep their own position', () => {
  const a = { id: 'entry-a', key: '/', y: 5000, atBottom: false }
  const c = { id: 'entry-c', key: '/', y: 1000, atBottom: false }

  it('stores one record per entry: writing entry C does not overwrite entry A', () => {
    const entries = putRecord(putRecord([], a), c)
    expect(targetFor(entries, { id: 'entry-a', key: '/' })).toBe(5000)
    expect(targetFor(entries, { id: 'entry-c', key: '/' })).toBe(1000)
  })

  it('replaces the entry’s own older record (newest last) without mutating the input', () => {
    const first = putRecord([], a)
    const next = putRecord(first, { ...a, y: 7000 })
    expect(first).toEqual([a])
    expect(next).toEqual([{ ...a, y: 7000 }])
  })

  it('keeps only the newest records', () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({ id: `e${i}`, key: '/', y: i })).reduce(
      (acc, r) => putRecord(acc, r, 3),
      [],
    )
    expect(entries.map((r) => r.id)).toEqual(['e2', 'e3', 'e4'])
  })

  it('returns null for an unknown entry (the browser restores that entry itself)', () => {
    expect(targetFor([a], { id: 'entry-x', key: '/' })).toBeNull()
  })

  it('ignores a record of the same entry under another URL, and malformed records', () => {
    expect(targetFor([a], { id: 'entry-a', key: '/?kat=bes' })).toBeNull()
    expect(targetFor([null, { id: 'entry-a', key: '/', y: 'x' }], { id: 'entry-a', key: '/' })).toBeNull()
  })

  it('maps a bottom record to Infinity (follow the bottom of the reloaded page)', () => {
    expect(targetFor([{ ...a, atBottom: true }], { id: 'entry-a', key: '/' })).toBe(Infinity)
  })
})
