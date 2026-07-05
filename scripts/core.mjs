/**
 * Orkestrasyon çekirdeği — 6 `main()` script'inin paylaştığı küçük, saf yardımcılar.
 *
 * Önceden `sleep` (×4), `mapPool` (×2) ve `readPrevPayload` (×2) her orkestratörde
 * ayrı ayrı tanımlıydı; rate-limit/eşzamanlılık/okuma davranışı böylece dosyalar
 * arası sessizce sapabiliyordu. Tek kaynak → tek davranış.
 *
 * Yalnız `node:fs` bağımlılığı vardır (döngü riski yok).
 */
import { readFile } from 'node:fs/promises'

/** ms kadar bekle (rate-limit / insansı pacing). */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Sınırlı eşzamanlılıkla asenkron map. Sonuçları GİRİŞ SIRASINDA döndürür
 * (sıra korunur; `out[i] = await fn(items[i], i)`). Dönüşe ihtiyacı olmayan
 * çağıran sonucu yok sayabilir — davranışı bozmaz.
 * @template T,R
 * @param {T[]} items
 * @param {number} limit  aynı anda çalışacak işçi sayısı
 * @param {(item: T, index: number) => Promise<R>} fn
 * @returns {Promise<R[]>}
 */
export async function mapPool(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

/**
 * Bir JSON dosyasını okur; yoksa veya bozuksa `fallback` döner (asla throw etmez).
 * Önceki yayını "0-düşüş kıyası / sağlık kapısı" için okurken kullanılır.
 * @param {string} path
 * @param {*} [fallback=null]
 */
export async function readJsonOr(path, fallback = null) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return fallback
  }
}
