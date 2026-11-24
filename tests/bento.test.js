import { describe, it, expect } from 'vitest'
import { BENTO_COLUMNS, BENTO_SPAN_COLS, bentoSpans } from '../src/lib/bento.js'

/** Spans'i 6 sütunluk satırlara böler (grid-auto-flow sırası). */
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
  it('ritim korunur: spotlight(4)+kart(2), sonra 3 normal / 2 geniş satırlar', () => {
    expect(bentoSpans(12)).toEqual([
      'featured', 'normal',
      'normal', 'normal', 'normal',
      'wide', 'wide',
      'normal', 'normal', 'normal',
      'wide', 'wide',
    ])
  })
  it('11 kart: eskiden son geniş kart yarım satırda yalnız kalıyordu → tam satır', () => {
    const spans = bentoSpans(11)
    expect(spans[10]).toBe('full')
    expect(rowsOf(spans).every((r) => rowWidth(r) === BENTO_COLUMNS)).toBe(true)
  })
  it('1–40 arası HER kart sayısında her satır tam 6 sütun dolar', () => {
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
  it('normal satırda 2 kart artarsa ikisi geniş (3+3) olur', () => {
    expect(bentoSpans(4).slice(2)).toEqual(['wide', 'wide'])
  })
  it('10 kart (daraltılmış görünüm) ritmin tam satırında biter — tam-genişlik yama gerekmez', () => {
    expect(bentoSpans(10)).not.toContain('full')
  })
})
