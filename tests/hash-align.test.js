import { describe, it, expect } from 'vitest'
import { hashAlignPhase } from '../src/components/app/page-scroll.js'

// Cold deep link /#resmi on Pixel 7 with the Google Fonts CSS answered after 600 ms:
// document.fonts.ready resolved at 174 ms (the script-inserted stylesheet was not there
// yet), the CSS landed at 636 ms, the faces at 732 ms — after the old 10-still-frame loop
// had stopped. The swap reflowed the page and #resmi ended at 233 instead of 183 (band 167
// + 16 gap). The alignment window now stays open until load + fonts + a quiet layout.

const QUIET = { quietFrames: 10, quietMs: 400 } // HASH_QUIET_FRAMES / HASH_QUIET_MS
const base = { loaded: true, fontsSettled: true, ...QUIET, frames: 20, elapsedMs: 600 }

describe('hashAlignPhase — when the deep-link alignment window may close', () => {
  it('closes once load, web fonts and a quiet layout are all in', () => {
    expect(hashAlignPhase(base)).toBe('close')
  })

  it('stays open (sleeping) while the font stylesheet / faces are still pending, however quiet', () => {
    expect(hashAlignPhase({ ...base, fontsSettled: false })).toBe('sleep')
    expect(hashAlignPhase({ ...base, fontsSettled: false, frames: 600, elapsedMs: 9000 })).toBe('sleep')
  })

  it('stays open (sleeping) until the load event', () => {
    expect(hashAlignPhase({ ...base, loaded: false })).toBe('sleep')
  })

  it('needs BOTH enough quiet frames and enough quiet time (starved rAF / fast frames)', () => {
    expect(hashAlignPhase({ ...base, quietFrames: 3, quietMs: 3000 })).toBe('align')
    expect(hashAlignPhase({ ...base, quietFrames: 50, quietMs: 200 })).toBe('align')
  })

  it('a layout that never goes quiet is capped by frames AND time (~1 fps: 2.5 s was 2–3 frames)', () => {
    const churning = { ...base, quietFrames: 0, quietMs: 0 }
    expect(hashAlignPhase({ ...churning, frames: 3, elapsedMs: 9000 })).toBe('align')
    expect(hashAlignPhase({ ...churning, frames: 500, elapsedMs: 4000 })).toBe('align')
    expect(hashAlignPhase({ ...churning, frames: 120, elapsedMs: 8000 })).toBe('close')
  })

  it('the frame/time cap does not apply while fonts are pending — only the hard cap does', () => {
    const pending = { ...base, fontsSettled: false, quietFrames: 0, quietMs: 0, frames: 900 }
    expect(hashAlignPhase({ ...pending, elapsedMs: 29_999 })).toBe('align')
    expect(hashAlignPhase({ ...pending, elapsedMs: 30_000 })).toBe('close')
  })

  it('is pure: does not mutate its input', () => {
    const input = Object.freeze({ ...base })
    expect(() => hashAlignPhase(input)).not.toThrow()
  })
})
