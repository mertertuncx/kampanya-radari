import { test, expect } from '@playwright/test'

// Alttaki sabit "PDF raporu yüklenemedi" uyarısı (data-bottom-overlay) ve klavye
// odağı (MotionProvider bottomOverlayRef + print-pending.css belge sonu payı).
// Sözleşmeler:
//  1. Uyarı belirdiğinde ZATEN odakta olan öğe (Enter'a basılan "PDF rapor")
//     uyarının arkasında kalmaz — focusin ateşlenmese de (WCAG 2.4.11).
//  2. Uyarı açıkken belge sonuna ölçülen örtü + nefes kadar kaydırma payı eklenir
//     (en alttaki odak da uyarının üstüne alınabilir); Kapat'la kalkar. Sabit grain
//     katmanı (body::after) bundan etkilenmez.
//  3. Fare tıklaması (:focus-visible değil) sayfayı kaydırmaz.

const REPORT_ASSETS = /\/assets\/PrintReport-[^/]*\.(css|js)$/
const FOCUS_GAP_PX = 16 // motion/sticky-chrome.js FOCUS_GAP_PX
const ROUNDING_PX = 2
/** Uyarı en az bu kadar örter (masaüstünde ~72px kutu + 16px alt boşluk). */
const ALERT_MIN_COVER_PX = 88
const ALERT = '.print-alert[role="alert"]'
/** Yerleşim yoklamalarının üst sınırı (yükte geç inen 3B/sosyal bölümler). */
const LAYOUT_POLL_TIMEOUT_MS = 15_000

async function stubPrintAndFailReport(page) {
  await page.addInitScript(() => {
    window.__printCalls = 0
    window.print = () => {
      window.__printCalls += 1
      window.dispatchEvent(new Event('beforeprint'))
    }
  })
  await page.route(REPORT_ASSETS, (route) => route.abort('internetdisconnected'))
}

/** İki kare + kısa bekleme: rAF'teki odak düzeltmesi koşmuş olur. */
async function settle(page) {
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))),
  )
}

/** Sıralı odak gezintisini `selector`'ün hemen önünden başlatır (kaydırmadan). */
async function startTabBefore(page, selector) {
  await page.evaluate((sel) => {
    const s = document.createElement('span')
    s.tabIndex = -1
    document.querySelector(sel).before(s)
    s.focus({ preventScroll: true })
    s.remove()
  }, selector)
}

/** Odaklı öğe ile uyarının geometrisi + odak merkezine ne çiziliyor. */
const focusVsAlert = (page) =>
  page.evaluate((alertSel) => {
    const el = document.activeElement
    const r = el.getBoundingClientRect()
    const a = document.querySelector(alertSel).getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return {
      focusVisible: el.matches(':focus-visible'),
      top: r.top,
      bottom: r.bottom,
      alertTop: a.top,
      centerIsFocus: el.contains(hit),
    }
  }, ALERT)

/**
 * Araç çubuğunu görünümün dibine (henüz yapışmamış) kaydırır: düğme, uyarının
 * çıkacağı şeridin [dip − ALERT_MIN_COVER_PX, dip − FOCUS_GAP_PX] tam içinde durur.
 */
async function placeInAlertStrip(btn) {
  await expect
    .poll(() =>
      btn.evaluate(async (b, [gap, cover]) => {
        const target = window.scrollY + b.getBoundingClientRect().bottom - window.innerHeight + gap + 4
        window.scrollTo({ top: target, behavior: 'instant' })
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const r = b.getBoundingClientRect()
        return window.innerHeight - r.bottom > gap && window.innerHeight - r.top < cover
      }, [FOCUS_GAP_PX, ALERT_MIN_COVER_PX]),
      // Varsayılan 5 s: yükte geç yerleşen bölümler düğmeyi kaydırmayı sürdürürken
      // (iki karelik deneme ~1 s) doluyordu (3/20).
      { timeout: LAYOUT_POLL_TIMEOUT_MS },
    )
    .toBe(true)
}

/** Ctrl+P yolu (odak yerinden oynamaz): yükleme düşene dek baskıyı yeniden dener. */
async function openAlertViaPrint(page) {
  const alert = page.locator(ALERT)
  await expect
    .poll(
      async () => {
        await page.evaluate(() => {
          window.dispatchEvent(new Event('beforeprint'))
          window.dispatchEvent(new Event('afterprint'))
        })
        return alert.isVisible()
      },
      { timeout: 15_000 },
    )
    .toBe(true)
}

/** Giriş animasyonu (translateY) bitsin: ölçüler yerleşmiş kutudan okunur. */
async function alertSettled(page) {
  const alert = page.locator(ALERT)
  await expect(alert).toBeVisible()
  await alert.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  await settle(page)
  return alert
}

async function expectClearOfAlert(page) {
  await alertSettled(page)
  const m = await focusVsAlert(page)
  expect(m.focusVisible).toBe(true)
  expect(m.centerIsFocus).toBe(true)
  expect(m.bottom).toBeLessThanOrEqual(m.alertTop - FOCUS_GAP_PX + ROUNDING_PX)
  expect(m.top).toBeGreaterThanOrEqual(0)
}

/**
 * Geç yüklenen bölümler (3D kozmos, sosyal görseller) araç çubuğunu kaydırmayı
 * bitirsin: ölçüler oturmuş sayfada alınır (paralel koşuda chunk'lar geç iner).
 */
async function waitForStableLayout(page) {
  let last = ''
  let streak = 0
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => {
          const tb = document.getElementById('filtreler')
          const root = document.getElementById('root')
          return `${Math.round(tb.getBoundingClientRect().top + window.scrollY)}|${root.offsetHeight}`
        })
        streak = now === last ? streak + 1 : 0
        last = now
        return streak >= 2
      },
      { intervals: [250], timeout: 15_000 },
    )
    .toBe(true)
}

test.describe('Alttaki PDF uyarısı klavye odağını örtmez', () => {
  // Yükte (SwiftShader, 6 işçi) goto + yerleşimin oturması tek başına 30 s'yi aşabiliyordu
  // (beforeEach'te, 1/12). Bütçe 3×; ölçülen sözleşme aynı.
  test.slow()
  test.beforeEach(async ({ page }) => {
    await stubPrintAndFailReport(page)
    await page.goto('/')
    await waitForStableLayout(page)
  })

  test('Enter ile açılan uyarı, odakta kalan "PDF rapor" düğmesini örtmez', async ({ page }) => {
    const btn = page.locator('.toolbar__export')
    await placeInAlertStrip(btn)
    await startTabBefore(page, '.toolbar__export')
    await page.keyboard.press('Tab')
    await settle(page)
    await expect(btn).toBeFocused()
    // Ön koşul: odaktaki düğme tümüyle uyarının kaplayacağı şeritte (eski kodda tümüyle
    // örtülürdü). Geç yerleşim kaymasına karşı yeniden yerleştirilir (kaydırma focusin
    // ateşlemez, odak düğmede kalır).
    await placeInAlertStrip(btn)

    await page.keyboard.press('Enter')
    await expect(page.locator(ALERT)).toBeVisible()
    await expect(btn).toBeFocused()
    await expectClearOfAlert(page)
  })

  test('belgenin en sonundaki odak, Ctrl+P ile açılan uyarının üstüne alınır', async ({ page }) => {
    // En kötü durum: belge sonunda odaklanabilir öğe (bugünkü son durak altbilgiden
    // yüzlerce px yukarıda). Pay olmadan kaydırılacak yer kalmaz.
    await page.evaluate(() => {
      const b = document.createElement('button')
      b.type = 'button'
      b.id = 'probe-end'
      b.textContent = 'son durak'
      b.style.cssText = 'display:block;margin:0;block-size:40px'
      document.getElementById('root').append(b)
    })
    // content-visibility bölümleri açılsın; en dibe in.
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const max = () => document.documentElement.scrollHeight - window.innerHeight
            window.scrollTo({ top: max(), behavior: 'instant' })
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
            return window.scrollY >= max() - 1
          }),
        { intervals: [100], timeout: 15_000 },
      )
      .toBe(true)
    await settle(page)
    await startTabBefore(page, '#probe-end')
    await page.keyboard.press('Tab')
    await settle(page)
    await expect(page.locator('#probe-end')).toBeFocused()

    await openAlertViaPrint(page)
    await expect(page.locator('#probe-end')).toBeFocused()
    await expectClearOfAlert(page)
  })

  test('uyarı belge sonuna ölçülen örtü kadar pay ekler, Kapat kaldırır; grain katmanı tam ekran kalır', async ({
    page,
  }) => {
    const btn = page.getByRole('button', { name: /PDF rapor/ })
    await btn.scrollIntoViewIfNeeded()
    await settle(page)
    const scrollBefore = await page.evaluate(() => window.scrollY)
    await btn.click()
    const alert = await alertSettled(page)

    const open = await page.evaluate((sel) => {
      const grain = getComputedStyle(document.body, '::after')
      return {
        scrollY: window.scrollY,
        scrollH: document.documentElement.scrollHeight,
        covered: window.innerHeight - document.querySelector(sel).getBoundingClientRect().top,
        grainPosition: grain.position,
        grainH: parseFloat(grain.blockSize),
        viewportH: window.innerHeight,
      }
    }, ALERT)
    // Fare tıklaması odak gösterimi değildir → uyarı sayfayı kaydırmaz (açığa alma
    // ≥ uyarı yüksekliği kadar kaydırırdı; ±1px yerleşim yuvarlaması tolere edilir).
    expect(Math.abs(open.scrollY - scrollBefore)).toBeLessThanOrEqual(ROUNDING_PX)
    expect(open.grainPosition).toBe('fixed')
    expect(open.grainH).toBe(open.viewportH)

    await alert.getByRole('button', { name: 'Kapat' }).click()
    await expect(alert).toHaveCount(0)
    await settle(page)
    const closedH = await page.evaluate(() => document.documentElement.scrollHeight)
    const reserve = open.scrollH - closedH
    expect(reserve).toBeGreaterThanOrEqual(open.covered + FOCUS_GAP_PX - 1)
    expect(reserve).toBeLessThanOrEqual(open.covered + FOCUS_GAP_PX + ROUNDING_PX)
  })
})

/** Araç çubuğu yapışık olacak kadar ızgaranın içine iner (anlık). */
async function scrollIntoGrid(page, extra = 800) {
  await page.evaluate((dy) => {
    const tb = document.getElementById('filtreler')
    window.scrollTo({ top: tb.getBoundingClientRect().top + window.scrollY + dy, behavior: 'instant' })
  }, extra)
  await settle(page)
}

const activeInfo = (page) =>
  page.evaluate(() => {
    const el = document.activeElement
    return { cls: el === document.body ? 'BODY' : String(el.className), y: window.scrollY }
  })

test.describe('Uyarı kapatılınca odak <body>\'ye düşmez', () => {
  test.beforeEach(async ({ page }) => {
    await stubPrintAndFailReport(page)
    await page.goto('/')
    await waitForStableLayout(page)
  })

  test('klavyeyle "Kapat": odak "PDF rapor"a döner, sayfa kaymaz, sonraki Tab ileriden sürer', async ({
    page,
  }) => {
    await scrollIntoGrid(page) // çubuk yapışık: tetik görünür, kaydırma gerekmez
    await openAlertViaPrint(page)
    const alert = await alertSettled(page)
    // Gerçek klavye odağı (betik odağı WebKit'te :focus-visible sayılmaz).
    await startTabBefore(page, '.print-alert__dismiss')
    await page.keyboard.press('Tab')
    await settle(page)
    const before = await activeInfo(page)
    expect(before.cls).toContain('print-alert__dismiss')

    await page.keyboard.press('Enter')
    await expect(alert).toHaveCount(0)
    await settle(page)
    const after = await activeInfo(page)
    expect(after.cls).toContain('toolbar__export')
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(ROUNDING_PX)
    await expect(page.locator('.toolbar__export')).toBeInViewport()

    // Eskiden odak <body>'deydi → Tab belge başına (atlama bağlantısı) dönüyordu.
    await page.keyboard.press('Tab')
    await settle(page)
    const next = await activeInfo(page)
    expect(next.cls).not.toContain('skip-link')
    expect(next.cls).not.toBe('BODY')
  })

  test('tetik ekran dışındaysa (çubuk akışta, görünümün altında) odak en küçük kaydırmayla banda alınır', async ({
    page,
  }) => {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await openAlertViaPrint(page)
    const alert = await alertSettled(page)
    await startTabBefore(page, '.print-alert__dismiss')
    await page.keyboard.press('Tab')
    await settle(page)
    await page.keyboard.press('Enter')
    await expect(alert).toHaveCount(0)
    await settle(page)
    const m = await page.evaluate(() => {
      const r = document.activeElement.getBoundingClientRect()
      return { cls: String(document.activeElement.className), bottom: r.bottom, top: r.top, vh: window.innerHeight }
    })
    expect(m.cls).toContain('toolbar__export')
    expect(m.top).toBeGreaterThanOrEqual(0)
    // En küçük kaydırma: alt kenar bandın dibine (görünüm − nefes) oturur, ortalanmaz.
    expect(Math.abs(m.bottom - (m.vh - FOCUS_GAP_PX))).toBeLessThanOrEqual(ROUNDING_PX)
  })
})

test.describe('Kullanıcı odağı uyarının arkasına kaydırdıysa içerik büyümesi onu geri çekmez', () => {
  test.beforeEach(async ({ page }) => {
    await stubPrintAndFailReport(page)
    await page.goto('/')
    await waitForStableLayout(page)
  })

  test('üç ardışık #root büyümesi: konum kullanıcının bıraktığı yerde kalır', async ({ page }) => {
    // Klavye odağı bir kartın kaynak bağlantısında; uyarı açılır.
    await page.evaluate(() => {
      const link = document.querySelectorAll('article.card a[href]')[2]
      link.scrollIntoView({ block: 'center', behavior: 'instant' })
      link.id = 'probe-card-link'
    })
    await settle(page)
    await startTabBefore(page, '#probe-card-link')
    await page.keyboard.press('Tab')
    await settle(page)
    await openAlertViaPrint(page)
    await alertSettled(page)

    // Kullanıcı odağı uyarının arkasına kaydırır (tekerlek değil: anlık, deterministik).
    await page.evaluate((sel) => {
      const r = document.activeElement.getBoundingClientRect()
      const a = document.querySelector(sel).getBoundingClientRect()
      window.scrollBy({ top: r.top - (a.top + 10), behavior: 'instant' })
    }, ALERT)
    await settle(page)
    const userY = await page.evaluate(() => window.scrollY)
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => {
        const d = document.createElement('div')
        d.style.blockSize = '7px'
        document.getElementById('root').append(d)
      })
      await settle(page)
      expect(await page.evaluate(() => window.scrollY), `büyüme ${i + 1}`).toBe(userY)
    }
  })
})

test.describe('Yapışık kompakt çubuğun açık panelinde odak (568×320, uyarı açık)', () => {
  test('Tab paneli gezer: sayfa kaymaz, panel açık kalır, seçimlere ulaşılır', async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 })
    await stubPrintAndFailReport(page)
    await page.goto('/')
    await waitForStableLayout(page)
    await scrollIntoGrid(page, 1200)
    await openAlertViaPrint(page)
    await alertSettled(page)

    await page.locator('.toolbar__toggle').focus()
    await page.keyboard.press('Enter')
    const panel = page.locator('.toolbar__panel')
    await expect(panel).toHaveAttribute('data-open', 'true')
    await settle(page)
    const openedY = await page.evaluate(() => window.scrollY)
    const visited = []
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab')
      await settle(page)
      const info = await activeInfo(page)
      visited.push(info.cls)
      // Yapışık katmandaki öğeyi kaydırmak işe yaramaz → eskiden her Tab 11–64px kaydırıp
      // 120px eşiğinde paneli kapatıyordu (odak "Filtrele"ye sıçrıyordu).
      expect(info.y, `Tab ${i + 1}`).toBe(openedY)
      await expect(panel).toHaveAttribute('data-open', 'true')
    }
    expect(visited.some((c) => c.includes('toolbar__select'))).toBe(true)
  })
})
