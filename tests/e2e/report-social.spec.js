import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { formatDate } from '../../src/lib/campaigns.js'

// PDF §2 Sosyal Nabız: bayat sosyal görüntüde ekranla AYNI uyarı ("süresi dolmuş
// olabilir"); Metodoloji "süresi dolan listelenmez" kuralını yalnız §1'e bağlar;
// şansa bağlı teklif "Çekiliş:" ile basılır. Rapor çoğu zaman sayfasız iletilir.
const social = JSON.parse(
  readFileSync(new URL('../../src/data/social.generated.json', import.meta.url), 'utf8'),
)
const PRINT_AT = new Date('2026-11-11T06:00:00Z')
const REPORT = '.print-report:not(.print-report--pending)'
/** Rapor chunk'ı inip baskı çağrılana dek üst sınır (report.spec.js ile aynı). */
const PRINT_TIMEOUT_MS = 20_000

async function openReport(page) {
  await page.clock.setFixedTime(PRINT_AT)
  await page.addInitScript(() => {
    window.__printCalls = 0
    window.print = () => {
      window.__printCalls += 1
      window.dispatchEvent(new Event('beforeprint'))
    }
  })
  await page.goto('/')
  const btn = page.getByRole('button', { name: /PDF rapor/ })
  await btn.scrollIntoViewIfNeeded()
  await btn.click()
  // Rapor chunk'ı (JS + CSS) inip baskı çağrılana dek: yükte (SwiftShader, 6 işçi) varsayılan
  // 5 s'lik yoklama doluyordu (tam koşu 1/2).
  await expect.poll(() => page.evaluate(() => window.__printCalls), { timeout: PRINT_TIMEOUT_MS }).toBe(1)
  const report = page.locator(REPORT)
  await expect(report).toHaveCount(1)
  return report
}

test('PDF §2: bayat sosyal görüntü uyarısı, çekiliş etiketi ve §1 ile sınırlı metodoloji', async ({
  page,
}) => {
  const report = await openReport(page)
  const section = report.locator('.rep-sec', { hasText: '2 · Sosyal Nabız' })

  // Ekrandaki Sosyal Nabız bayatlık notu: aynı iddia, aynı derleme tarihi
  const screenNote = await page.locator('.pulse__stale-note').textContent()
  expect(screenNote).toContain('süresi dolmuş olabilir')
  const warn = section.locator('.rep-sec__note--warn')
  await expect(warn).toHaveCount(1)
  await expect(warn).toContainText('gönderilerde duyurulan kampanyaların süresi dolmuş olabilir')
  await expect(warn).toContainText(`${formatDate(social.generatedAt)} itibarıyladır`)

  // Çekilişle kazanılan teklif garantili ödül gibi basılmaz
  const offers = await section
    .locator('.rep-tablewrap', { hasText: 'Öne çıkan kampanya gönderileri' })
    .locator('tbody td:nth-child(3)')
    .allTextContents()
  expect(offers).toContain('Çekiliş: 50.000 TL Pazarama hediye çeki')

  const foot = report.locator('.rep-foot')
  await expect(foot).toContainText('Kampanyalar bölümünde (1) süresi rapor tarihinden önce dolan')
  await expect(foot).toContainText('Gönderilerde duyurulan kampanyalar bitiş tarihine göre süzülmez')

  await page.emulateMedia({ media: 'print' })
  await expect(warn).toBeVisible()
})
