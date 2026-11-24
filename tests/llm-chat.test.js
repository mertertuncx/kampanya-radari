import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Yeniden-deneme beklemelerini anında çöz — testler gerçek 700-1500ms uyumaz.
vi.mock('../scripts/core.mjs', async (orig) => {
  const actual = await orig()
  return { ...actual, sleep: () => Promise.resolve() }
})

import { chatJSON, parseJsonLoose, resetLlmState, llmEnabled, llmHealthy } from '../scripts/llm.mjs'

const okRes = (obj) => ({ ok: true, status: 200, json: async () => obj })
const errRes = (status) => ({ ok: false, status, json: async () => ({}) })
const content = (text) => ({ choices: [{ message: { content: text } }] })

describe('parseJsonLoose — gevşek JSON ayrıştırma', () => {
  it('düz JSON', () => {
    expect(parseJsonLoose('{"a":1}')).toEqual({ a: 1 })
  })
  it('```json fence içinden çıkarır', () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 })
  })
  it('metin arasındaki ilk {...} bloğunu bulur', () => {
    expect(parseJsonLoose('İşte sonuç: {"a":1} teşekkürler')).toEqual({ a: 1 })
  })
  it('kesik/bozuk JSON → null (kesilme tespiti)', () => {
    expect(parseJsonLoose('{"a":1, "b":')).toBeNull()
    expect(parseJsonLoose('')).toBeNull()
    expect(parseJsonLoose(null)).toBeNull()
  })
})

describe('chatJSON — dayanıklılık (fetch mock)', () => {
  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = 'test-key'
    process.env.OPENROUTER_MODEL = 'google/gemini-2.5-flash'
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    global.fetch = vi.fn()
    resetLlmState()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env.OPENROUTER_API_KEY
    delete process.env.OPENROUTER_MODEL
  })

  it('anahtar yoksa hiç istek atmadan null döner', async () => {
    delete process.env.OPENROUTER_API_KEY
    const r = await chatJSON('sys', 'usr')
    expect(r).toBeNull()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('geçerli yanıtı ayrıştırıp döndürür (tek istek)', async () => {
    global.fetch.mockResolvedValueOnce(okRes(content('{"x":42}')))
    const r = await chatJSON('sys', 'usr')
    expect(r).toEqual({ x: 42 })
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('json_schema 400 ile reddedilince json_object ile yineler (deneme yemez)', async () => {
    global.fetch
      .mockResolvedValueOnce(errRes(400)) // schema reddedildi
      .mockResolvedValueOnce(okRes(content('{"ok":true}'))) // json_object başarı
    const r = await chatJSON('sys', 'usr', { schema: { type: 'object' } })
    expect(r).toEqual({ ok: true })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    // 2. istek json_object'e düşmüş olmalı
    const body2 = JSON.parse(global.fetch.mock.calls[1][1].body)
    expect(body2.response_format.type).toBe('json_object')
  })

  it('json_schema reddi deneme hakkı YEMEZ: 400 → kesik → tam ⇒ başarı (3 istek) [bulgu #68]', async () => {
    // `attempt -= 1` olmadan kesik yanıttan sonra deneme kalmaz ve sonuç null olurdu.
    global.fetch
      .mockResolvedValueOnce(errRes(400)) // schema reddedildi (hak yemez)
      .mockResolvedValueOnce(okRes(content('{"x":1'))) // kesik → yeniden dene
      .mockResolvedValueOnce(okRes(content('{"x":1}'))) // tam
    const r = await chatJSON('sys', 'usr', { schema: { type: 'object' } })
    expect(r).toEqual({ x: 1 })
    expect(global.fetch).toHaveBeenCalledTimes(3)
  })

  it('408 (OpenRouter üst-akış zaman aşımı) geçicidir → bir kez yeniden dener [bulgu #53]', async () => {
    global.fetch
      .mockResolvedValueOnce(errRes(408))
      .mockResolvedValueOnce(okRes(content('{"ok":1}')))
    const r = await chatJSON('sys', 'usr')
    expect(r).toEqual({ ok: 1 })
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('kesik yanıtı bir kez daha dener, sonra başarılı olur', async () => {
    global.fetch
      .mockResolvedValueOnce(okRes(content('{"x":1'))) // kesik → parse null
      .mockResolvedValueOnce(okRes(content('{"x":1}'))) // ikinci deneme tam
    const r = await chatJSON('sys', 'usr')
    expect(r).toEqual({ x: 1 })
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('500 (geçici) → bir kez yeniden dener; hâlâ 500 ise null', async () => {
    global.fetch.mockResolvedValue(errRes(500))
    const r = await chatJSON('sys', 'usr')
    expect(r).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('401 (kalıcı) → anında null, tek istek', async () => {
    global.fetch.mockResolvedValueOnce(errRes(401))
    const r = await chatJSON('sys', 'usr')
    expect(r).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('chatJSON — kalıcı hata / sağlık (denetim regresyonları)', () => {
  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = 'test-key'
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    global.fetch = vi.fn()
    resetLlmState()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env.OPENROUTER_API_KEY
  })

  it('402 (kredi bitti) anahtarı koşu boyunca devre dışı bırakır; sağlık false', async () => {
    global.fetch.mockResolvedValue(errRes(402))
    expect(await chatJSON('s', 'u')).toBeNull()
    expect(llmEnabled()).toBe(false)
    expect(llmHealthy()).toBe(false)
    // sonraki çağrı ağa hiç çıkmaz
    expect(await chatJSON('s', 'u')).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('çağrıların çoğu başarısızsa sağlık false (anahtar var olsa da)', async () => {
    global.fetch.mockResolvedValue(errRes(500))
    await chatJSON('s', 'u')
    await chatJSON('s', 'u')
    expect(llmEnabled()).toBe(true)
    expect(llmHealthy()).toBe(false)
  })

  it('json_schema reddi hatırlanır: sonraki çağrı doğrudan json_object', async () => {
    global.fetch
      .mockResolvedValueOnce(errRes(400))
      .mockResolvedValueOnce(okRes(content('{"a":1}')))
      .mockResolvedValueOnce(okRes(content('{"b":2}')))
    await chatJSON('s', 'u', { schema: { type: 'object' } })
    await chatJSON('s', 'u', { schema: { type: 'object' } })
    expect(global.fetch).toHaveBeenCalledTimes(3)
    const third = JSON.parse(global.fetch.mock.calls[2][1].body)
    expect(third.response_format.type).toBe('json_object')
  })
})
