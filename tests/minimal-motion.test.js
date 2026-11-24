import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Minimal, information-first UI: no animation libraries, no keyframe animations,
// no smooth-scroll hijacking. Only short CSS transitions on hover/focus remain.
const SRC = fileURLToPath(new URL('../src/', import.meta.url))

function filesUnder(dir, pattern) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return filesUnder(full, pattern)
    return pattern.test(name) ? [full] : []
  })
}

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '')

describe('minimal motion contract', () => {
  it('no source file imports three, lenis or gsap', () => {
    const offenders = filesUnder(SRC, /\.(jsx?|mjs)$/).filter((file) =>
      /from\s+['"](three|lenis|gsap|@gsap\/react)['"]|import\(\s*['"](three|lenis|gsap)['"]/.test(
        readFileSync(file, 'utf8'),
      ),
    )
    expect(offenders).toEqual([])
  })

  it('no stylesheet defines keyframe animations or view transitions', () => {
    const offenders = filesUnder(SRC, /\.css$/).filter((file) =>
      /@keyframes|view-transition-name|animation(-name)?\s*:/.test(stripComments(readFileSync(file, 'utf8'))),
    )
    expect(offenders).toEqual([])
  })

  it('reduced motion turns off the remaining CSS transitions', () => {
    const base = stripComments(readFileSync(join(SRC, 'styles/base.css'), 'utf8'))
    expect(base).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*transition-duration: 0\.001ms !important/)
  })
})
