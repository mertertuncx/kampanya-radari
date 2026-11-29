import { describe, it, expect } from 'vitest'
import { hashSeed, guillocheBand, guillocheRosette, serialOf } from '../src/lib/guilloche.js'

const coords = (d) => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number)

describe('guilloche — determinist güvenlik baskısı desenleri', () => {
  it('aynı tohum aynı deseni, farklı tohum farklı deseni üretir', () => {
    expect(guillocheBand('a')).toEqual(guillocheBand('a'))
    expect(guillocheBand('a')).not.toEqual(guillocheBand('b'))
    expect(guillocheRosette('x')).toEqual(guillocheRosette('x'))
  })

  it('şerit istenen çizgi sayısını verir ve koordinatlar kutu içinde kalır', () => {
    const paths = guillocheBand('kampanya-1', { width: 300, height: 50, lines: 7 })
    expect(paths).toHaveLength(7)
    const nums = paths.flatMap(coords)
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...nums)).toBeLessThanOrEqual(300)
    paths.forEach((d) => expect(d.startsWith('M')).toBe(true))
  })

  it('rozet kapalı eğrilerdir ve kutudan taşmaz', () => {
    const paths = guillocheRosette('odul', { size: 120, curves: 2 })
    expect(paths).toHaveLength(2)
    paths.forEach((d) => expect(d.endsWith('Z')).toBe(true))
    const nums = paths.flatMap(coords)
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...nums)).toBeLessThanOrEqual(120)
  })

  it('seri numarası 7 hanelidir ve tohuma bağlıdır; boş tohum çökmez', () => {
    expect(serialOf('abc')).toMatch(/^\d{7}$/)
    expect(serialOf('abc')).toBe(serialOf('abc'))
    expect(hashSeed(undefined)).toBe(hashSeed(''))
  })
})
