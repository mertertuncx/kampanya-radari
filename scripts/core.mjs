/**
 * Orkestrasyon çekirdeği — `main()` script'lerinin paylaştığı küçük yardımcılar.
 *
 * Önceden `sleep` (×4), `mapPool` (×2) ve `readPrevPayload` (×2) her orkestratörde
 * ayrı ayrı tanımlıydı; rate-limit/eşzamanlılık/okuma davranışı böylece dosyalar
 * arası sessizce sapabiliyordu. Tek kaynak → tek davranış.
 *
 * Yalnız `node:` bağımlılıkları vardır (döngü riski yok).
 */
import { readFile, writeFile, rename, rm } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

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
  // limit 0/NaN eskiden fn'i HİÇ çalıştırmadan boş dizi döndürüyordu (sessiz hata).
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError(`mapPool: limit pozitif tam sayı olmalı (verilen: ${limit})`)
  }
  const out = new Array(items.length)
  let next = 0
  let failed = false
  const worker = async () => {
    // İlk hatadan sonra yeni iş alınmaz (diğer işçiler boşuna istek atmasın).
    while (!failed && next < items.length) {
      const i = next++
      try {
        out[i] = await fn(items[i], i)
      } catch (err) {
        failed = true
        throw err
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

/**
 * Bir JSON dosyasını okur. Dosya YOKSA (ENOENT) `fallback` döner; VARSA ama
 * okunamıyor ya da ayrıştırılamıyorsa (merge-conflict işareti, yarım yazım)
 * FIRLATIR. Eskiden ikisi de sessizce `fallback`ti: bozuk önceki yayın "veri yok"
 * sayılıp sağlık kapıları, taşıma ve arşiv sessizce devre dışı kalıyordu.
 * Önceki yayını "0-düşüş kıyası / sağlık kapısı" için okurken kullanılır.
 * @param {string} path
 * @param {*} [fallback=null]
 */
export async function readJsonOr(path, fallback = null) {
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err?.code === 'ENOENT') return fallback
    throw new Error(`${path} okunamadı: ${err?.message || err}`, { cause: err })
  }
  try {
    return JSON.parse(raw)
  } catch (err) {
    throw new Error(
      `${path} bozuk JSON (merge-conflict / yarım yazım?) — dosyayı düzeltin ya da silin: ${err.message}`,
      { cause: err },
    )
  }
}

// Windows'ta antivirüs/indeksleyici tutamağı rename'i geçici olarak düşürür.
const TRANSIENT_RENAME = new Set(['EPERM', 'EBUSY', 'EACCES'])

async function renameWithRetry(from, to, { attempts, retryDelayMs, renameFile }) {
  for (let i = 1; ; i++) {
    try {
      return await renameFile(from, to)
    } catch (err) {
      if (i >= attempts || !TRANSIENT_RENAME.has(err?.code)) throw err
      await sleep(retryDelayMs * i)
    }
  }
}

/**
 * Yarım yazılmış dosya bırakmamak için geçici dosyaya yazıp yeniden adlandırır.
 * Geçici ad koşuya ÖZGÜDÜR (pid + rastgele) — eşzamanlı iki koşu birbirinin yarım
 * dosyasını yerine taşıyamaz. Geçici rename hataları kısa geri çekilmeyle yeniden
 * denenir; son hatada geçici dosya silinir ve hata fırlatılır.
 * @param {string} path
 * @param {*} data
 * @param {{indent?: number, attempts?: number, retryDelayMs?: number, renameFile?: Function}} [opts]
 */
export async function writeJsonAtomic(
  path,
  data,
  { indent = 2, attempts = 5, retryDelayMs = 100, renameFile = rename } = {},
) {
  const tmp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(tmp, JSON.stringify(data, null, indent) + '\n', 'utf8')
  try {
    await renameWithRetry(tmp, path, { attempts, retryDelayMs, renameFile })
  } catch (err) {
    await rm(tmp, { force: true }).catch((cleanupErr) => {
      console.warn(`  (geçici dosya silinemedi: ${tmp} — ${cleanupErr?.message || cleanupErr})`)
    })
    throw err
  }
}

/**
 * Bu modül doğrudan `node <script>` ile mi çalıştırıldı? İki taraf da GERÇEK yola
 * (realpath) indirgenir: Node ESM ana modülünü realpath'ler ama `argv[1]` mantıksal
 * yolu (junction/symlink) korur — eskiden bu fark ana akışı SESSİZCE atlıyordu.
 * Windows'ta yollar büyük/küçük harf duyarsızdır.
 * @param {string|undefined} argvPath  process.argv[1]
 * @param {string} moduleUrl  import.meta.url
 */
export function isEntryModule(
  argvPath,
  moduleUrl,
  { realpath = realpathSync, platform = process.platform } = {},
) {
  if (!argvPath) return false
  const real = (p) => {
    try {
      return realpath(p)
    } catch (err) {
      // Var olmayan yol (ör. uzantısız argv) karşılaştırmada mantıksal yoluyla kalır.
      if (err?.code === 'ENOENT') return p
      throw err
    }
  }
  const norm = (p) => (platform === 'win32' ? p.toLowerCase() : p)
  return norm(real(resolve(argvPath))) === norm(real(fileURLToPath(moduleUrl)))
}
