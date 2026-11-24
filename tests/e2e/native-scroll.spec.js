import { test, expect } from '@playwright/test'

// Kaydırma tamamen tarayıcınındır (smooth-scroll kütüphanesi yok). Yapışkan krom
// payı CSS'tedir (base.css scroll-margin-top ← page-scroll.js useStickyChromeVars).

/** Sabit/yapışkan başlık + (yapışıksa) araç çubuğunun alt kenarı. */
function chromeBottom() {
  const header = document.querySelector('.site-header').getBoundingClientRect().bottom
  const bar = document.getElementById('filtreler')
  const r = bar.getBoundingClientRect()
  const stuck = getComputedStyle(bar).position === 'sticky' && Math.abs(r.top - parseFloat(getComputedStyle(bar).top)) < 2
  return stuck ? Math.max(header, r.bottom) : header
}

test.describe('yerel kaydırma ve yapışkan krom', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  })

  test('soğuk /#nabiz bağlantısı: bölüm kromun hemen altına iner', async ({ page }) => {
    await page.goto('/#nabiz')
    await expect
      .poll(() =>
        page.evaluate((fn) => {
          const top = document.getElementById('nabiz').getBoundingClientRect().top
          return Math.round(top - new Function(`return (${fn})()`)())
        }, chromeBottom.toString()),
      )
      .toBeGreaterThanOrEqual(-1)
    const gap = await page.evaluate((fn) => {
      const top = document.getElementById('nabiz').getBoundingClientRect().top
      return top - new Function(`return (${fn})()`)()
    }, chromeBottom.toString())
    expect(gap).toBeLessThanOrEqual(40)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(500)
  })

  test('bozuk %-kodlu hash uygulamayı çökertmez', async ({ page }) => {
    await page.goto('/#%E0')
    await expect(page.locator('article.card').first()).toBeVisible()
    await expect(page.locator('.app-crash')).toHaveCount(0)
  })

  test('şirket tablosundan seçim: ızgara görünür, odak sonuç başlığında', async ({ page }) => {
    await page.goto('/')
    const pick = page.locator('button.insurers__pick').first()
    await pick.scrollIntoViewIfNeeded()
    await pick.press('Enter')
    const heading = page.locator('#kampanyalar-baslik')
    await expect(heading).toBeFocused()
    await expect
      .poll(() =>
        page.evaluate((fn) => {
          const top = document.getElementById('kampanyalar').getBoundingClientRect().top
          return Math.round(top - new Function(`return (${fn})()`)())
        }, chromeBottom.toString()),
      )
      .toBeGreaterThanOrEqual(-1)
  })

  test('Tab ile kart bağlantıları yapışkan kromun altında kalmaz (WCAG 2.4.11)', async ({ page, isMobile }) => {
    test.skip(isMobile, 'klavye gezintisi masaüstünde ölçülür')
    await page.goto('/')
    const links = page.locator('article.card a[href]')
    const count = Math.min(await links.count(), 6)
    expect(count).toBeGreaterThan(0)
    await links.first().focus()
    for (let i = 0; i < count; i += 1) {
      const covered = await page.evaluate((fn) => {
        const el = document.activeElement
        const r = el.getBoundingClientRect()
        const chrome = new Function(`return (${fn})()`)()
        return r.top < chrome - 1 || r.bottom > window.innerHeight + 1
      }, chromeBottom.toString())
      expect(covered, `odak ${i}`).toBe(false)
      await page.keyboard.press('Tab')
    }
  })
})
