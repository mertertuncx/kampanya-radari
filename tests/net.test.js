import { describe, it, expect, afterEach, vi } from 'vitest'
import { fetchHtml, pdfText, readCapped, MAX_HTML_BYTES } from '../scripts/net.mjs'

// Ağ YOK: global fetch her testte sahte Response ile değiştirilir.
afterEach(() => {
  vi.unstubAllGlobals()
})

/** Gövdeyi `chunks` parça halinde akıtan Response; content-length opsiyonel. */
function streamResponse(chunks, headers = {}) {
  let i = 0
  const body = new ReadableStream({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(chunks[i++])
      else controller.close()
    },
  })
  return new Response(body, { status: 200, headers })
}

describe('fetchHtml — tavanlı okuma (bulgu #60)', () => {
  it('normal gövde UTF-8 çözülür (res.text() ile aynı: Türkçe karakter + BOM)', async () => {
    const bytes = new TextEncoder().encode('﻿<h1>Kampanyalar — ığüşöç</h1>')
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse([bytes])))
    await expect(fetchHtml('https://example.com/')).resolves.toBe('<h1>Kampanyalar — ığüşöç</h1>')
  })
  it('content-length tavanı aşıyorsa gövde okunmadan reddedilir', async () => {
    const res = streamResponse([new Uint8Array(4)], { 'content-length': String(MAX_HTML_BYTES + 1) })
    vi.stubGlobal('fetch', vi.fn(async () => res))
    await expect(fetchHtml('https://example.com/')).rejects.toThrow(/boyut sınırı/)
  })
  it('content-length yalan/eksikken akış tavanı aşınca okuma kesilir', async () => {
    const chunk = new Uint8Array(8 * 1024 * 1024)
    const chunks = Array.from({ length: 4 }, () => chunk) // 32 MB > 24 MB tavan
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(chunks)))
    await expect(fetchHtml('https://example.com/')).rejects.toThrow(/boyut sınırı/)
  })
  it('HTTP hatası korunur', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 403 })))
    await expect(fetchHtml('https://example.com/')).rejects.toThrow(/HTTP 403/)
  })
})

describe('readCapped', () => {
  it('tavanın altındaki gövdeyi eksiksiz birleştirir', async () => {
    const buf = await readCapped(streamResponse([new Uint8Array([1, 2]), new Uint8Array([3])]), 10)
    expect([...buf]).toEqual([1, 2, 3])
  })
})

/** Gerçek fetch gibi davranan sahte yanıt: sinyal kesilince AKIŞ da hata verir. */
function dripResponse(signal, { status = 200, headers = {}, onCancel = () => {} } = {}) {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('<html>'))
      // Gövde hiç bitmez (yavaş damlatan sunucu); yalnız iptal/abort sonlandırır.
      signal?.addEventListener('abort', () => controller.error(signal.reason))
    },
    cancel: onCancel,
  })
  return new Response(body, { status, headers })
}

describe('fetchHtml / pdfText — zaman aşımı gövde okumasını da kapsar (inceleme #6)', () => {
  it('başlıklar geldikten sonra gövde damlarken süre dolarsa okuma KESİLİR (süresiz asılmaz)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => dripResponse(init.signal)))
    await expect(fetchHtml('https://example.com/', undefined, { timeoutMs: 50 })).rejects.toThrow(/zaman aşımı/)
  })
  it('pdfText: gövde damlarken süre dolarsa null + uyarı (asılmaz)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => dripResponse(init.signal)))
    const warns = []
    await expect(pdfText('https://example.com/a.pdf', (w) => warns.push(w), { timeoutMs: 50 })).resolves.toBeNull()
    expect(warns[0]).toMatch(/zaman aşımı/)
  })
  it('regresyon kilidi: süre içinde biten gövde aynen döner (varsayılan süre)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse([new TextEncoder().encode('<p>tamam</p>')])))
    await expect(fetchHtml('https://example.com/')).resolves.toBe('<p>tamam</p>')
  })
})

describe('okunmayan gövde kapatılır — soket açık kalmaz (inceleme #6)', () => {
  it('content-length tavanı aşıyorsa gövde iptal edilir', async () => {
    let cancelled = false
    const res = dripResponse(null, { headers: { 'content-length': String(MAX_HTML_BYTES + 1) }, onCancel: () => (cancelled = true) })
    expect(await readCapped(res, MAX_HTML_BYTES)).toBeNull()
    expect(cancelled).toBe(true)
  })
  it('HTTP hatasında gövde iptal edilir; hata mesajı korunur', async () => {
    let cancelled = false
    vi.stubGlobal('fetch', vi.fn(async () => dripResponse(null, { status: 503, onCancel: () => (cancelled = true) })))
    await expect(fetchHtml('https://example.com/')).rejects.toThrow(/^HTTP 503$/)
    expect(cancelled).toBe(true)
  })
  it('pdfText HTTP hatası: eski uyarı metni ("pdf HTTP 404") + gövde iptali', async () => {
    let cancelled = false
    vi.stubGlobal('fetch', vi.fn(async () => dripResponse(null, { status: 404, onCancel: () => (cancelled = true) })))
    const warns = []
    expect(await pdfText('https://example.com/a.pdf', (w) => warns.push(w))).toBeNull()
    expect(warns).toEqual(['pdf HTTP 404'])
    expect(cancelled).toBe(true)
  })
})
