import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { buildLiveModel, freshnessOf, topRewardLabel } from '../../src/lib/live-model.js'
import { formatDate } from '../../src/lib/campaigns.js'

// PDF raporu (lazy PrintReport chunk'ı) — yükleme hatasında asla sessiz kalmaz;
// içerik ekranla aynı ölçüleri ve tazelik iddiasını taşır.
const payload = JSON.parse(
  readFileSync(new URL('../../src/data/campaigns.generated.json', import.meta.url), 'utf8'),
)

const REPORT_CSS = /\/assets\/PrintReport-[^/]*\.css$/
const REPORT_CSS_AND_JS = /\/assets\/(PrintReport-[^/]*\.(css|js)|funds-table-[^/]*\.js)$/
const REPORT = '.print-report:not(.print-report--pending)'
/** Rapor chunk'ı (JS + CSS) inip baskı çağrılana dek üst sınır: yükte (SwiftShader, 6 işçi)
 *  varsayılan 5 s'lik yoklama yeniden yükleme / yeniden deneme sonrası doluyordu (3/24). */
const PRINT_TIMEOUT_MS = 20_000

/** window.print taklidi: çağrıyı sayar, gerçek tarayıcı gibi EŞZAMANLI beforeprint
 *  ateşler (printToPdf diyaloğun açıldığını buradan anlar). afterprint gönderilmez →
 *  rapor bağlı kalır ve okunabilir. Vite'ın ön-yükleme hataları da sayılır. */
async function stubPrint(page) {
  await page.addInitScript(() => {
    window.__printCalls = 0
    window.__preloadErrors = 0
    window.print = () => {
      window.__printCalls += 1
      window.dispatchEvent(new Event('beforeprint'))
    }
    window.addEventListener('vite:preloadError', () => {
      window.__preloadErrors += 1
    })
  })
}

async function clickExport(page) {
  const btn = page.getByRole('button', { name: /PDF rapor/ })
  await btn.scrollIntoViewIfNeeded()
  await btn.click()
}

const printCalls = (page) => page.evaluate(() => window.__printCalls)

/** Rapor CSS'i gerçekten uygulanmış mı (başarısız link'in kuralları okunamaz). */
const reportCssLoaded = (page) =>
  page.evaluate(() =>
    [...document.styleSheets].some((s) => {
      if (!/PrintReport-/.test(s.href ?? '')) return false
      try {
        return s.cssRules.length > 0
      } catch {
        return false // yüklenemeyen stylesheet'in kuralları erişilemez
      }
    }),
  )

/** Boşta ön-yüklemede rapor isteklerini düşür, hata işlenince ağı geri ver. */
async function failIdlePreloadThenRecover(page, pattern) {
  const aborted = []
  const handler = (route) => {
    aborted.push(route.request().url())
    return route.abort('internetdisconnected')
  }
  await page.route(pattern, handler)
  await page.goto('/')
  // requestIdleCallback (en geç 6 sn) → CSS düşer → Vite 'vite:preloadError' yayar.
  await page.waitForFunction(() => window.__preloadErrors > 0, null, { timeout: 15_000 })
  await page.unroute(pattern, handler)
  return aborted
}

/** Ya diyalog açıldı ya da görünür uyarı çıktı — ikisi de yoksa sessiz başarısızlık. */
async function expectNotSilent(page) {
  const alert = page.locator('.print-alert[role="alert"]')
  await expect
    .poll(async () => (await printCalls(page)) > 0 || (await alert.isVisible()), {
      timeout: PRINT_TIMEOUT_MS,
    })
    .toBe(true)
  return { printed: (await printCalls(page)) > 0, alert }
}

test.describe('PDF rapor — chunk yükleme hatası sessiz kalmaz', () => {
  // Boşta ön-yükleme (requestIdleCallback, en geç 6 s) + yeniden deneme + gerçek rapor
  // çizimi: yükte (SwiftShader, 6 işçi) 30 s aşılıyordu. Bütçe 3×.
  test.slow()
  test.beforeEach(async ({ page }) => {
    await stubPrint(page)
  })

  test('CSS ön-yüklemesi düşer, ağ döner: "PDF rapor" yeniden dener ve diyaloğu stilli raporla açar', async ({
    page,
  }) => {
    const aborted = await failIdlePreloadThenRecover(page, REPORT_CSS)
    expect(aborted.some((u) => u.endsWith('.css'))).toBe(true)

    await clickExport(page)
    const { printed } = await expectNotSilent(page)
    expect(printed).toBe(true)
    await expect(page.locator(REPORT)).toHaveCount(1)
    // Düşen CSS yeniden istendi → rapor stilsiz basılmaz
    expect(await reportCssLoaded(page)).toBe(true)
  })

  test('CSS + JS düşer, ağ döner: diyalog açılır ya da çalışan "Sayfayı yenile" uyarısı çıkar', async ({
    page,
  }) => {
    await failIdlePreloadThenRecover(page, REPORT_CSS_AND_JS)
    await clickExport(page)
    const { printed, alert } = await expectNotSilent(page)
    if (!printed) {
      await expect(alert).toContainText('PDF raporu yüklenemedi')
      await Promise.all([
        page.waitForEvent('load'),
        alert.getByRole('button', { name: 'Sayfayı yenile' }).click(),
      ])
      await clickExport(page)
      await expect.poll(() => printCalls(page), { timeout: PRINT_TIMEOUT_MS }).toBe(1)
    }
    await expect(page.locator(REPORT)).toHaveCount(1)
    expect(await reportCssLoaded(page)).toBe(true)
  })

  test('Ctrl+P: düşen ön-yüklemeden sonra baskı yeniden dener; sonraki baskı tam raporu basar', async ({
    page,
  }) => {
    await failIdlePreloadThenRecover(page, REPORT_CSS)
    const fire = (type) => page.evaluate((t) => window.dispatchEvent(new Event(t)), type)
    // Rapor henüz yok → dürüst not basılır ve yükleme arkada yeniden denenir.
    await fire('beforeprint')
    await expect(page.locator('.print-report--pending')).toHaveCount(1)
    await fire('afterprint')
    await expect
      .poll(async () => {
        await fire('beforeprint')
        const mounted = await page.locator(REPORT).count()
        if (!mounted) await fire('afterprint')
        return mounted
      }, { timeout: PRINT_TIMEOUT_MS })
      .toBe(1)
    expect(await reportCssLoaded(page)).toBe(true)
  })
})

/** "₺392,3 Mr" / "₺536,8 Mn" → sayı (sıralama karşılaştırması için). */
function parseCompactTRY(text) {
  const m = /₺\s*([\d.]+(?:,\d+)?)\s*(B|Mn|Mr|Tn)?/.exec(text ?? '')
  if (!m) return null
  const n = Number(m[1].replace(/\./g, '').replace(',', '.'))
  const scale = { B: 1e3, Mn: 1e6, Mr: 1e9, Tn: 1e12 }[m[2]] ?? 1
  return n * scale
}

const PRINT_AT = ['2026-07-08T06:00:00Z', '2026-11-11T06:00:00Z']

test.describe('PDF rapor — içerik ekranla ve tazelikle tutarlı', () => {
  // Tam rapor (tüm kampanyalar + şirket/fon tabloları) çizilip okunur: yükte 30 s aşılıyordu.
  test.slow()
  for (const at of PRINT_AT) {
    test(`rapor ${at.slice(0, 10)} anında: ödül etiketi, tazelik notu, şirket kırılımı`, async ({
      page,
    }) => {
      const now = new Date(at)
      await page.clock.setFixedTime(now)
      await stubPrint(page)
      await page.goto('/')

      // Ekrandaki "Fon büyüklüğü" kırılımının ilk satırı (EGM gönüllü BES)
      const metric = page.locator('.co-breakdown__metric', { hasText: 'Fon büyüklüğü' })
      await metric.scrollIntoViewIfNeeded()
      await metric.click()
      const screenTop = page.locator('.co-row').first()
      const screenValue = (await screenTop.locator('.co-row__val').textContent()).trim()
      const screenShare = (await screenTop.locator('.co-row__meta').textContent()).trim()

      await clickExport(page)
      await expect.poll(() => printCalls(page), { timeout: PRINT_TIMEOUT_MS }).toBe(1)
      const report = page.locator(REPORT)
      await expect(report).toHaveCount(1)

      // (c) Çekiliş ödülü KPI etiketinde söylenir (Masthead ile aynı kural)
      const { facts } = buildLiveModel({ campaigns: payload.campaigns }, now)
      const rewardKpi = report.locator('.rep-sec--exec .rep-kpi', { hasText: /En yüksek ödül/i })
      const rewardLabel = await rewardKpi.locator('.rep-kpi__label').textContent()
      expect(rewardLabel.toLocaleLowerCase('tr')).toBe(topRewardLabel(facts.topReward))

      // (d) Tazelik notu: koşullar son tarama tarihindeki haliyle; eski iddia yok
      const execText = await report.locator('.rep-sec--exec').textContent()
      expect(execText).not.toMatch(/rapor tarihine göre yeniden hesaplandı/)
      if (freshnessOf(payload.generatedAt, now).isStale) {
        expect(execText).toContain(`son taramadaki (${formatDate(payload.generatedAt)}) haliyle`)
        expect(execText).toMatch(/taramadan sonra başlayan kampanyalar bu veride yok/)
      } else {
        expect(execText).not.toMatch(/Kampanya koşulları/)
      }

      // (b) Şirket kırılımı: "Fon büyüklüğü/Sektör payı" = ekrandaki EGM ölçüsü;
      // sıra başlıktaki ölçüye göre azalan; TEFAS toplamı ayrı etiketli.
      const company = report.locator('.rep-tablewrap', { hasText: 'Şirket kırılımı' })
      const heads = (await company.locator('th').allTextContents()).map((s) => s.trim())
      expect(heads).toEqual([
        'Firma',
        'Katılımcı',
        'Fon büyüklüğü',
        'Sektör payı',
        'TEFAS fon toplamı',
        'En iyi 1Y',
      ])
      const firstRow = (await company.locator('tbody tr').first().locator('td').allTextContents()).map(
        (s) => s.trim(),
      )
      expect(firstRow[2]).toBe(screenValue)
      expect(firstRow[3]).toBe(screenShare)
      const funds = (await company.locator('tbody tr td:nth-child(3)').allTextContents())
        .map(parseCompactTRY)
        .filter((v) => v != null)
      expect(funds.length).toBeGreaterThan(1)
      expect(funds).toEqual([...funds].sort((a, b) => b - a))

      // Baskı medyasında rapor görünür, canlı uygulama değil
      await page.emulateMedia({ media: 'print' })
      await expect(report).toBeVisible()
    })
  }
})
