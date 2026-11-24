import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { pdfFilename, printToPdf } from '../src/lib/print.js'

const ORIGINAL = 'Kampanya Radarı — BES ve Hayat Sigortası Kampanyaları'
const FILE = 'Kampanya-Radari-Rapor-2026-11-11'

/** Sahte tarayıcı penceresi: print() davranışı teste göre seçilir. */
function fakeWindow(printImpl) {
  const win = new EventTarget()
  win.print = () => printImpl(win)
  return win
}
const fire = (win, type) => win.dispatchEvent(new Event(type))

describe('printToPdf — belge başlığı her durumda geri gelir', () => {
  let saved
  beforeEach(() => {
    saved = { window: globalThis.window, document: globalThis.document }
    globalThis.document = { title: ORIGINAL }
  })
  afterEach(() => {
    globalThis.window = saved.window
    globalThis.document = saved.document
  })

  it('restores the title right away when the browser ignores print() (no beforeprint)', () => {
    globalThis.window = fakeWindow(() => {})
    const started = printToPdf(FILE)
    expect(started).toBe(false)
    expect(document.title).toBe(ORIGINAL)
  })

  it('keeps the filename as title until afterprint when a non-blocking dialog opened', () => {
    const win = fakeWindow((w) => fire(w, 'beforeprint'))
    globalThis.window = win
    expect(printToPdf(FILE)).toBe(true)
    expect(document.title).toBe(FILE)
    fire(win, 'afterprint')
    expect(document.title).toBe(ORIGINAL)
  })

  it('restores the title when a blocking dialog fires beforeprint and afterprint inside print()', () => {
    globalThis.window = fakeWindow((w) => {
      fire(w, 'beforeprint')
      fire(w, 'afterprint')
    })
    expect(printToPdf(FILE)).toBe(true)
    expect(document.title).toBe(ORIGINAL)
  })

  it('restores the pre-print title after two overlapping calls (double activation)', () => {
    const win = fakeWindow((w) => fire(w, 'beforeprint'))
    globalThis.window = win
    printToPdf(FILE)
    printToPdf(FILE) // ikinci çağrı başlığı zaten dosya adıyken yakalar
    fire(win, 'afterprint')
    fire(win, 'afterprint')
    expect(document.title).toBe(ORIGINAL)
  })

  it('returns false and does nothing when window.print is unavailable', () => {
    globalThis.window = new EventTarget()
    expect(printToPdf(FILE)).toBe(false)
    expect(document.title).toBe(ORIGINAL)
  })
})

describe('pdfFilename — rapor tarihiyle aynı TR takvim günü', () => {
  it('stamps the Turkish calendar day, not the device-local or UTC day', () => {
    // 31 Ara 2026 21:30 UTC = 01 Oca 2027 00:30 İstanbul
    expect(pdfFilename('Rapor', new Date('2026-12-31T21:30:00Z'))).toBe('Rapor-2027-01-01')
  })
  it('uses the default prefix', () => {
    expect(pdfFilename(undefined, new Date('2026-11-11T09:00:00Z'))).toBe(
      'Kampanya-Radari-Rapor-2026-11-11',
    )
  })
})
