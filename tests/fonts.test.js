import { describe, it, expect } from 'vitest'
import { FONT_STATE_ATTR, applyFontStylesheet, onWebFontsChange, webFontsSettled } from '../src/lib/fonts.js'

const HREF = 'https://fonts.googleapis.com/css2?family=Inter&display=swap'

/** Script-eklenen link: olay dinleyicileri kaydedilir, `dispatch` ile ateşlenir. */
function fakeLink() {
  let handlers = []
  const attrs = {}
  return {
    rel: '',
    href: '',
    media: '',
    get handlers() {
      return handlers
    },
    attrs,
    getAttribute: (k) => attrs[k],
    setAttribute: (k, v) => {
      attrs[k] = String(v)
    },
    addEventListener: (type, fn, opts) => {
      handlers = [...handlers, { type, fn, opts }]
    },
    removeEventListener: (type, fn) => {
      handlers = handlers.filter((h) => !(h.type === type && h.fn === fn))
    },
    dispatch(type) {
      // Tek seferlik dinleyiciler ateşlenince düşer (tarayıcı gibi).
      const due = handlers.filter((h) => h.type === type)
      handlers = handlers.filter((h) => h.type !== type || !h.opts?.once)
      due.forEach((h) => h.fn({ type }))
    },
  }
}

/** Sahte FontFaceSet: yinelenebilir yüzler + olay dinleyicileri. */
function fakeFontSet(faces = []) {
  const listeners = []
  return {
    faces,
    listeners,
    [Symbol.iterator]: () => faces[Symbol.iterator](),
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    removeEventListener: (type, fn) => {
      const i = listeners.findIndex((l) => l.type === type && l.fn === fn)
      if (i >= 0) listeners.splice(i, 1)
    },
    dispatch: (type) => listeners.filter((l) => l.type === type).forEach((l) => l.fn({ type })),
  }
}

/** Minimal sahte document: yalnız modülün kullandığı yüzey (+ durum özniteliği seçicisi). */
function fakeDoc({ preload = true, stylesheet = false, faces = [] } = {}) {
  const links = []
  const mk = (rel, href, extra = {}) => ({ rel, href, getAttribute: (k) => (k === 'href' ? href : extra[k]), ...extra })
  if (preload) links.push(mk('preload', HREF, { as: 'style' }))
  if (stylesheet) links.push(mk('stylesheet', HREF))
  const pending = () => links.filter((l) => l.attrs?.[FONT_STATE_ATTR] === 'pending')
  return {
    links,
    fonts: fakeFontSet(faces),
    querySelector: (sel) => {
      if (sel.includes(FONT_STATE_ATTR)) return pending()[0] ?? null
      return sel.includes('preload') ? links.find((l) => l.rel === 'preload') ?? null : null
    },
    querySelectorAll: (sel) => (sel.includes(FONT_STATE_ATTR) ? pending() : links.filter((l) => l.rel === 'stylesheet')),
    createElement: fakeLink,
    head: { appendChild: (el) => links.push(el) },
  }
}

describe('applyFontStylesheet — render-bloklamayan font CSS', () => {
  it('preload URL\'i ile script-eklenmiş stylesheet bağlar', () => {
    const doc = fakeDoc()
    const link = applyFontStylesheet(doc)
    expect(link).toMatchObject({ rel: 'stylesheet', href: HREF })
    expect(doc.links).toContain(link)
  })

  // WebKit script-eklenmiş <head> stil sayfasını da ilk boyamada bekliyordu (font CSS'i
  // 8 s geciktirilince FCP 8203 ms). Eşleşmeyen medya hiçbir motorda bloklamaz.
  it('yüklenene dek media="print" (ekranda eşleşmez → ilk boyamayı bekletmez)', () => {
    const link = applyFontStylesheet(fakeDoc())
    expect(link.media).toBe('print')
  })

  it('load olayında media="all"a geçer; dinleyici JS\'ten ve tek seferlik (CSP-uyumlu, satır içi onload yok)', () => {
    const link = applyFontStylesheet(fakeDoc())
    const loads = link.handlers.filter((h) => h.type === 'load')
    expect(loads).toHaveLength(1)
    expect(loads[0].opts).toMatchObject({ once: true })
    link.dispatch('load')
    expect(link.media).toBe('all')
  })

  it('yükleme düşerse (error) medya "print" kalır — ekranda etkisiz, hata yağmuru yok', () => {
    const link = applyFontStylesheet(fakeDoc())
    link.dispatch('error')
    expect(link.media).toBe('print')
  })

  it('aynı stylesheet zaten varsa ikinci kez eklemez', () => {
    expect(applyFontStylesheet(fakeDoc({ stylesheet: true }))).toBeNull()
  })

  it('preload yoksa / document yoksa sessizce null', () => {
    expect(applyFontStylesheet(fakeDoc({ preload: false }))).toBeNull()
    expect(applyFontStylesheet(undefined)).toBeNull()
  })
})

// Takas metni yeniden kırar (Pixel 7: üstteki bölümler +66 px) → çapa inişi takası
// beklemeli. document.fonts.ready YETMEZ: ölçüm (font CSS'i 600 ms gecikmeli) ready 174 ms,
// stil sayfası 636, yüzler 732 ms — ready, stil sayfası daha yokken çözülüyordu.
describe('web fontu durumu — stil sayfası + yüzler (webFontsSettled / onWebFontsChange)', () => {
  it('bağlantı durumunu taşır: pending → load: applied / error: failed', () => {
    const ok = applyFontStylesheet(fakeDoc())
    expect(ok.attrs[FONT_STATE_ATTR]).toBe('pending')
    ok.dispatch('load')
    expect(ok.attrs[FONT_STATE_ATTR]).toBe('applied')
    const failed = applyFontStylesheet(fakeDoc())
    failed.dispatch('error')
    expect(failed.attrs[FONT_STATE_ATTR]).toBe('failed')
  })

  it('stil sayfası beklenirken oturmamış (kümede henüz yüz yokken de)', () => {
    const doc = fakeDoc()
    applyFontStylesheet(doc)
    expect(webFontsSettled(doc)).toBe(false)
  })

  it('stil sayfası uygulandı ama bir yüz iniyor → oturmamış; inince oturmuş', () => {
    const face = { status: 'loading' }
    const doc = fakeDoc({ faces: [{ status: 'loaded' }, face] })
    applyFontStylesheet(doc).dispatch('load')
    expect(webFontsSettled(doc)).toBe(false)
    face.status = 'loaded'
    expect(webFontsSettled(doc)).toBe(true)
  })

  it('düşen stil sayfası ve hatalı yüzler oturmuş sayılır (WebKit: küme durumu "loading" kalsa da)', () => {
    const doc = fakeDoc({ faces: [{ status: 'error' }, { status: 'unloaded' }] })
    applyFontStylesheet(doc).dispatch('error')
    expect(webFontsSettled(doc)).toBe(true)
  })

  it('document yoksa oturmuş (bekletmez)', () => {
    expect(webFontsSettled(undefined)).toBe(true)
  })

  it('onWebFontsChange: bekleyen bağlantının sonucu ve yüz grubu olayları dinleyiciyi çağırır; söküm hepsini kaldırır', () => {
    const doc = fakeDoc()
    const link = applyFontStylesheet(doc)
    const calls = []
    const stop = onWebFontsChange(() => calls.push(link.attrs[FONT_STATE_ATTR]), doc)
    link.dispatch('load')
    doc.fonts.dispatch('loadingdone')
    doc.fonts.dispatch('loadingerror')
    // Uygulamanın kendi dinleyicisi (media → all) ÖNCE koşar: durum zaten 'applied'.
    expect(calls).toEqual(['applied', 'applied', 'applied'])
    stop()
    doc.fonts.dispatch('loadingdone')
    link.dispatch('error')
    expect(calls).toHaveLength(3)
    expect(doc.fonts.listeners).toHaveLength(0)
  })

  it('onWebFontsChange: sonuçlanmış bağlantıya bağlanmaz (yalnız yüz olayları)', () => {
    const doc = fakeDoc()
    const link = applyFontStylesheet(doc)
    link.dispatch('load')
    const before = link.handlers.length
    const stop = onWebFontsChange(() => {}, doc)
    expect(link.handlers).toHaveLength(before)
    expect(doc.fonts.listeners.map((l) => l.type)).toEqual(['loadingdone', 'loadingerror'])
    stop()
  })
})
