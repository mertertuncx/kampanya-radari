import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = new URL('../', import.meta.url)
const read = (rel) => readFileSync(new URL(rel, ROOT), 'utf8')

/** All .js/.jsx files under src/ (recursive). */
function sourceFiles(dir = fileURLToPath(new URL('src/', ROOT))) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(jsx?|mjs)$/.test(name) ? [full] : []
  })
}

/** Body of the first block that starts with `head` (balanced braces). */
function blockAfter(css, head) {
  const start = css.indexOf(head)
  if (start < 0) return null
  let depth = 0
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++
    if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1)
  }
  return null
}

describe('hero motion is library-free (no gsap in the eager graph)', () => {
  it('no source file imports gsap or @gsap/react', () => {
    const offenders = sourceFiles().filter((file) =>
      /from\s+['"](gsap|@gsap\/react)(\/[^'"]*)?['"]|import\(\s*['"]gsap/.test(
        readFileSync(file, 'utf8'),
      ),
    )
    expect(offenders).toEqual([])
  })
})

describe('Masthead.css scroll-out contract', () => {
  const css = read('src/components/Masthead.css')
  const motionBlock = blockAfter(css, '@media (prefers-reduced-motion: no-preference)')

  it('all hero intro/exit motion lives behind prefers-reduced-motion: no-preference', () => {
    expect(motionBlock).toBeTruthy()
    for (const name of ['mh-intro', 'mh-exit-inner', 'mh-exit-aurora']) {
      const uses = [...css.matchAll(new RegExp(`(animation(-name)?:\\s*)${name}\\b`, 'g'))]
      expect(uses.length).toBeGreaterThan(0)
      uses.forEach((m) => expect(motionBlock).toContain(m[0]))
    }
  })

  it('the scroll timeline path is guarded by @supports and maps the old range', () => {
    const supports = blockAfter(motionBlock, '@supports (animation-timeline: view())')
    expect(supports).toContain("[data-exit='timeline']")
    expect(supports).toMatch(/animation-name:\s*mh-exit-inner/)
    expect(supports).toMatch(/animation-range:\s*exit-crossing 0% exit-crossing 100%/)
    expect(supports).toMatch(/view-timeline-inset:\s*0(px)?/)
  })

  it('keeps the old gsap end states (inner -16% / 0.12, aurora +18% / 1.08)', () => {
    expect(blockAfter(css, '@keyframes mh-exit-inner')).toMatch(
      /opacity:\s*0\.12;[\s\S]*translateY\(-16%\)/,
    )
    expect(blockAfter(css, '@keyframes mh-exit-aurora')).toMatch(
      /translateY\(18%\)\s*scale\(1\.08\)/,
    )
  })

  it('the JS fallback scrubs the same keyframes via --mh-exit (paused + negative delay)', () => {
    const js = motionBlock.slice(motionBlock.indexOf("[data-exit='js']"))
    expect(js).toMatch(/animation-play-state:\s*paused/)
    expect(js).toMatch(/animation-delay:\s*calc\(var\(--mh-exit, 0\) \* -1s\)/)
  })
})
