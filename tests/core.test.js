import { describe, it, expect } from 'vitest'
import { writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sleep, mapPool, readJsonOr } from '../scripts/core.mjs'

describe('sleep', () => {
  it('verilen süre kadar (±) bekler ve çözülür', async () => {
    const t0 = Date.now()
    await sleep(30)
    expect(Date.now() - t0).toBeGreaterThanOrEqual(20)
  })
})

describe('mapPool — sınırlı eşzamanlılık', () => {
  it('sonuçları GİRİŞ SIRASINDA döndürür', async () => {
    const out = await mapPool([1, 2, 3, 4], 2, async (n) => n * 10)
    expect(out).toEqual([10, 20, 30, 40])
  })

  it('aynı anda `limit` üstünde işçi çalıştırmaz', async () => {
    let inFlight = 0
    let peak = 0
    await mapPool(Array.from({ length: 10 }, (_, i) => i), 3, async (n) => {
      inFlight++
      peak = Math.max(peak, inFlight)
      await sleep(5)
      inFlight--
      return n
    })
    expect(peak).toBeLessThanOrEqual(3)
  })

  it('boş dizi → boş sonuç, hata yok', async () => {
    expect(await mapPool([], 4, async () => 1)).toEqual([])
  })

  it('index ikinci argüman olarak geçer', async () => {
    const out = await mapPool(['a', 'b'], 2, async (_v, i) => i)
    expect(out).toEqual([0, 1])
  })
})

describe('readJsonOr — güvenli JSON okuma', () => {
  it('geçerli JSON dosyasını ayrıştırır', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'core-test-'))
    try {
      const p = join(dir, 'ok.json')
      await writeFile(p, JSON.stringify({ a: 1 }), 'utf8')
      expect(await readJsonOr(p)).toEqual({ a: 1 })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('dosya yoksa fallback döner (varsayılan null)', async () => {
    expect(await readJsonOr(join(tmpdir(), 'yok-boyle-bir-dosya-12345.json'))).toBeNull()
    expect(
      await readJsonOr(join(tmpdir(), 'yok-boyle-bir-dosya-12345.json'), { def: true }),
    ).toEqual({ def: true })
  })

  it('bozuk JSON → fallback (throw etmez)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'core-test-'))
    try {
      const p = join(dir, 'bozuk.json')
      await writeFile(p, '{ bu json değil', 'utf8')
      expect(await readJsonOr(p, [])).toEqual([])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
