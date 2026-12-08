import { afterEach, describe, expect, it, vi } from 'vitest'
import { sanitizeRecord, sanitizeText } from '../scripts/sanitize.mjs'

afterEach(() => vi.restoreAllMocks())

describe('sanitizeText', () => {
  it.each([
    ['Cafe\u0301', 'Café'],
    ['&amp; &lt; &gt; &quot; &#39; &apos; &nbsp; TL', '& < > " \' \' TL'],
    ['&#350;&#x130;&#x1F600;', 'Şİ😀'],
    ['A\u00a0B', 'A B'],
    ['B\u200b\u200c\u200d\ufeffES', 'BES'],
    ['A\u0000\u001f\u007fB', 'AB'],
    ['A&#0;&#x200b;B', 'AB'],
    ['   A  \u2003   B   ', 'A B'],
    ['&unknown; &#x110000; &#xD800;', '&unknown; &#x110000; &#xD800;'],
  ])('sanitizes %j', (input, expected) => {
    expect(sanitizeText(input)).toBe(expected)
  })

  it('returns non-strings unchanged', () => {
    const input = Object.freeze({ name: ' &amp; ' })
    expect(sanitizeText(input)).toBe(input)
    expect(sanitizeText(0)).toBe(0)
    expect(sanitizeText(null)).toBeNull()
  })
})

describe('sanitizeRecord', () => {
  it('cleans all string fields, drops empty strings and trims the URL only', () => {
    const highlights = Object.freeze(['  A &amp; B ', '&nbsp;', '\u200b'])
    const sourceUrl = 'https://example.com/?a=1&amp;b=2'
    const input = Object.freeze({
      id: ' test ',
      title: 'A\u200b  &amp; B',
      sourceUrl: `  ${sourceUrl}  `,
      summary: '\u0000 ',
      extra: ' &lt;detail&gt; ',
      count: 2,
      highlights,
    })
    const result = sanitizeRecord(input)

    expect(result).toEqual({
      id: 'test', title: 'A & B', sourceUrl, extra: '<detail>', count: 2, highlights: ['A & B'],
    })
    expect(result).not.toBe(input)
    expect(input.highlights).toEqual(['  A &amp; B ', '&nbsp;', '\u200b'])
    expect(input.summary).toBe('\u0000 ')
  })

  it.each([{ id: 'test' }, { title: 'BES Kampanyası' }])('drops an inverted start date and warns for %j', (identity) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const input = Object.freeze({ ...identity, startDate: '2026-12-12', endDate: '2026-12-09' })

    expect(sanitizeRecord(input)).toEqual({ ...identity, endDate: '2026-12-09' })
    expect(warn).toHaveBeenCalledWith(
      `  ⚠ ters tarih aralığı: ${identity.id ?? identity.title} — startDate düşürüldü`,
    )
    expect(input.startDate).toBe('2026-12-12')
  })

  it('keeps dates in order', () => {
    const input = { startDate: '2026-12-09', endDate: '2026-12-12' }
    expect(sanitizeRecord(input)).toEqual(input)
  })
})
