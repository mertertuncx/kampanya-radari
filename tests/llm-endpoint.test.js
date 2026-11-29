import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  chatJSON,
  llmEndpoint,
  llmApiKey,
  llmModel,
  llmEnabled,
  llmHealthy,
  resetLlmState,
} from '../scripts/llm.mjs'

const ENV_KEYS = [
  'LLM_BASE_URL',
  'LLM_API_KEY',
  'LLM_MODEL',
  'LLM_REASONING_EFFORT',
  'OPENROUTER_API_KEY',
  'OPENROUTER_MODEL',
]

const okFetch = () =>
  vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: '{"a":1}' } }] }),
  }))

describe('LLM endpoint seçimi — OpenRouter vs yerel (Ollama)', () => {
  let saved
  beforeEach(() => {
    saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
    ENV_KEYS.forEach((k) => delete process.env[k])
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    resetLlmState()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    ENV_KEYS.forEach((k) => (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k])))
  })

  it('LLM_BASE_URL yokken OpenRouter ucunu, anahtarını ve modelini kullanır', () => {
    process.env.OPENROUTER_API_KEY = 'or-key'
    expect(llmEndpoint()).toBe('https://openrouter.ai/api/v1/chat/completions')
    expect(llmApiKey()).toBe('or-key')
    expect(llmModel()).toBe('google/gemini-2.5-flash')
    expect(llmEnabled()).toBe(true)
  })

  it('OpenRouter isteğinde reasoning_effort GÖNDERİLMEZ (davranış değişmedi)', async () => {
    process.env.OPENROUTER_API_KEY = 'or-key'
    vi.stubGlobal('fetch', okFetch())
    await chatJSON('sys', 'usr')
    const body = JSON.parse(fetch.mock.calls[0][1].body)
    expect(body).not.toHaveProperty('reasoning_effort')
  })

  it('anahtar ve yerel uç yoksa LLM kapalıdır', () => {
    expect(llmEnabled()).toBe(false)
    expect(llmHealthy()).toBe(false)
  })

  it('LLM_BASE_URL verilince anahtarsız da açıktır ve sondaki / kırpılır', () => {
    process.env.LLM_BASE_URL = 'http://127.0.0.1:11434/v1/'
    process.env.LLM_MODEL = 'gemma4:12b'
    process.env.OPENROUTER_MODEL = 'google/gemini-2.5-flash'
    expect(llmEndpoint()).toBe('http://127.0.0.1:11434/v1/chat/completions')
    expect(llmApiKey()).toBe('local')
    expect(llmEnabled()).toBe(true)
    expect(llmHealthy()).toBe(true)
    expect(llmModel()).toBe('gemma4:12b')
  })

  it('yerel uçta LLM_MODEL yoksa OpenRouter modeline DÜŞMEZ, LLM kapalı kalır', async () => {
    process.env.LLM_BASE_URL = 'http://127.0.0.1:11434/v1'
    process.env.OPENROUTER_MODEL = 'google/gemini-2.5-flash'
    vi.stubGlobal('fetch', okFetch())
    expect(llmModel()).toBe('')
    expect(llmEnabled()).toBe(false)
    expect(await chatJSON('sys', 'usr')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('loopback olmayan http uç reddedilir (anahtar düz metinle çıkmasın)', () => {
    process.env.LLM_BASE_URL = 'http://example.com/v1'
    process.env.LLM_MODEL = 'm'
    expect(llmEnabled()).toBe(false)
    expect(llmEndpoint()).toBe('https://openrouter.ai/api/v1/chat/completions')
  })

  it('yerel uçta istek o adrese gider, düşünme kapatılır, anahtar ve zaman aşımı ayarlanabilir', async () => {
    process.env.LLM_BASE_URL = 'https://llm.example.com/v1'
    process.env.LLM_MODEL = 'gemma4:12b'
    process.env.LLM_API_KEY = 'secret'
    process.env.LLM_REASONING_EFFORT = 'low'
    vi.stubGlobal('fetch', okFetch())
    expect(await chatJSON('sys', 'usr')).toEqual({ a: 1 })
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('https://llm.example.com/v1/chat/completions')
    const body = JSON.parse(init.body)
    expect(body.model).toBe('gemma4:12b')
    expect(body.reasoning_effort).toBe('low')
    expect(body).not.toHaveProperty('reasoning')
    expect(init.headers.authorization).toBe('Bearer secret')
  })
})
