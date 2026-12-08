import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

// Type-scale contract (Terminal world, 2026-12-09): screen CSS sets font sizes
// only through the --text-* tokens (13 · 15 · 17 · 20–24 · 28–40 + gate). A raw
// rem/px/clamp size is how a page drifts back to sixteen near-identical sizes.
// The print report is a separate document in pt and is exempt.
const SRC = fileURLToPath(new URL('../src/', import.meta.url))
const EXEMPT = /print|report/i

function cssFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return cssFiles(full)
    return name.endsWith('.css') ? [full] : []
  })
}

describe('type scale', () => {
  it('screen CSS uses no raw rem/px/clamp font-size', () => {
    const offenders = cssFiles(SRC)
      .filter((f) => !EXEMPT.test(relative(SRC, f)))
      .flatMap((f) =>
        readFileSync(f, 'utf8')
          .split('\n')
          .map((line, i) => ({ line: line.trim(), at: `${relative(SRC, f)}:${i + 1}` }))
          .filter(({ line }) => /^font-size:\s*(clamp\(|-?[\d.]+(rem|px)\b)/.test(line)),
      )
      .map(({ at, line }) => `${at} ${line}`)
    expect(offenders).toEqual([])
  })
})
