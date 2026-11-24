import { describe, it, expect } from 'vitest'
import { writeFile, readFile, readdir, rename, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sleep, mapPool, readJsonOr, writeJsonAtomic, isEntryModule } from '../scripts/core.mjs'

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

  it('bozuk JSON (merge-conflict / yarım yazım) FIRLATIR — "dosya yok" sayılmaz', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'core-test-'))
    try {
      const p = join(dir, 'bozuk.json')
      await writeFile(p, '<<<<<<< HEAD\n{ "a": 1 }\n=======\n', 'utf8')
      await expect(readJsonOr(p, [])).rejects.toThrow(/bozuk JSON/)
      await expect(readJsonOr(p, [])).rejects.toThrow(p)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('okunamayan yol (ör. dizin) da fırlatır; yalnız ENOENT fallback döner', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'core-test-'))
    try {
      await expect(readJsonOr(dir, null)).rejects.toThrow(/okunamadı/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('writeJsonAtomic — koşuya özgü geçici dosya + rename yeniden denemesi', () => {
  const withDir = async (fn) => {
    const dir = await mkdtemp(join(tmpdir(), 'core-atomic-'))
    try {
      return await fn(dir)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  it('JSON + sonda yeni satır yazar, geride geçici dosya bırakmaz', async () => {
    await withDir(async (dir) => {
      const p = join(dir, 'out.json')
      await writeJsonAtomic(p, { a: 1 }, { indent: 1 })
      expect(await readFile(p, 'utf8')).toBe('{\n "a": 1\n}\n')
      expect(await readdir(dir)).toEqual(['out.json'])
    })
  })

  it('geçici ad sabit değildir (pid + rastgele) — eşzamanlı koşular çakışmaz', async () => {
    await withDir(async (dir) => {
      const seen = []
      const renameFile = async (from, to) => {
        seen.push(from)
        return rename(from, to)
      }
      const p = join(dir, 'out.json')
      await writeJsonAtomic(p, 1, { renameFile })
      await writeJsonAtomic(p, 2, { renameFile })
      expect(seen[0]).not.toBe(seen[1])
      expect(seen[0]).not.toBe(`${p}.tmp`)
      expect(seen[0]).toContain(String(process.pid))
    })
  })

  it('geçici EBUSY/EPERM rename hatası yeniden denenir', async () => {
    await withDir(async (dir) => {
      let calls = 0
      const renameFile = async (from, to) => {
        calls++
        if (calls < 3) throw Object.assign(new Error('busy'), { code: calls === 1 ? 'EBUSY' : 'EPERM' })
        return rename(from, to)
      }
      const p = join(dir, 'out.json')
      await writeJsonAtomic(p, { ok: true }, { renameFile, retryDelayMs: 1 })
      expect(calls).toBe(3)
      expect(JSON.parse(await readFile(p, 'utf8'))).toEqual({ ok: true })
    })
  })

  it('kalıcı hata fırlatır, geçici dosyayı siler, hedefi ezmez', async () => {
    await withDir(async (dir) => {
      const p = join(dir, 'out.json')
      await writeFile(p, '"eski"', 'utf8')
      const renameFile = async () => {
        throw Object.assign(new Error('denied'), { code: 'EBUSY' })
      }
      await expect(writeJsonAtomic(p, 'yeni', { renameFile, attempts: 2, retryDelayMs: 1 })).rejects.toThrow('denied')
      expect(await readdir(dir)).toEqual(['out.json'])
      expect(await readFile(p, 'utf8')).toBe('"eski"')
    })
  })
})

describe('isEntryModule — junction/symlink üzerinden çağrı ana akışı atlamaz', () => {
  const target = resolve('/repo/scripts/fetch-campaigns.mjs')
  const link = resolve('/link/scripts/fetch-campaigns.mjs')
  const realpath = (p) => (p === link ? target : p)
  const url = pathToFileURL(target).href

  it('argv mantıksal (junction) yol, modül gerçek yol → yine giriş noktası', () => {
    expect(isEntryModule(link, url, { realpath })).toBe(true)
  })
  it('realpath olmadan bu iki yol eşleşmezdi (eski davranışın regresyon kilidi)', () => {
    expect(isEntryModule(link, url, { realpath: (p) => p })).toBe(false)
  })
  it('win32: büyük/küçük harf farkı önemsizdir; argv yoksa / başka betikse false', () => {
    expect(isEntryModule(target.toUpperCase(), url, { realpath: (p) => p, platform: 'win32' })).toBe(true)
    expect(isEntryModule(undefined, url, { realpath })).toBe(false)
    expect(isEntryModule(resolve('/repo/scripts/other.mjs'), url, { realpath })).toBe(false)
  })
  it('var olmayan argv yolu (ENOENT) mantıksal yoluyla kıyaslanır, fırlatmaz', () => {
    const enoent = () => {
      throw Object.assign(new Error('nope'), { code: 'ENOENT' })
    }
    expect(isEntryModule('/yok/x.mjs', url, { realpath: enoent })).toBe(false)
  })
})

describe('mapPool — girdi doğrulama ve ilk hatada durma', () => {
  it('limit <= 0 / NaN RangeError fırlatır (sessizce boş dönmez)', async () => {
    const { mapPool } = await import('../scripts/core.mjs')
    await expect(mapPool([1, 2], 0, async (x) => x)).rejects.toThrow(RangeError)
    await expect(mapPool([1, 2], Number.NaN, async (x) => x)).rejects.toThrow(RangeError)
  })
  it('bir iş hata verince yeni iş başlatılmaz', async () => {
    const { mapPool } = await import('../scripts/core.mjs')
    const seen = []
    await expect(
      mapPool([1, 2, 3, 4, 5], 1, async (x) => {
        seen.push(x)
        if (x === 2) throw new Error('boom')
        return x
      }),
    ).rejects.toThrow('boom')
    expect(seen).toEqual([1, 2])
  })
})
