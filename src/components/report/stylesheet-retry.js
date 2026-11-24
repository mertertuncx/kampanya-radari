/**
 * Dinamik import'un CSS bağımlılığı için yeniden deneme.
 *
 * Vite'ın ön-yükleme yardımcısı (__vitePreload) chunk'ın CSS'ini bir
 * `<link rel="stylesheet">` olarak ekler ve adresi KALICI olarak "istendi" diye
 * işaretler. CSS isteği bir kez düşerse (çevrimdışı an, iptal edilen istek)
 * yardımcı sonraki import'ta o link'i yeniden EKLEMEZ: modül inse bile rapor
 * stilsiz basılırdı. Burada import çağrısı sırasında eklenen stylesheet
 * link'leri izlenir; yüklenemeyenler yeniden denemede taze bir kopyayla
 * değiştirilir ve yüklenmeleri beklenir (yine düşerse söz reddedilir).
 *
 * Not: başarısız link'in `sheet` alanı Chromium'da boş bir CSSStyleSheet de
 * olabilir → hata tespiti `error` olayıyla yapılır, `sheet === null` ile değil.
 */

const SHEET_SELECTOR = 'link[rel="stylesheet"]'

/** Yüklenemediği görülen (henüz onarılmamış) stylesheet link'leri. */
const failed = new Set()

function markFailedOnError(link) {
  link.addEventListener('error', () => failed.add(link), { once: true })
}

/**
 * `run()`'ı çalıştırır; çağrı sırasında belgeye EKLENEN stylesheet link'lerini
 * hata için izler ve `run()`'ın dönüşünü aynen döndürür. Belge yoksa (SSR/test)
 * yalnız `run()` çağrılır.
 * @template T
 * @param {Document|null|undefined} doc
 * @param {() => T} run
 * @returns {T}
 */
export function trackNewStylesheets(doc, run) {
  if (!doc?.querySelectorAll) return run()
  const before = new Set(doc.querySelectorAll(SHEET_SELECTOR))
  const result = run()
  ;[...doc.querySelectorAll(SHEET_SELECTOR)]
    .filter((link) => !before.has(link))
    .forEach(markFailedOnError)
  return result
}

/** Düşen link'i taze bir kopyayla değiştirir; kopya yüklenince çözülür. */
function reloadStylesheet(link) {
  return new Promise((resolve, reject) => {
    const fresh = link.cloneNode(false)
    fresh.addEventListener('load', () => resolve(), { once: true })
    fresh.addEventListener(
      'error',
      () => {
        failed.add(fresh)
        reject(new Error(`Stil dosyası yüklenemedi: ${fresh.href}`))
      },
      { once: true },
    )
    failed.delete(link)
    link.replaceWith(fresh)
  })
}

/**
 * Daha önce yüklenemeyen tüm stylesheet'leri yeniden yükler. Düşen yoksa hemen
 * çözülür; biri yine yüklenemezse reddedilir (ve sonraki deneme için izlenir).
 * @returns {Promise<void>}
 */
export function retryFailedStylesheets() {
  return Promise.all([...failed].map(reloadStylesheet)).then(() => undefined)
}

/** İzlenen, yüklenemeyen stylesheet sayısı (test/teşhis için). */
export function failedStylesheetCount() {
  return failed.size
}
