import { describe, it, expect, vi, afterEach } from 'vitest'

const REPORT = '../src/components/report/PrintReport.jsx'
const LOADER = '../src/components/report/print-loader.js'

describe('print-loader — chunk yükleme durumu dürüstçe yayınlanır', () => {
  afterEach(() => {
    vi.doUnmock(REPORT)
    vi.resetModules()
  })

  it('records a failed chunk load and notifies subscribers so the UI can ask for a reload', async () => {
    vi.resetModules()
    vi.doMock(REPORT, () => {
      throw new Error('Failed to fetch dynamically imported module')
    })
    const loader = await import(LOADER)
    const seen = []
    const unsubscribe = loader.subscribeLoadState(() => seen.push(loader.printReportLoadFailures()))

    expect(loader.printReportLoadFailures()).toBe(0)
    await expect(loader.loadPrintReport()).rejects.toThrow()
    expect(loader.printReportLoadFailures()).toBe(1)
    expect(loader.loadedPrintReport()).toBeNull()
    expect(seen).toEqual([1])
    unsubscribe()
  })

  it('resolves the component and reports no failure on a good load', async () => {
    vi.resetModules()
    const Report = () => null
    vi.doMock(REPORT, () => ({ default: Report }))
    const loader = await import(LOADER)
    await expect(loader.loadPrintReport()).resolves.toBe(Report)
    expect(loader.loadedPrintReport()).toBe(Report)
    expect(loader.printReportLoadFailures()).toBe(0)
  })

  it('shares one in-flight request between concurrent callers', async () => {
    vi.resetModules()
    vi.doMock(REPORT, () => ({ default: () => null }))
    const loader = await import(LOADER)
    expect(loader.loadPrintReport()).toBe(loader.loadPrintReport())
  })

  it('does not cache a failed load: the next call retries and clears the failure on success', async () => {
    // Regresyon: rejected söz önbellekte kalırsa "PDF rapor" ağ dönünce de sessiz kalıyordu.
    vi.resetModules()
    const Report = () => null
    let attempts = 0
    vi.doMock(REPORT, () => {
      attempts += 1
      if (attempts === 1) throw new Error('Unable to preload CSS for /assets/PrintReport.css')
      return { default: Report }
    })
    const loader = await import(LOADER)

    const first = loader.loadPrintReport()
    await expect(first).rejects.toThrow()
    expect(loader.printReportLoadFailures()).toBe(1)

    const second = loader.loadPrintReport()
    expect(second).not.toBe(first)
    await expect(second).resolves.toBe(Report)
    expect(attempts).toBe(2)
    expect(loader.printReportLoadFailures()).toBe(0)
    expect(loader.loadedPrintReport()).toBe(Report)
  })

  it('counts every consecutive failure so a dismissed alert can reappear', async () => {
    vi.resetModules()
    vi.doMock(REPORT, () => {
      throw new Error('Failed to fetch dynamically imported module')
    })
    const loader = await import(LOADER)
    await expect(loader.loadPrintReport()).rejects.toThrow()
    await expect(loader.loadPrintReport()).rejects.toThrow()
    expect(loader.printReportLoadFailures()).toBe(2)
  })
})

describe('print-loader — derlenmiş kaynakta hata işleyicisi import() ifadesine zincirlenmez', () => {
  it('keeps .then off the import() call expression (Vite moves it inside __vitePreload)', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync(new URL('../src/components/report/print-loader.js', import.meta.url), 'utf8')
    const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    expect(code).toMatch(/import\('\.\/PrintReport\.jsx'\)/)
    expect(code).not.toMatch(/import\('\.\/PrintReport\.jsx'\)\s*\.\s*(then|catch|finally)\b/)
  })
})
