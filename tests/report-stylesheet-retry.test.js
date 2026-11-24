import { describe, it, expect, vi, beforeEach } from 'vitest'

const MOD = '../src/components/report/stylesheet-retry.js'

/** Minik sahte DOM: yalnız stylesheet link'leri (EventTarget) + querySelectorAll. */
function fakeDoc() {
  const doc = {
    links: [],
    querySelectorAll: () => [...doc.links],
    add(link) {
      doc.links = [...doc.links, link]
      return link
    },
  }
  return doc
}

class FakeLink extends EventTarget {
  constructor(doc, href) {
    super()
    this.doc = doc
    this.rel = 'stylesheet'
    this.href = href
  }
  cloneNode() {
    return new FakeLink(this.doc, this.href)
  }
  replaceWith(next) {
    this.doc.links = this.doc.links.map((l) => (l === this ? next : l))
  }
  fire(type) {
    this.dispatchEvent(new Event(type))
  }
}

let mod
beforeEach(async () => {
  vi.resetModules()
  mod = await import(MOD)
})

describe('stylesheet-retry — düşen CSS bağımlılığı yeniden denemede yeniden istenir', () => {
  it('returns run() result and watches only stylesheets added during the call', () => {
    const doc = fakeDoc()
    const existing = doc.add(new FakeLink(doc, '/assets/index.css'))
    let added
    const result = mod.trackNewStylesheets(doc, () => {
      added = doc.add(new FakeLink(doc, '/assets/PrintReport.css'))
      return 'chunk-promise'
    })
    expect(result).toBe('chunk-promise')
    existing.fire('error') // izlenmiyor
    expect(mod.failedStylesheetCount()).toBe(0)
    added.fire('error')
    expect(mod.failedStylesheetCount()).toBe(1)
  })

  it('replaces a failed stylesheet with a fresh copy and resolves once it loads', async () => {
    const doc = fakeDoc()
    let failedLink
    mod.trackNewStylesheets(doc, () => {
      failedLink = doc.add(new FakeLink(doc, '/assets/PrintReport.css'))
    })
    failedLink.fire('error')

    const healing = mod.retryFailedStylesheets()
    const [fresh] = doc.links
    expect(fresh).not.toBe(failedLink)
    expect(fresh.href).toBe('/assets/PrintReport.css')
    fresh.fire('load')
    await expect(healing).resolves.toBeUndefined()
    expect(mod.failedStylesheetCount()).toBe(0)
  })

  it('rejects when the stylesheet fails again and keeps it queued for the next retry', async () => {
    const doc = fakeDoc()
    let link
    mod.trackNewStylesheets(doc, () => {
      link = doc.add(new FakeLink(doc, '/assets/PrintReport.css'))
    })
    link.fire('error')

    const first = mod.retryFailedStylesheets()
    doc.links[0].fire('error')
    await expect(first).rejects.toThrow(/PrintReport\.css/)
    expect(mod.failedStylesheetCount()).toBe(1)

    const second = mod.retryFailedStylesheets()
    doc.links[0].fire('load')
    await expect(second).resolves.toBeUndefined()
    expect(mod.failedStylesheetCount()).toBe(0)
  })

  it('resolves immediately when nothing failed, and just runs without a document', async () => {
    await expect(mod.retryFailedStylesheets()).resolves.toBeUndefined()
    expect(mod.trackNewStylesheets(undefined, () => 42)).toBe(42)
  })
})
