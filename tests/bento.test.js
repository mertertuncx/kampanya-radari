import { describe, it, expect } from 'vitest'
import { BENTO_COLUMNS, BENTO_SPAN_COLS, bentoSpans } from '../src/lib/bento.js'

/** Spans'i BENTO_COLUMNS sütunluk satırlara böler (grid-auto-flow sırası). */
function rowsOf(spans) {
  const rows = []
  let cur = []
  let used = 0
  for (const s of spans) {
    const cols = BENTO_SPAN_COLS[s]
    if (used + cols > BENTO_COLUMNS) {
      rows.push(cur)
      cur = []
      used = 0
    }
    cur.push(s)
    used += cols
  }
  if (cur.length) rows.push(cur)
  return rows
}
const rowWidth = (row) => row.reduce((s, k) => s + BENTO_SPAN_COLS[k], 0)

describe('bentoSpans — masaüstü bento ızgarasında satırlarda boşluk kalmaz', () => {
  it('ritim korunur: spotlight(4)+2 kart, sonra 4 normal / 2 geniş satırlar', () => {
    expect(bentoSpans(13)).toEqual([
      'featured', 'normal', 'normal',
      'normal', 'normal', 'normal', 'normal',
      'wide', 'wide',
      'normal', 'normal', 'normal', 'normal',
    ])
  })
  it('8 kart: son geniş satırda tek kalan kart tam satırı kaplar', () => {
    const spans = bentoSpans(8)
    expect(spans[7]).toBe('full')
    expect(rowsOf(spans).every((r) => rowWidth(r) === BENTO_COLUMNS)).toBe(true)
  })
  it('1–40 arası HER kart sayısında her satır tam dolar', () => {
    for (let n = 1; n <= 40; n++) {
      const spans = bentoSpans(n)
      expect(spans).toHaveLength(n)
      for (const row of rowsOf(spans)) expect(rowWidth(row), `n=${n}`).toBe(BENTO_COLUMNS)
    }
  })
  it('tek kart tam genişlik; 0 kart boş', () => {
    expect(bentoSpans(1)).toEqual(['full'])
    expect(bentoSpans(0)).toEqual([])
  })
  it('normal satırda 2 kart artarsa 4+4, 3 kart artarsa 2+2+4 olur', () => {
    expect(bentoSpans(5).slice(3)).toEqual(['wide', 'wide'])
    expect(bentoSpans(6).slice(3)).toEqual(['normal', 'normal', 'wide'])
  })
  it('13 kart (daraltılmış görünüm) ritmin tam satırında biter — tam-genişlik yama gerekmez', () => {
    expect(bentoSpans(13)).not.toContain('full')
  })
})
