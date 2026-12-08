import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Motion contract (Terminal world, 2026-12-09): no animation libraries, no
// smooth-scroll hijacking, no view transitions. Exactly ONE authored motion —
// the split-flap board — lives in styles/motion.css, and only behind
// prefers-reduced-motion: no-preference. Everything else: short CSS transitions.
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

  it('keyframe animations live only in styles/motion.css; no view transitions anywhere', () => {
    const offenders = filesUnder(SRC, /\.css$/)
      .filter((file) => !file.endsWith(join('styles', 'motion.css')))
      .filter((file) =>
        /@keyframes|view-transition-name|animation(-name)?\s*:/.test(stripComments(readFileSync(file, 'utf8'))),
      )
    expect(offenders).toEqual([])
    expect(stripComments(readFileSync(join(SRC, 'styles/motion.css'), 'utf8'))).not.toMatch(/view-transition/)
  })

  it('the split-flap motion only runs when the visitor has not asked for reduced motion', () => {
    const css = stripComments(readFileSync(join(SRC, 'styles/motion.css'), 'utf8'))
    const guarded = css.match(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*\}\s*$/)
    expect(guarded, 'all motion rules sit in one no-preference block at the end').not.toBeNull()
    expect(css.slice(0, guarded.index)).not.toMatch(/@keyframes|animation(-name)?\s*:/)
  })

  it('frequent motion stays under 300 ms: the filter result count and UI durations', () => {
    const css = stripComments(readFileSync(join(SRC, 'styles/motion.css'), 'utf8'))
    const quick = css.match(/\.flap--quick \.flap__cell \{\s*animation-duration: (\d+)ms/)
    expect(quick, 'result-count flap has a quick variant').not.toBeNull()
    expect(Number(quick[1])).toBeLessThan(300)
    const tokens = readFileSync(join(SRC, 'styles/tokens.css'), 'utf8')
    for (const name of ['--dur-micro', '--dur-fast', '--dur']) {
      const ms = Number(tokens.match(new RegExp(`${name}: (\\d+)ms`))?.[1])
      expect(ms, name).toBeLessThan(300)
    }
    const toolbar = readFileSync(join(SRC, 'components/Toolbar.jsx'), 'utf8')
    expect(toolbar).toMatch(/<SplitFlap[^>]*className="flap--quick"/)
  })

  it('reduced motion turns off the remaining CSS transitions', () => {
    const base = stripComments(readFileSync(join(SRC, 'styles/base.css'), 'utf8'))
    expect(base).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*transition-duration: 0\.001ms !important/)
  })
})
