import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { PANEL_SCROLL_CLOSE_PX } from '../../src/components/app/useFilterPanel.js'
import { docTopStable, scrollAtRest, trackFontCss, waitForFontsSettled } from './layout-settle.js'

// Repo verisi (build'e gömülü olanın aynısı) — "bayat veri" beklentisi bundan türer.
const payload = JSON.parse(
  readFileSync(new URL('../../src/data/campaigns.generated.json', import.meta.url), 'utf8'),
)
const STALE_DATA_DAYS = 2
const dataAgeDays = Math.floor((Date.now() - Date.parse(payload.generatedAt)) / 86_400_000)

/** Yerleşim "oturdu" sayılmadan önce art arda aynı kalması gereken kare sayısı. */
const STABLE_FRAMES = 10
/** Atlama bağlantısı odağı: uygulama yumuşak iniş sürerken en geç 5 s'de taşır
 *  (page-scroll.js); yükte kareler seyrekleşir → pay bırakılır. Sabit bekleme DEĞİL,
 *  odağın gerçekten taşınmasının üst sınırı. */
const FOCUS_AFTER_GLIDE_TIMEOUT_MS = 15_000
/** Rapor chunk'ı boşta ön-yüklenir (print-loader.js IDLE_TIMEOUT_MS = 6 s; yükte boşta-kalma
 *  hiç gelmeyebilir) + iniş/ayrıştırma: varsayılan 5 s'lik yoklama tavandan KISA (tam koşu 2/2). */
const REPORT_PRELOAD_TIMEOUT_MS = 20_000

/** Sayfayı bir kez dibe ve başa gezer: her bölüm bir kez yerleşir, kullandığı yüzler iner. */
async function traversePage(page) {
  await page.evaluate(async () => {
    const frames = (n) => new Promise((r) => (n ? requestAnimationFrame(() => frames(n - 1).then(r)) : r()))
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
    await frames(10)
    window.scrollTo({ top: 0, behavior: 'instant' })
    await frames(10)
  })
}

/**
 * Üstteki bölümler yükte boy değiştirir (tembel 3D/görsel, font takası);
 * Playwright o arada öğeyi "kararsız" sayıp YUMUŞAK kaydırır → panelin kaydırma
 * kuralı devreye girip testi kararsızlaştırırdı. Sayfa bir kez gezilir, araç
 * çubuğu AKIŞTAKİ (yapışmamış) konumunda ortalanır — yerleşim oturmuş halde ölçülür.
 * Web fontu takası BEKLENİR: Google Fonts bu ortamda 0.3–1.8 s'de iner (ya da düşer);
 * takas çubuğun yapışma noktasını ~50 px kaydırır. Ölçümden SONRA gelirse testin
 * hesapladığı sıçrama hedefleri bayatlıyordu (yükte tam koşuda "YAPIŞTIĞI" testi:
 * ikinci sıçrama eşiği 140 değil ~92 px aşıyor, panel haklı olarak açık kalıyordu).
 * Gerektirir: `page.addInitScript(trackFontCss)` (mobil describe'ın beforeEach'i).
 */
async function settleAtToolbar(page) {
  // Önce başa dön (traversePage): sayfa sonunda çubuk YAPIŞIK kalır; yapışık öğede
  // scrollIntoView akıştaki konuma doğru uzun (yumuşak) kaydırma üretir ve panelin
  // kaydırma kuralını tetiklerdi. Başta çubuk akıştadır → ortalama gerçek konumundan.
  await traversePage(page)
  await waitForFontsSettled(page)
  await page.evaluate(() =>
    document.getElementById('filtreler').scrollIntoView({ block: 'center', behavior: 'instant' }),
  )
  await page.evaluate(docTopStable, { id: 'filtreler', frames: STABLE_FRAMES })
}

/** `n` animasyon karesi bekler (kaydırma olayları rAF'tan önce işlenir). */
async function waitFrames(page, n) {
  await page.evaluate(
    (k) => new Promise((r) => { const f = (left) => (left ? requestAnimationFrame(() => f(left - 1)) : r()); f(k) }),
    n,
  )
}

/** Akıştaki araç çubuğunun YAPIŞACAĞI scrollY (belgedeki üst kenar − sticky top). */
async function toolbarStickY(page) {
  return page.evaluate(() => {
    const tb = document.getElementById('filtreler')
    return tb.getBoundingClientRect().top + window.scrollY - parseFloat(getComputedStyle(tb).top)
  })
}

/** TEK `scroll` olayı üreten anlık kaydırma (yumuşak kaydırması kapalı PageDown/End gibi). */
async function jumpTo(page, top) {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top)
  await waitFrames(page, 4)
}

/** Mobilde filtre paneli katlanır — kategori çipine basmadan önce aç. */
async function openFiltersIfCollapsed(page) {
  const toggle = page.getByRole('button', { name: /filtrele/i })
  if (await toggle.isVisible()) await toggle.click()
}

test.describe('Kampanya Radarı — kritik akışlar', () => {
  // Yükte (SwiftShader, 6 işçi) bu gruptaki tam sayfa akışları 30 s'yi aşıyordu: axe taraması
  // 39 s, harici font isteğinin TLS hatası load'u 4.4 s+ bekletiyor (goto), masaüstünde hareket
  // açıkken sayfa tepesi ~1 kare/s. Bütçe 3× (90 s); başarısızlık yine hızlı raporlanır.
  test.slow()
  test('sayfa yüklenir: künye + kampanya kartları + kaynak linkleri', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.masthead__title')).toBeVisible()
    const cards = page.locator('article.card')
    expect(await cards.count()).toBeGreaterThan(0)
    // CLAUDE.md invariant'ı: her kart kaynak linki taşır (noopener)
    const firstSource = cards.first().locator('a[target="_blank"]').first()
    await expect(firstSource).toHaveAttribute('rel', /noopener/)
    await expect(firstSource).toHaveAttribute('href', /^https?:\/\//)
  })

  test('başlık taslağı: tek h1 ve sayfanın ilk başlığı h1', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('h1')).toHaveCount(1)
    const firstHeading = await page
      .locator('h1, h2, h3, h4, h5, h6')
      .first()
      .evaluate((el) => el.tagName)
    expect(firstHeading).toBe('H1')
  })

  test('süresi dolan kampanya ızgarada "devam ediyor" görünmez', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('article.card').first()).toBeVisible()
    await expect(page.locator('article.card[data-tone="expired"]')).toHaveCount(0)
  })

  test('bayat veride başlık "CANLI" iddia etmez', async ({ page }) => {
    await page.goto('/')
    const status = page.locator('.site-header__status')
    if (dataAgeDays > STALE_DATA_DAYS) {
      await expect(status).toContainText('Veri:')
      await expect(status).not.toContainText('CANLI')
      // AI paragrafı (göreli iddialar) gizli, yerine dürüst not
      await expect(page.locator('.ai-overview__text')).toHaveCount(0)
    } else {
      await expect(status).toContainText('CANLI')
    }
  })

  test('BES filtresi: yalnız BES kartları kalır, URL paylaşılabilir olur', async ({ page }) => {
    await page.goto('/')
    const total = await page.locator('article.card').count()
    await openFiltersIfCollapsed(page)
    // Araç çubuğuna kapsanır: Sosyal Nabız'da da "BES" adlı tema çipi var
    await page.locator('#filtreler').getByRole('button', { name: /^BES/ }).click()
    await expect
      .poll(async () => page.locator('article.card:not([data-category="bes"])').count())
      .toBe(0)
    expect(await page.locator('article.card').count()).toBeLessThanOrEqual(total)
    await expect(page).toHaveURL(/kat=bes/)
  })

  test('URL-as-state: ?kat=BES (büyük harf) ile açılış filtreli başlar', async ({ page }) => {
    await page.goto('/?kat=BES')
    await expect(page.locator('article.card').first()).toBeVisible()
    await expect(page.locator('article.card:not([data-category="bes"])')).toHaveCount(0)
  })

  test('URL-as-state: veride olmayan firma (?firma=Bogus) Tümü\'ye düşer, ızgara boşalmaz', async ({
    page,
  }) => {
    await page.goto('/')
    const total = await page.locator('article.card').count()
    await page.goto('/?firma=Bogus#kampanyalar')
    await expect(page.locator('article.card')).toHaveCount(total)
    // bayat değer URL'den temizlenir, hash korunur
    await expect(page).not.toHaveURL(/firma=/)
    await expect(page).toHaveURL(/#kampanyalar$/)
  })

  test('sıfır sonuç: boş durum + toolbar sıfırlama tetiği kurtarır, odak aramaya döner', async ({
    page,
  }) => {
    await page.goto('/')
    const before = await page.locator('article.card').count()
    await page.getByLabel('Kampanyalarda ara').fill('böylebirkampanyayok123')
    await expect(page.locator('article.card')).toHaveCount(0)
    // PDF raporu filtreden BAĞIMSIZ (tam birleşik rapor) → sıfır sonuçta da aktif
    await expect(page.getByRole('button', { name: /PDF rapor/ })).toBeEnabled()
    await page.locator('.toolbar__reset').click()
    await expect(page.locator('article.card')).toHaveCount(before)
    await expect(page.getByLabel('Kampanyalarda ara')).toBeFocused()
  })

  test('arama temizle: odak arama kutusunda kalır', async ({ page }) => {
    await page.goto('/')
    const input = page.getByLabel('Kampanyalarda ara')
    await input.fill('bes')
    await page.locator('.toolbar__search .toolbar__clear').click()
    await expect(input).toHaveValue('')
    await expect(input).toBeFocused()
  })

  test('hareket: tek animasyon split-flap; sonlu, kartlarda yok, biter', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/')
    await expect(page.locator('article.card').first()).toBeVisible()
    const anims = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a instanceof CSSAnimation)
        .map((a) => ({
          name: a.animationName,
          finite: Number.isFinite(a.effect.getComputedTiming().iterations),
          inCard: Boolean(a.effect.target?.closest?.('article.card')),
        })),
    )
    expect(anims.every((a) => a.name === 'flap-drop' && a.finite && !a.inCard)).toBe(true)
    await expect
      .poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length))
      .toBe(0)
  })

  test('hareket: azaltılmış harekette hiç animasyon yok', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.locator('article.card').first()).toBeVisible()
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSAnimation).length)
    expect(running).toBe(0)
  })

  test('arşiv defteri: varsa açılır ve satırları listeler', async ({ page }) => {
    await page.goto('/')
    const archive = page.locator('.archive__details')
    if ((await archive.count()) === 0) test.skip(true, 'bu veride arşiv yok')
    await archive.locator('summary').click()
    expect(await page.locator('.archive__row').count()).toBeGreaterThan(0)
  })

  test('PDF raporu: yazdırırken bağlanır, baskıda yalnız rapor görünür', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.print-report')).toHaveCount(0)
    // Boşta önyükleme bitince beforeprint raporu SENKRON bağlar
    await expect
      .poll(async () => {
        await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
        return page.locator('.print-report:not(.print-report--pending)').count()
      }, { timeout: REPORT_PRELOAD_TIMEOUT_MS })
      .toBe(1)
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.print-report')).toBeVisible()
    await expect(page.locator('main')).toBeHidden()
    await expect(page.locator('.rep-cover__title')).toBeVisible()
    await page.emulateMedia({ media: 'screen' })
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
    await expect(page.locator('.print-report')).toHaveCount(0)
  })

  test('atlama bağlantısı: klavye ile kampanya listesine geçer', async ({ page }) => {
    await page.goto('/')
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Kampanya listesine atla' })
    await expect(skip).toBeFocused()
    await skip.press('Enter')
    await expect(page.locator('#kampanyalar-baslik')).toBeFocused({ timeout: FOCUS_AFTER_GLIDE_TIMEOUT_MS })
  })

  test('atlama bağlantısı (yumuşak kaydırma açık): ızgara yapışkan kromun HEMEN altına iner', async ({
    page,
  }) => {
    await page.addInitScript(trackFontCss)
    await page.goto('/')
    // Üstteki bölümler ilk görünür olduklarında (tembel görsel/3D, font takası) boy
    // değiştirir; kaydırma SIRASINDAKI bu kayma ayrı bir konu → sayfa bir kez gezilir,
    // font takası ve ızgaranın konumu oturana dek beklenir (hedef oturmuş yerleşimden).
    await traversePage(page)
    await waitForFontsSettled(page)
    await page.evaluate(docTopStable, { id: 'kampanyalar', frames: STABLE_FRAMES })
    await page.keyboard.press('Tab')
    await page.getByRole('link', { name: 'Kampanya listesine atla' }).press('Enter')
    // Odak hemen başlığa taşınır (preventScroll); kaydırma tarayıcının kendisidir.
    await expect(page.locator('#kampanyalar-baslik')).toBeFocused({ timeout: FOCUS_AFTER_GLIDE_TIMEOUT_MS })
    // Ölçüm yumuşak inişin SONUNDA yapılır.
    await page.evaluate(scrollAtRest, STABLE_FRAMES)
    const m = await page.evaluate(() => {
      const bar = document.getElementById('filtreler')
      const r = bar.getBoundingClientRect()
      return {
        gridTop: document.getElementById('kampanyalar').getBoundingClientRect().top,
        toolbarTop: r.top,
        toolbarBottom: r.bottom,
        stickyTop: parseFloat(getComputedStyle(bar).top),
      }
    })
    // Çubuk YAPIŞIK (kendi sticky top'unda) ve ızgara HEMEN altında: base.css
    // `#filtreler ~ #kampanyalar` scroll-margin-top = başlık + çubuk (nefes payı yok).
    expect(Math.abs(m.gridTop - m.toolbarBottom)).toBeLessThanOrEqual(4)
    expect(Math.abs(m.toolbarTop - m.stickyTop)).toBeLessThanOrEqual(2)
  })

  test('erişilebilirlik ağacı: ertelenen (content-visibility) bölümlerin başlıkları yükte açık', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.locator('article.card').first()).toBeAttached()
    const cdp = await page.context().newCDPSession(page)
    const { nodes } = await cdp.send('Accessibility.getFullAXTree')
    const named = (role) =>
      nodes
        .filter((n) => !n.ignored && n.role?.value === role)
        .map((n) => (n.name?.value ?? '').toLocaleLowerCase('tr'))
    const headings = named('heading')
    const regions = named('region')
    for (const name of ['Kampanyalar', 'Kampanya partnerleri', 'Resmî sektör verisi · EGM ve TEFAS']) {
      const key = name.toLocaleLowerCase('tr')
      expect(headings, `h2 "${name}"`).toContain(key)
      expect(regions, `bölge "${name}"`).toContain(key)
    }
    expect(regions.filter((r) => r === ''), 'adsız bölge').toEqual([])
  })

  // Eskiden aynı siteden 3–4 kartın bağlantısı bağlantı listesinde birebir aynı okunuyordu
  // ("kaynağı gör (qnbsigorta.com.tr, yeni sekme)" ×4) — hangi kampanya olduğu belirsizdi.
  test('kart kaynak bağlantıları: erişilebilir ad her kartta tekil (kampanya adı + site)', async ({ page }) => {
    await page.goto('/')
    const cards = page.locator('article.card')
    await expect(cards.first()).toBeAttached()
    const more = page.locator('.campaign-grid__more-btn')
    if (await more.count()) {
      await more.click()
      await expect(more).toHaveAttribute('aria-expanded', 'true')
    }
    // Ertelenen ızgara (content-visibility) erişilebilirlik ağacından düşer: ilk boşta çizilir.
    await expect(page.locator('.campaign-grid__cells')).toHaveAttribute('data-prerendered', 'true', {
      timeout: 20_000,
    })
    const lower = (s) => s.replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr')
    const expected = (
      await cards.evaluateAll((els) =>
        els
          .filter((el) => el.querySelector('a.card__source'))
          .map((el) => [el.querySelector('.card__title').textContent, el.querySelector('.card__src').textContent]),
      )
    ).map(([heading, host]) => lower(`kaynağı gör — ${heading} (${host}, yeni sekme)`))
    const cdp = await page.context().newCDPSession(page)
    const { nodes } = await cdp.send('Accessibility.getFullAXTree')
    // Görünen metin CSS ile BÜYÜK harf ("KAYNAĞI GÖR"); TR küçük harfe katlanarak karşılaştırılır.
    const names = nodes
      .filter((n) => !n.ignored && n.role?.value === 'link')
      .map((n) => lower(n.name?.value ?? ''))
      .filter((n) => n.startsWith('kaynağı gör'))
    expect(expected.length, 'kaynak bağlantılı kart').toBeGreaterThan(1)
    expect(names.length, 'her kaynak bağlantısı ağaçta').toBe(expected.length)
    expect(names.filter((n, i) => names.indexOf(n) !== i), 'yinelenen bağlantı adı').toEqual([])
    expect([...names].sort()).toEqual([...expected].sort())
  })

  test('URL-as-state: filtreye ait olmayan parametreler (utm/fbclid) ve hash korunur', async ({
    page,
  }) => {
    await page.goto('/?utm_source=newsletter&fbclid=abc&kat=bes#nabiz')
    await expect(page.locator('article.card').first()).toBeVisible()
    await expect(page).toHaveURL(/utm_source=newsletter&fbclid=abc&kat=bes#nabiz$/)
  })

  test('URL-as-state: kapsamda olmayan tür derin linkte düşer, sonra GERİ GELMEZ', async ({
    page,
  }) => {
    await page.goto('/')
    const total = await page.locator('article.card').count()
    // QNB'de çekiliş yok → tur URL'den ve state'ten düşer
    await page.goto('/?firma=QNB%20Sigorta&tur=cekilis')
    await expect(page).not.toHaveURL(/tur=/)
    await openFiltersIfCollapsed(page)
    await page.locator('.toolbar__select').first().selectOption('all')
    await expect(page.locator('article.card')).toHaveCount(total)
  })

  test('şirket sayımları aktif kategoriyi yansıtır; sıfır sonuçlu şirket seçilemez', async ({
    page,
  }) => {
    await page.goto('/?kat=bes')
    const options = page.locator('.toolbar__select').first().locator('option')
    const texts = await options.allTextContents()
    const disabled = await options.evaluateAll((os) => os.map((o) => o.disabled))
    texts.forEach((t, i) => {
      if (/\(0\)$/.test(t) && i > 0) expect(disabled[i], t).toBe(true)
    })
  })

  test('şirket tablosu "kampanyalarını listele": diğer filtreler sıfırlanır, odak sonuca geçer', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    // Izgarayı boşaltan bir arama aktifken bile düğüm vaat ettiği kampanyaları listeler
    await page.goto('/?q=boylebirkampanyayok')
    await expect(page.locator('article.card')).toHaveCount(0)
    const node = page.locator('button.insurers__pick').first()
    const advertised = Number((await node.getAttribute('aria-label')).match(/(\d+)\s+(?:aktif\s+)?kampanya/)[1])
    await node.click()
    await expect(page.locator('#kampanyalar-baslik')).toBeFocused({ timeout: FOCUS_AFTER_GLIDE_TIMEOUT_MS })
    await expect(page.getByLabel('Kampanyalarda ara')).toHaveValue('')
    await expect(page.locator('article.card')).toHaveCount(Math.min(advertised, 10)) // daraltılmış ızgara ≤10
  })

  test('soğuk yüklemede #resmi çapasına iner', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/#resmi')
    // Yerleşim yoklaması: yükte ertelenmiş bölümler + hiza penceresi varsayılan 5 s'yi aşabilir.
    await expect
      .poll(async () => page.evaluate(() => Math.round(document.getElementById('resmi').getBoundingClientRect().top)), {
        timeout: 20_000,
      })
      .toBeLessThan(300)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(1000)
  })

  test('erişilebilirlik: axe taramasında ciddi/kritik ihlal yok', async ({ page }) => {
    // Reveal animasyonunun ARA karesi axe'ın kontrast ölçümünü kirletiyordu;
    // RM ile final palet deterministik ölçülür — gerçek statik kontrast budur.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    const results = await new AxeBuilder({ page }).analyze()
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
  // settleAtToolbar font takasını bekler; izleyici sayfa betiklerinden ÖNCE kurulmalı.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(trackFontCss)
  })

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
      .poll(async () => page.locator('article.card:not([data-category="bes"])').count())
      .toBeGreaterThan(0)
  })

  test('filtre paneli: Escape kapatır, çip seçimi kapatır, odak Filtrele\'ye döner', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'yalnız dar ekran projesinde')
    await page.goto('/')
    await settleAtToolbar(page)
    const toggle = page.getByRole('button', { name: /filtrele/i })
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Escape')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toBeFocused()
    await toggle.click()
    // Araç çubuğuna kapsanır: Sosyal Nabız'da da "BES" adlı tema çipi var
    await page.locator('#filtreler').getByRole('button', { name: /^BES/ }).click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    // gizlenen çipte kalıp <body>'ye düşmez
    await expect(toggle).toBeFocused()
  })

  test('filtre paneli: select değişimi paneli KAPATMAZ, odak select\'te kalır', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'yalnız dar ekran projesinde')
    await page.goto('/')
    const toggle = page.getByRole('button', { name: /filtrele/i })
    await toggle.click()
    const select = page.locator('.toolbar__select').first()
    await select.focus()
    await page.keyboard.press('ArrowDown')
    await expect(page).toHaveURL(/firma=/)
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(select).toBeFocused()
  })

  test('filtre paneli: odak araç çubuğundan çıkınca kapanır', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'yalnız dar ekran projesinde')
    await page.goto('/')
    const toggle = page.getByRole('button', { name: /filtrele/i })
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await page.locator('article.card a[target="_blank"]').first().focus()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  test('filtre paneli: panel içinde odaklanamaz yere dokunmak KAPATMAZ, dışarı dokunmak kapatır', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'yalnız dar ekran projesinde')
    await page.goto('/')
    await settleAtToolbar(page)
    const toggle = page.getByRole('button', { name: /filtrele/i })
    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(toggle).toBeFocused()

    // Alan etiketi (odaklanamaz metin): panel açık kalır, etiketin select'i odak alır
    await page.locator('#filtreler .toolbar__field-label').first().tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('#filtreler .toolbar__select').first()).toBeFocused()

    // Devre dışı çip (bu veride sıfır kampanyalı kategori): panel açık kalır.
    // Playwright devre dışı öğeye tap() etmez → kutunun ortasına ham dokunuş.
    const disabledChip = page.locator('#filtreler .seg__chip:disabled').first()
    if ((await disabledChip.count()) > 0) {
      const box = await disabledChip.boundingBox()
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    }

    // Çubuğun DIŞINA (ızgaranın kenar boşluğu — etkileşimsiz) dokunmak kapatır
    const bar = await page.locator('#filtreler').boundingBox()
    const viewport = page.viewportSize()
    const outsideY = Math.min(bar.y + bar.height + 24, viewport.height - 4)
    const outsideHit = await page.evaluate(
      ([x, y]) => !document.getElementById('filtreler').contains(document.elementFromPoint(x, y)),
      [4, outsideY],
    )
    expect(outsideHit).toBe(true)
    await page.touchscreen.tap(4, outsideY)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  /** Akıştaki çubukta paneli açar; taban kurulana (2 kare) dek bekler, yapışma noktasını döner. */
  async function openPanelInFlow(page) {
    await page.emulateMedia({ reducedMotion: 'reduce' }) // Lenis yüklenmez, kaydırma anlık
    await page.goto('/')
    await settleAtToolbar(page)
    const toggle = page.getByRole('button', { name: /filtrele/i })
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await waitFrames(page, 4)
    const stickY = await toolbarStickY(page)
    expect(await page.evaluate(() => window.scrollY), 'çubuk akışta başlamalı').toBeLessThan(stickY)
    return { toggle, stickY }
  }

  test('filtre paneli: akıştan yapışığa TEK sıçrama (PageDown/End) içeriği eşikten fazla örterse kapanır', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'yalnız dar ekran projesinde')
    const { toggle, stickY } = await openPanelInFlow(page)
    await jumpTo(page, stickY + 2 * PANEL_SCROLL_CLOSE_PX)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  test('filtre paneli: kaydırma eşiği çubuğun YAPIŞTIĞI noktadan ölçülür, sıçramanın vardığı yerden değil', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'yalnız dar ekran projesinde')
    const { toggle, stickY } = await openPanelInFlow(page)
    const landing = stickY + PANEL_SCROLL_CLOSE_PX / 2
    await jumpTo(page, landing)
    await expect(toggle, 'eşik içinde: açık kalır').toHaveAttribute('aria-expanded', 'true')
    // Varış noktasından yalnız eşiğin 2/3'ü kadar daha — yapışma noktasından ise eşiği aşar
    await jumpTo(page, landing + (2 * PANEL_SCROLL_CLOSE_PX) / 3)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  test('filtre paneli: kısa ekranda Tab ile kontroller arasında gezinmek (odak kaydırması) KAPATMAZ', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'yalnız dar ekran projesinde')
    // 200px yükseklikte açık panel yapışık çubuğun altına sığmaz: alttaki kontrollere
    // Tab ile gelince tarayıcı sayfayı kaydırır (çubuk yapışık, kontrol yerinden oynamaz).
    await page.setViewportSize({ width: 412, height: 200 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await settleAtToolbar(page)
    const toggle = page.getByRole('button', { name: /filtrele/i })
    await toggle.focus()
    await page.keyboard.press('Enter')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await waitFrames(page, 4)
    const startY = await page.evaluate(() => window.scrollY)
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab')
      const inPanel = await page.evaluate(() =>
        document.getElementById('toolbar-panel').contains(document.activeElement),
      )
      if (!inPanel) break
      await waitFrames(page, 6)
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    }
    const travelled = (await page.evaluate(() => window.scrollY)) - startY
    expect(travelled, 'senaryo gerçekten eşikten uzun odak kaydırması üretmeli').toBeGreaterThan(
      PANEL_SCROLL_CLOSE_PX,
    )
  })

  for (const width of [320, 360, 375, 390]) {
    test(`açık filtre panelinde yatay taşma yok (${width}px)`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'yalnız dar ekran projesinde')
      await page.setViewportSize({ width, height: 800 })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/')
      await page.getByRole('button', { name: /filtrele/i }).click()
      const { scrollW, innerW, rightmost } = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        rightmost: Math.max(
          ...[...document.querySelectorAll('#filtreler .seg__chip, #filtreler .toolbar__select')].map(
            (el) => el.getBoundingClientRect().right,
          ),
        ),
      }))
      expect(scrollW).toBeLessThanOrEqual(innerW)
      expect(rightmost).toBeLessThanOrEqual(innerW)
    })
  }

  for (const width of [320, 360, 375, 390]) {
    test(`yatay taşma yok (${width}px)`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'yalnız dar ekran projesinde')
      await page.setViewportSize({ width, height: 800 })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/')
      await page.locator('.archive__details summary').click()
      const { scrollW, innerW } = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      }))
      expect(scrollW).toBeLessThanOrEqual(innerW)
    })
  }
})
