import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { unregisteredSlugs } from '../scripts/health.mjs'
import { TRACKED_INSURERS } from '../src/data/insurers.js'

// import-attribute (assert/with json) ESLint parser'ında sorun çıkarıyor →
// dosyayı fs ile oku (taşınabilir, lint-temiz).
const __dirname = dirname(fileURLToPath(import.meta.url))
const payload = JSON.parse(
  readFileSync(resolve(__dirname, '../src/data/campaigns.generated.json'), 'utf8'),
)

// Statik sözleşme: commit'li kampanya verisindeki HER insurerSlug, kayıt
// defterinde (TRACKED_INSURERS) bulunmalı. Bu test kırmızıysa ya yeni bir kaynak
// yanlış slug üretti ya da bir firma insurers.js'ten yanlışlıkla düştü — her iki
// durumda da ön uçta o kampanya bir firmaya bağlanamaz (görünmez/sönük düğüm).
describe('commit\'li payload — insurerSlug sözleşmesi', () => {
  const registry = TRACKED_INSURERS.map((i) => i.slug)

  it('kayıt defteri slug\'ları benzersizdir', () => {
    expect(new Set(registry).size).toBe(registry.length)
  })

  it('payload\'daki tüm insurerSlug\'lar kayıt defterinde var', () => {
    const orphans = unregisteredSlugs(payload.campaigns, registry)
    expect(orphans).toEqual([])
  })

  it('her kampanyanın bir insurerSlug\'ı var', () => {
    const slugsuz = payload.campaigns.filter((c) => !c.insurerSlug)
    expect(slugsuz).toEqual([])
  })
})
