import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

/** Mobilde filtre paneli katlanır — kategori çipine basmadan önce aç. */
async function openFiltersIfCollapsed(page) {
  const toggle = page.getByRole('button', { name: /filtrele/i })
  if (await toggle.isVisible()) await toggle.click()
}

test.describe('Kampanya Radarı — kritik akışlar', () => {
  test('sayfa yüklenir: künye + kampanya kartları + kaynak linkleri', async ({ page }) => {
    await page.goto('/')
    // h1 ikidir: PrintHeader'ınki yalnız baskıda görünür — künyeninkini hedefle
    await expect(page.locator('.masthead h1')).toBeVisible()
    const cards = page.locator('article.card')
    expect(await cards.count()).toBeGreaterThan(0)
    // CLAUDE.md invariant'ı: her kart kaynak linki taşır (noopener)
    const firstSource = cards.first().locator('a[target="_blank"]').first()
    await expect(firstSource).toHaveAttribute('rel', /noopener/)
    await expect(firstSource).toHaveAttribute('href', /^https?:\/\//)
  })

  test('BES filtresi: yalnız BES kartları kalır, URL paylaşılabilir olur', async ({ page }) => {
    await page.goto('/')
    const total = await page.locator('article.card').count()
    await openFiltersIfCollapsed(page)
    await page.getByRole('button', { name: /^BES/ }).click()
    await expect
      .poll(async () => page.locator('article.card[data-category="hayat"]').count())
      .toBe(0)
    expect(await page.locator('article.card').count()).toBeLessThanOrEqual(total)
    await expect(page).toHaveURL(/kat=bes/)
  })

  test('URL-as-state: ?kat=hayat ile açılış filtreli başlar', async ({ page }) => {
    await page.goto('/?kat=hayat')
    await expect
      .poll(async () => page.locator('article.card[data-category="bes"]').count())
      .toBe(0)
    // En az bir hayat kartı görünür (veride hayat kampanyası var olduğu sürece)
    expect(await page.locator('article.card').count()).toBeGreaterThan(0)
  })

  test('sıfır sonuç: boş durum + toolbar sıfırlama tetiği kurtarır', async ({ page }) => {
    await page.goto('/')
    const before = await page.locator('article.card').count()
    await page.getByLabel('Kampanyalarda ara').fill('böylebirkampanyayok123')
    await expect(page.locator('article.card')).toHaveCount(0)
    // PDF butonu sıfır sonuçta devre dışı
    await expect(
      page.getByRole('button', { name: /PDF olarak indir/ }),
    ).toBeDisabled()
    // Toolbar'daki inline sıfırlama tetiği — EmptyState'in eş-adlı butonundan
    // sınıfla ayrıştırılır (ikisinin de görünmesi tasarım gereği)
    await page.locator('.toolbar__reset').click()
    await expect(page.locator('article.card')).toHaveCount(before)
  })

  test('reduced-motion: kartlar anında görünür (reveal bekletmez)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    const cards = page.locator('article.card')
    expect(await cards.count()).toBeGreaterThan(0)
    // RM'de useInView türetilmiş true döner → hiçbir kart gizli başlamaz
    await expect(page.locator('article.card[data-reveal="false"]')).toHaveCount(0)
  })

  test('arşiv defteri: varsa açılır ve satırları listeler', async ({ page }) => {
    await page.goto('/')
    const archive = page.locator('.archive__details')
    if ((await archive.count()) === 0) test.skip(true, 'bu veride arşiv yok')
    await archive.locator('summary').click()
    expect(await page.locator('.archive__row').count()).toBeGreaterThan(0)
  })

  test('erişilebilirlik: axe taramasında ciddi/kritik ihlal yok', async ({ page }) => {
    // Reveal animasyonunun ARA karesi (opacity ~0.4) axe'ın kontrast ölçümünü
    // kirletiyordu (fold-altı KPI bandı mobilde yarı-saydam yakalanıyordu).
    // RM ile final palet deterministik ölçülür — gerçek statik kontrast budur.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    // meta-viewport kuralı devre dışı: ürün kararıyla mobilde zoom kilitli
    // (maximum-scale=1, user-scalable=no). Diğer tüm a11y kuralları aktif kalır.
    const results = await new AxeBuilder({ page })
      .disableRules(['meta-viewport'])
      .analyze()
    const serious = results.violations.filter((v) =>
      ['critical', 'serious'].includes(v.impact),
    )
    expect(
      serious,
      serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length} düğüm)`).join('\n'),
    ).toEqual([])
  })
})

test.describe('mobil davranışlar', () => {
  test('aktif-filtre token şeridi: panel kapalıyken görünür, dokunuşla kaldırılır', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'yalnız dar ekran projesinde')
    await page.goto('/?kat=bes')
    const token = page.getByRole('button', { name: /BES filtresini kaldır/ })
    await expect(token).toBeVisible()
    await token.click()
    await expect(page).not.toHaveURL(/kat=bes/)
    await expect
      .poll(async () => page.locator('article.card[data-category="hayat"]').count())
      .toBeGreaterThan(0)
  })
})
