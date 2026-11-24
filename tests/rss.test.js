import { describe, it, expect } from 'vitest'
import { renderRss, xml, rfc822, editionGuids } from '../scripts/rss.mjs'

const camp = (over = {}) => ({
  insurer: 'Test',
  insurerSlug: 't',
  category: 'bes',
  title: 'Kampanya',
  sourceUrl: 'https://e.com/a',
  ...over,
})

describe('renderRss', () => {
  const now = new Date('2026-11-11T12:00:00Z')
  it('eşit firstSeen’de kararlı sıra (girdi sırasından bağımsız)', () => {
    const a = camp({ title: 'Alfa', firstSeen: '2026-11-01' })
    const b = camp({ title: 'Beta', firstSeen: '2026-11-01' })
    const c = camp({ title: 'Gama', firstSeen: '2026-11-05' })
    const one = renderRss({ campaigns: [a, b, c] }, { now })
    const two = renderRss({ campaigns: [c, b, a] }, { now })
    expect(one).toBe(two)
    expect(one.indexOf('Gama')).toBeLessThan(one.indexOf('Alfa'))
    expect(one.indexOf('Alfa')).toBeLessThan(one.indexOf('Beta'))
  })
  it('süresi dolmuş ve http(s) olmayan kayıtlar beslemeye girmez', () => {
    const out = renderRss(
      {
        campaigns: [
          camp({ title: 'Biten', endDate: '2026-07-31' }),
          camp({ title: 'Kötü', sourceUrl: 'javascript:alert(1)' }),
          camp({ title: 'Canlı', endDate: '2026-12-31' }),
        ],
      },
      { now },
    )
    expect(out).toContain('Canlı')
    expect(out).not.toContain('Biten')
    expect(out).not.toContain('Kötü')
  })
  it('XML-yasak kontrol karakterleri temizlenir; geçersiz tarihte pubDate yazılmaz', () => {
    expect(xml('a\u0001b<c>&')).toBe('ab&lt;c&gt;&amp;')
    expect(rfc822('bozuk')).toBeNull()
    const out = renderRss({ campaigns: [camp({ firstSeen: 'bozuk' })] }, { now })
    expect(out).not.toContain('Invalid Date')
    expect(out).not.toContain('<pubDate>')
  })
})

describe('renderRss — aynı anahtarlı canlı baskılar ayrı guid alır (inceleme #4)', () => {
  const now = new Date('2026-07-28T10:00:00+03:00')
  const g = (over) => camp({ insurer: 'Garanti BBVA Emeklilik', insurerSlug: 'garanti-emeklilik', firstSeen: '2026-07-01', ...over })
  const jul = g({ id: 'g-jul', title: 'DijiBES Bonus Kampanyası (Temmuz 2026)', sourceUrl: 'https://g.com/t.pdf', startDate: '2026-07-01', endDate: '2026-07-31' })
  const aug = g({ id: 'g-aug', title: 'DijiBES Bonus Kampanyası (Ağustos 2026)', sourceUrl: 'https://g.com/a.pdf', startDate: '2026-08-01', endDate: '2026-08-31' })
  const guidsOf = (xmlOut) => [...xmlOut.matchAll(/<guid[^>]*>([^<]*)</g)].map((m) => m[1])
  it('iki canlı baskı iki farklı guid; en eski baskı düz dedupeKey’i korur', () => {
    const guids = guidsOf(renderRss({ campaigns: [aug, jul] }, { now }))
    expect(new Set(guids).size).toBe(2)
    expect(guids).toContain('garanti-emeklilik|dijibes bonus')
    expect(guids).toContain('garanti-emeklilik|dijibes bonus#2026-08-01')
  })
  it('girdi sırasından bağımsız; tek baskıda guid = dedupeKey (eski doğru çıktı)', () => {
    expect(renderRss({ campaigns: [jul, aug] }, { now })).toBe(renderRss({ campaigns: [aug, jul] }, { now }))
    expect(guidsOf(renderRss({ campaigns: [aug] }, { now }))).toEqual(['garanti-emeklilik|dijibes bonus'])
  })
  it('ayırıcıları aynı olan baskılar id ile tekilleşir', () => {
    const a = g({ id: 'g-a', title: 'Bonus (Temmuz)', sourceUrl: 'https://g.com/1' })
    const b = g({ id: 'g-b', title: 'Bonus (Ağustos)', sourceUrl: 'https://g.com/2', startDate: '2026-08-01' })
    const c = g({ id: 'g-c', title: 'Bonus (Eylül)', sourceUrl: 'https://g.com/3', startDate: '2026-08-01' })
    const guids = editionGuids([c, b, a])
    expect([...guids.values()].sort()).toEqual([
      'garanti-emeklilik|bonus', 'garanti-emeklilik|bonus#2026-08-01', 'garanti-emeklilik|bonus#g-c',
    ])
  })
})
