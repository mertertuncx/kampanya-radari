import { describe, it, expect } from 'vitest'
import config from '../vite.config.js'

// Lazy three chunk'ı (~529 kB) için genel uyarı sınırı yükseltildi; diğer TÜM
// chunk'lar için varsayılan 500 kB uyarısı chunk-budget-guard ile korunmalı.
const guard = config.plugins.flat().find((p) => p?.name === 'chunk-budget-guard')

function runGuard(bundle) {
  const warnings = []
  guard.generateBundle.call({ warn: (msg) => warnings.push(msg) }, {}, bundle)
  return warnings
}
const chunk = (name, kb) => ({ type: 'chunk', name, fileName: `assets/${name}-x.js`, code: 'a'.repeat(kb * 1000) })

describe('chunk size warning: only the lazy three chunk is exempt from 500 kB', () => {
  it('raises Vite’s global limit just above three (not open-ended)', () => {
    expect(config.build.chunkSizeWarningLimit).toBeGreaterThan(500)
    expect(config.build.chunkSizeWarningLimit).toBeLessThanOrEqual(600)
  })
  it('still warns for any other chunk over 500 kB (eager budget unchanged)', () => {
    const warnings = runGuard({ a: chunk('index', 501), b: chunk('vendor', 499) })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/index-x\.js 501\.0 kB > 500 kB/)
  })
  it('does not warn for the three chunk or for assets', () => {
    const asset = { type: 'asset', name: 'big.css', fileName: 'assets/big.css', source: 'x' }
    expect(runGuard({ t: chunk('three', 530), s: asset })).toEqual([])
  })
})
