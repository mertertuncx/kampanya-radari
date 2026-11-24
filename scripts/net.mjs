/**
 * Ağ G/Ç'si — liste/detay sayfası çekme, headless render, PDF metni.
 *
 * fetch-campaigns.mjs'ten ayrıldı (orkestratör 750+ satıra dayanmıştı). Bütün
 * çağrılar zaman aşımlıdır — süre gövde okuması dahil işler; hiçbir yanıt sınırsız
 * belleğe okunmaz; okunmayan gövde (HTTP hatası, beyan edilen boyut tavanı aşıyor)
 * kapatılır.
 */

export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0 Safari/537.36 KampanyaRadari/0.1'
const TIMEOUT_MS = 20_000
const RENDER_TIMEOUT_MS = 45_000
const RENDER_SETTLE_MS = 2_000
const PDF_TIMEOUT_MS = 30_000
export const MAX_PDF_BYTES = 10 * 1024 * 1024 // dev/bozuk PDF belleği şişirmesin
// Liste/detay HTML'i ve JSON-API yanıtları (Paraf "tüm kampanyalar" JSON'u dahil)
// birkaç MB'dir; bunun çok üstü ele geçirilmiş/yanlış yönlenmiş kaynak demektir.
export const MAX_HTML_BYTES = 24 * 1024 * 1024

// — Paylaşılan tarayıcı (yalnızca gerekince başlatılır) —
let browser = null
async function getBrowser() {
  if (!browser) {
    const { chromium } = await import('@playwright/test')
    browser = await chromium.launch()
  }
  return browser
}

/** Tarayıcıyı kapatır (varsa). Hata yutulmaz, çağırana döner. */
export async function closeBrowser() {
  if (!browser) return
  const b = browser
  browser = null
  await b.close()
}

/**
 * Bot korumalı sayfayı headless Chromium ile render eder. HTTP durumunu
 * DENETLER — 403/captcha sayfası "tarandı" sayılıp boş liste yayınlanmasın.
 */
export async function renderHtml(url) {
  const b = await getBrowser()
  const page = await b.newPage({ userAgent: UA, locale: 'tr-TR' })
  try {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: RENDER_TIMEOUT_MS })
    const status = res?.status() ?? 0
    if (status && (status < 200 || status >= 400)) throw new Error(`HTTP ${status} (render)`)
    await page.waitForTimeout(RENDER_SETTLE_MS)
    // Boyut TARAYICIDA ölçülür (yalnız bir sayı Node'a geçer); tavanı aşan DOM
    // hiç serileştirilip Node belleğine taşınmaz.
    const chars = await page.evaluate(() => document.documentElement?.outerHTML.length ?? 0)
    assertHtmlSize(chars, url)
    return await page.content()
  } finally {
    await page.close()
  }
}

/** HTML/JSON boyut tavanı (karakter ≈ bayt alt sınırı). Aşılırsa throw — çağıran
 *  kaynağı "taranamadı" sayar (sağlık kapısı) ya da önceki zenginleştirmeyi taşır. */
function assertHtmlSize(size, url) {
  if (size > MAX_HTML_BYTES) {
    throw new Error(`yanıt boyut sınırı aşıldı (${MAX_HTML_BYTES / 1024 / 1024} MB): ${url}`)
  }
}

/**
 * Zaman aşımlı fetch + gövde okuma. Süre başlıklar gelince DURMAZ: `read(res)`
 * gövdeyi tüketene kadar işler (eskiden zamanlayıcı başlıkta temizleniyor, yavaş
 * damlatan sunucu gövde okumasını — dolayısıyla boru hattını — süresiz asıyordu).
 * Süre dolunca istek + akış AbortController ile kesilir.
 * @template T
 * @param {(res: Response) => Promise<T>} read  gövdeyi tüketen işlev
 * @returns {Promise<T>}
 */
async function fetchWithin(url, init, ms, read) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error(`zaman aşımı (${ms} ms): ${url}`)), ms)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, redirect: 'follow' })
    return await read(res)
  } finally {
    clearTimeout(timer)
  }
}

/** Okunmayacak gövdeyi kapatır (soket açık kalmasın); kapatılamazsa nedeni döner. */
async function discardBody(res) {
  try {
    await res.body?.cancel()
    return ''
  } catch (err) {
    return ` (gövde kapatılamadı: ${err?.message || err})`
  }
}

/** HTTP hatasında gövde kapatılıp atılacak hata. */
async function httpError(res, label = 'HTTP') {
  return new Error(`${label} ${res.status}${await discardBody(res)}`)
}

// `accept` opsiyonel: JSON-API kaynakları (ör. Paraf/QNB kampanya endpoint'leri)
// için `application/json` geçilir; bazı .NET Web API'leri text/html'e 406 döner.
// `timeoutMs` yalnız testler için (varsayılan TIMEOUT_MS; istek + gövde birlikte).
export async function fetchHtml(url, accept = 'text/html,application/xhtml+xml', { timeoutMs = TIMEOUT_MS } = {}) {
  const headers = { 'user-agent': UA, accept, 'accept-language': 'tr-TR,tr;q=0.9' }
  // res.text() gövdeyi SINIRSIZ okurdu; akışla tavanlı okunur (res.text() ile aynı:
  // UTF-8 çözümü, BOM atlanır).
  const buf = await fetchWithin(url, { headers }, timeoutMs, async (res) => {
    if (!res.ok) throw await httpError(res)
    return readCapped(res, MAX_HTML_BYTES)
  })
  if (!buf) throw new Error(`yanıt boyut sınırı aşıldı (${MAX_HTML_BYTES / 1024 / 1024} MB): ${url}`)
  return new TextDecoder('utf-8').decode(buf)
}

/**
 * Yanıt gövdesini `max` bayta kadar akışla okur; aşılırsa okumayı keser ve
 * null döner (content-length yalan/eksik olsa da tavan gerçekten uygulanır).
 * Beyan edilen boyut tavanı aşıyorsa gövde hiç okunmadan KAPATILIR.
 */
export async function readCapped(res, max) {
  const declared = Number(res.headers.get('content-length') || 0)
  if (declared > max) {
    await res.body?.cancel()
    return null
  }
  if (!res.body) return Buffer.from(await res.arrayBuffer())
  const reader = res.body.getReader()
  const chunks = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)))
}

/**
 * PDF'i indirip metnini döndürür. Başarısızlıkta null + `onWarn(mesaj)` —
 * sessiz yutma yok; çağıran zenginleştirme hatası olarak raporlar.
 */
export async function pdfText(url, onWarn = () => {}, { timeoutMs = PDF_TIMEOUT_MS } = {}) {
  try {
    const { buf, httpWarn } = await fetchWithin(url, { headers: { 'user-agent': UA } }, timeoutMs, async (res) =>
      res.ok ? { buf: await readCapped(res, MAX_PDF_BYTES) } : { httpWarn: (await httpError(res, 'pdf HTTP')).message },
    )
    if (httpWarn) {
      onWarn(httpWarn)
      return null
    }
    if (!buf) {
      onWarn(`pdf boyut sınırı aşıldı (${MAX_PDF_BYTES / 1e6} MB)`)
      return null
    }
    const { PDFParse } = await import('pdf-parse')
    const parser = new PDFParse({ data: buf })
    try {
      const out = await parser.getText()
      return (out?.text || '').replace(/\s+/g, ' ').trim() || null
    } finally {
      await parser.destroy?.()
    }
  } catch (err) {
    onWarn(`pdf okunamadı: ${err?.message || err}`)
    return null
  }
}
