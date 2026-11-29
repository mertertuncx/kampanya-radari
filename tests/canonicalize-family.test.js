import { describe, it, expect } from 'vitest'
import { canonicalizeFamily } from '../scripts/dedupe.mjs'

const names = { 'turkiye-hayat': 'Türkiye Hayat ve Emeklilik' }

describe('canonicalizeFamily — aile kolundan kanoniğe taşıma', () => {
  it('kanonik olmayan kolu (turkiye-sigorta) kanonik slug ve ada taşır', () => {
    const input = [{ id: 'a', insurerSlug: 'turkiye-sigorta', insurer: 'Türkiye Sigorta', sourceName: 'turkiyesigorta.com.tr' }]
    const [out] = canonicalizeFamily(input, names)
    expect(out.insurerSlug).toBe('turkiye-hayat')
    expect(out.insurer).toBe('Türkiye Hayat ve Emeklilik')
    expect(out.sourceName).toBe('turkiyesigorta.com.tr')
  })

  it('kanonik kayıtlara dokunmaz ve girdiyi değiştirmez', () => {
    const rec = { id: 'b', insurerSlug: 'allianz', insurer: 'Allianz' }
    const ts = { id: 'c', insurerSlug: 'turkiye-sigorta', insurer: 'Türkiye Sigorta' }
    const out = canonicalizeFamily([rec, ts], names)
    expect(out[0]).toBe(rec)
    expect(ts.insurerSlug).toBe('turkiye-sigorta')
  })
})
