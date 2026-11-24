/**
 * Web fontu stil sayfasını HİÇBİR motorda render-BLOKLAMADAN uygular.
 *
 * index.html yalnız `<link rel="preload" as="style">` taşır (erken, yüksek
 * öncelikli indirme; render'ı bloklamaz). Eskiden yanında düz bir
 * `rel="stylesheet"` vardı → Google Fonts isteği asılı kalırsa ilk boyama 6–10 s
 * gecikiyordu. Satır içi `onload` handler'ı CSP (`script-src 'self'`) altında
 * çalışmaz; bu yüzden modül, preload ile AYNI URL'e bir stylesheet bağlar (yanıt
 * preload önbelleğinden gelir → tek istek). JS kapalıysa <noscript> yedeği devrededir.
 *
 * Bağlantı `media="print"` ile eklenir, yüklenince `all`a geçer (dinleyici JS'ten
 * bağlanır → CSP-uyumlu). Neden: script-eklenmiş `<head>` stil sayfası Chromium'da
 * render-bloklamaz ama WebKit ilk boyamayı onu da bekleyerek erteliyor. Ölçüm
 * (Playwright WebKit, font CSS'i 8 s geciktirilmiş): ilk kare 8085 ms, FCP 8203 ms;
 * bu ortamın asılı TLS'inde ilk kare 19.4 s. Eşleşmeyen medya hiçbir motorda boyamayı
 * bekletmez (FCP ~150 ms); font, yanıt gelince `display=swap` ile takas edilir.
 *
 * Takas METNİ YENİDEN KIRAR (Pixel 7: üstteki bölümler +66 px) → konuma bağlı kod
 * (çapa inişi, page-scroll.js) takası beklemelidir. `document.fonts.ready` YETMEZ:
 * stil sayfası henüz inmemişken yüzler kümede yoktur, söz hemen çözülür (ölçüm: ready
 * 174 ms, CSS 636 ms, yüzler 732 ms). Bu yüzden bağlantı durumunu `data-font-state`te
 * taşır (pending → applied | failed) ve webFontsSettled / onWebFontsChange sunar.
 */
const PRELOAD_SELECTOR = 'link[rel="preload"][as="style"][data-font-css]'
/** Yüklenene dek ekranda eşleşmeyen medya → render-bloklamaz; yüklenince uygulanır. */
const PENDING_MEDIA = 'print'
const APPLIED_MEDIA = 'all'
/** Script-eklenen bağlantının durumu: 'pending' | 'applied' | 'failed'. */
export const FONT_STATE_ATTR = 'data-font-state'
const PENDING_LINK = `link[${FONT_STATE_ATTR}="pending"]`
/** Yüz yükleme olayları (FontFaceSet); takas yerleşimi bunlardan sonra gelir. */
const FACE_EVENTS = ['loadingdone', 'loadingerror']

/**
 * @param {Document} [doc]
 * @returns {HTMLLinkElement|null} eklenen stylesheet (zaten varsa/preload yoksa null)
 */
export function applyFontStylesheet(doc = globalThis.document) {
  if (!doc?.querySelector) return null
  const preload = doc.querySelector(PRELOAD_SELECTOR)
  const href = preload?.getAttribute('href')
  if (!href) return null
  const existing = [...doc.querySelectorAll('link[rel="stylesheet"]')].some(
    (l) => l.getAttribute('href') === href,
  )
  if (existing) return null
  const link = doc.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  link.media = PENDING_MEDIA
  link.setAttribute(FONT_STATE_ATTR, 'pending')
  const settle = (e) => {
    // Hata olayında medya 'print' kalır: düşen font CSS'i ekranda zaten etkisizdir
    // (yedek yazı yığını), baskıda da boş kural kümesidir.
    if (e.type === 'load') link.media = APPLIED_MEDIA
    link.setAttribute(FONT_STATE_ATTR, e.type === 'load' ? 'applied' : 'failed')
  }
  link.addEventListener('load', settle, { once: true })
  link.addEventListener('error', settle, { once: true })
  doc.head.appendChild(link)
  return link
}

/** Kümedeki yüzler (FontFaceSet yinelenebilir değilse boş). */
const facesOf = (doc) => {
  const set = doc?.fonts
  return set && typeof set[Symbol.iterator] === 'function' ? [...set] : []
}

/**
 * Web fontu takası bitti mi? Stil sayfası sonuçlandı (yüklendi/düştü) VE hiçbir yüz
 * inmekte değil. Yüz durumuna bakılır, `document.fonts.status`a DEĞİL: WebKit'te
 * yüzlerin bir kısmı 'error' ile bitince küme durumu sonsuza dek 'loading' kalıyor.
 * Stil sayfası yeni uygulanmışken yüzler bir sonraki yerleşimde inmeye başlar — çağıran
 * bir yerleşim sessizliği de beklemelidir (useInitialHashScroll).
 * @param {Document} [doc]
 * @returns {boolean}
 */
export function webFontsSettled(doc = globalThis.document) {
  if (!doc?.querySelector) return true
  if (doc.querySelector(PENDING_LINK)) return false
  return !facesOf(doc).some((face) => face.status === 'loading')
}

/**
 * Font durumu değişince (`pending` bağlantı sonuçlandı, bir yüz grubu indi/düştü)
 * `listener`ı çağırır. Söküm işlevi döner.
 * @param {() => void} listener
 * @param {Document} [doc]
 * @returns {() => void}
 */
export function onWebFontsChange(listener, doc = globalThis.document) {
  const links = doc?.querySelectorAll ? [...doc.querySelectorAll(PENDING_LINK)] : []
  const set = doc?.fonts
  for (const link of links) {
    link.addEventListener('load', listener)
    link.addEventListener('error', listener)
  }
  for (const type of FACE_EVENTS) set?.addEventListener?.(type, listener)
  return () => {
    for (const link of links) {
      link.removeEventListener('load', listener)
      link.removeEventListener('error', listener)
    }
    for (const type of FACE_EVENTS) set?.removeEventListener?.(type, listener)
  }
}
