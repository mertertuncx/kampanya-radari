import { describe, expect, it } from 'vitest'
import { sourceUrlKey } from '../scripts/url-key.mjs'

describe('sourceUrlKey', () => {
  it('strips tracking parameters case-insensitively and keeps campaign parameters', () => {
    const url = 'https://example.com/kampanya?utm_source=email&GCLID=1&fbclid=2&yclid=3&mc_eid=4&_GA=5&igshid=6&id=7&gclid_extra=8'
    expect(sourceUrlKey(url)).toBe('example.com/kampanya?gclid_extra=8&id=7')
    expect(sourceUrlKey('https://example.com/kampanya?utm_source=email')).toBe('example.com/kampanya')
  })

  it('sorts the remaining query parameters and preserves their values', () => {
    const first = sourceUrlKey('https://example.com/kampanya?z=1&a=2')
    expect(first).toBe(sourceUrlKey('https://example.com/kampanya?a=2&z=1'))
    expect(first).not.toBe(sourceUrlKey('https://example.com/kampanya?a=3&z=1'))
  })

  it('strips the path trailing slash except at the root', () => {
    expect(sourceUrlKey('https://example.com/kampanya/?id=1')).toBe('example.com/kampanya?id=1')
    expect(sourceUrlKey('https://example.com/')).toBe('example.com/')
  })

  it('normalizes host case, www, HTTP and HTTPS, and their default ports', () => {
    expect(sourceUrlKey('HTTP://WWW.Example.COM:80/Kampanya')).toBe('example.com/Kampanya')
    expect(sourceUrlKey('https://example.com:443/Kampanya')).toBe('example.com/Kampanya')
    expect(sourceUrlKey('http://example.com:8080/Kampanya')).toBe('example.com:8080/Kampanya')
  })

  it('keeps fragments as part of the key', () => {
    expect(sourceUrlKey('https://example.com/kampanya/?utm_source=email#ayrıntılar')).toBe(
      'example.com/kampanya#ayr%C4%B1nt%C4%B1lar',
    )
    expect(sourceUrlKey('https://example.com/kampanya#1')).not.toBe(sourceUrlKey('https://example.com/kampanya#2'))
  })

  it.each(['  kampanya değil  ', ' https:// ', '  '])('returns trimmed invalid input %j', (url) => {
    expect(sourceUrlKey(url)).toBe(url.trim())
  })

  it('uses the same key for literal and percent-encoded Turkish characters', () => {
    expect(sourceUrlKey('https://example.com/katkı/çekiliş')).toBe(
      sourceUrlKey('https://example.com/katk%C4%B1/%C3%A7ekili%C5%9F'),
    )
  })

  it('decodes only percent-encoded unreserved characters', () => {
    expect(sourceUrlKey('https://example.com/%41%7e%2D%2E%5F%2F%3F%23%20')).toBe('example.com/A~-._%2F%3F%23%20')
  })

  it('keeps the raw path if URI decoding would fail', () => {
    expect(sourceUrlKey('https://example.com/%7E/%E0%A4%A/?utm_source=email')).toBe('example.com/%7E/%E0%A4%A')
  })
})
