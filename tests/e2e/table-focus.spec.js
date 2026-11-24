import { test, expect } from '@playwright/test'

// "Tüm resmî veri" tablosu: yatay kaydırma kutusunda odak düzeltmesi
// (src/components/resmi/table-focus.js). İki sözleşme:
//  1. Klavye (Tab/Shift+Tab) odağı yapışkan ilk kolonun altında ya da kutunun sağ
//     kenarı dışında kalmaz (WCAG 2.4.11).
//  2. Fare/dokunuş odağı kutuyu KAYDIRMAZ: kenarda yarım görünen başlığa basınca
//     tablo yana zıplamaz ve tıklama aynı başlığa düşüp ilk seferde sıralar.

const HOLD_MS = 100 // gerçekçi basılı tutma; 30 ms'de de kayboluyordu
const MAX_STOPS = 40 // en geniş başlık satırı (Fonlar) 21 kolon
const EDGE_INSET_PX = 4 // kenardan bu kadar içeri basılır (yarım görünen kısım)

/** İki kare + kısa bekleme: rAF'teki odak düzeltmesi koşmuş olur. */
async function settle(page) {
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))),
  )
}

async function openTable(page, tabName) {
  await page.goto('/')
  await page.locator('.resmi__table-toggle').click()
  const box = page.locator('.dtable__scroll')
  await box.waitFor()
  await page.getByRole('button', { name: tabName, exact: true }).click()
  // Başlık satırı (kutunun üstü) yapışkan sayfa kromunun altında kalmasın: kutu
  // görünümün üst-orta bandına alınır, tıklama koordinatı gerçekten başlığa düşer.
  await box.evaluate((b) => {
    const top = window.scrollY + b.getBoundingClientRect().top - window.innerHeight * 0.4
    window.scrollTo({ top: Math.max(0, top), behavior: 'instant' })
  })
  await settle(page)
  return box
}

/**
 * Kenar tarafından kesilen (yarısı görünen) bir sıralama başlığı bulana dek kutuyu
 * adım adım kaydırır. `edge`: 'right' = kutunun sağ kenarından taşan, 'left' =
 * yapışkan ilk kolonun altına giren başlık. Basılacak nokta görünen kısımdadır.
 */
function findCutHeader({ edge, inset }) {
  const STEP_PX = 37
  const box = document.querySelector('.dtable__scroll')
  const innerLeft = box.getBoundingClientRect().left + box.clientLeft
  const innerRight = innerLeft + box.clientWidth
  const maxScroll = box.scrollWidth - box.clientWidth
  const ths = [...box.querySelectorAll('thead th')]
  // 0, STEP, 2·STEP … + en sağ uç (dar ekranda kaydırma payı bir adımdan kısa olabilir)
  const positions = [...Array.from({ length: Math.floor(maxScroll / STEP_PX) + 1 }, (_, i) => i * STEP_PX), maxScroll]
  for (const sl of positions) {
    box.scrollLeft = sl
    const leadRight = box.querySelector('thead th[data-sticky]')?.getBoundingClientRect().right ?? innerLeft
    for (const [index, th] of ths.entries()) {
      if (th.hasAttribute('data-sticky')) continue
      const r = th.querySelector('.dtable__sort').getBoundingClientRect()
      const y = r.top + r.height / 2
      if (edge === 'right' && r.left < innerRight - 20 && r.right > innerRight + inset)
        return { index, scrollLeft: box.scrollLeft, x: innerRight - inset, y }
      if (edge === 'left' && r.left < leadRight - inset && r.right > leadRight + 20)
        return { index, scrollLeft: box.scrollLeft, x: leadRight + inset, y }
    }
  }
  return null
}

/** Basılacak noktadaki öğe gerçekten hedef başlığın düğmesi mi? */
function hitsHeader({ index, x, y }) {
  const btn = document.querySelectorAll('.dtable__scroll thead th')[index].querySelector('.dtable__sort')
  return btn.contains(document.elementFromPoint(x, y))
}

/** Odak başlık satırında mı; öyleyse görünür bantta mı (ortası örtülmemiş, kenarlar içeride)? */
function probeHeaderFocus() {
  const box = document.querySelector('.dtable__scroll')
  const el = document.activeElement
  if (el === box) return { where: 'box' }
  if (!box.contains(el) || !el.closest('thead')) return { where: 'out' }
  const r = el.getBoundingClientRect()
  const innerLeft = box.getBoundingClientRect().left + box.clientLeft
  const innerRight = innerLeft + box.clientWidth
  const lead = box.querySelector('thead th[data-sticky]')
  const sticky = el.closest('th').hasAttribute('data-sticky')
  const leadRight = lead && !sticky ? lead.getBoundingClientRect().right : innerLeft
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
  const widerThanBand = r.width > innerRight - leadRight
  const clear =
    Boolean(hit && el.contains(hit)) &&
    r.left >= leadRight - 0.5 &&
    (r.right <= innerRight + 0.5 || widerThanBand)
  return { where: 'thead', label: el.textContent.trim(), clear, left: Math.round(r.left), leadRight: Math.round(leadRight) }
}

/** Görünen veri satırlarında `index`. kolonun metni (baş hücrede açıcı düğme hariç), sırasıyla. */
function columnTexts(index) {
  return [...document.querySelectorAll('.dtable__scroll tbody tr:not(.dtable__detail)')].map((tr) => {
    const td = tr.children[index]
    return (td.querySelector('.dtable__lead-txt') ?? td).textContent.trim()
  })
}

/** Tarayıcının KENDİ Türkçe harmanlamasıyla A→Z (tablo localeCompare(…, 'tr') kullanır). */
function trSorted(texts) {
  return [...texts].sort(new Intl.Collator('tr').compare)
}

async function pressAt(page, { x, y }, hasTouch) {
  if (hasTouch) {
    await page.touchscreen.tap(x, y)
    return
  }
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(HOLD_MS)
  await page.mouse.up()
}

test.describe('resmî veri tablosu — yatay kutuda odak', () => {
  // Her test sayfanın dibindeki tabloda onlarca Tab/Shift+Tab + iki karelik oturma yapar
  // (Fonlar: 21 kolon × 2 yön). Yükte (SwiftShader, 6 işçi) kareler 0.25–0.9 s'ye çıkıyor →
  // 30 s bütçe aşılıyordu (6/60). Bütçe 3×; ölçülen sözleşme aynı.
  test.slow()

  for (const tabName of ['Şirketler', 'Fonlar']) {
    for (const edge of ['right', 'left']) {
      test(`${tabName}: ${edge === 'right' ? 'sağ kenardan taşan' : 'yapışkan kolonun altına giren'} başlığa fare/dokunuş — ilk basışta sıralar, tablo zıplamaz`, async ({
        page,
        hasTouch,
      }) => {
        const box = await openTable(page, tabName)
        const target = await page.evaluate(findCutHeader, { edge, inset: EDGE_INSET_PX })
        test.skip(!target, `${tabName}: bu genişlikte ${edge} kenarında kesilen başlık yok`)
        await page.evaluate(() => document.activeElement?.blur?.())
        await settle(page)
        expect(await page.evaluate(hitsHeader, target), 'basılan nokta başlığın görünen kısmı').toBe(true)

        const th = box.locator('thead th').nth(target.index)
        const sortBefore = await th.getAttribute('aria-sort')
        await pressAt(page, target, hasTouch)
        await settle(page)

        await expect(th).not.toHaveAttribute('aria-sort', sortBefore)
        expect(await box.evaluate((b) => b.scrollLeft)).toBe(target.scrollLeft)
      })
    }
  }

  // Eskiden metin kolonu da ilk tıklamada AZALAN sıralıyordu ("Şirket" → Zurich ilk).
  // Klavyeyle (Enter) etkinleştirilir: yatay kutuda kenardaki başlığa fare tıklaması
  // yapışkan kolona düşebilir — o sözleşme yukarıdaki testlerde ayrıca sınanır.
  test('sıralama yönü: metin kolonu ilk etkinleştirmede A→Z (Türkçe), sayı kolonu büyükten küçüğe', async ({
    page,
  }) => {
    const box = await openTable(page, 'Şirketler')
    const header = (name) => box.locator('thead th').filter({ has: page.getByRole('button', { name }) })
    const activate = async (name) => {
      await box.getByRole('button', { name }).focus()
      await page.keyboard.press('Enter')
    }
    const company = 'Şirket'
    const fund = /^(Gönüllü )?BES fonu \(EGM\)$/
    await expect(header('Katılımcı')).toHaveAttribute('aria-sort', 'descending')
    await expect(header(company)).toHaveAttribute('aria-sort', 'none')

    await activate(company)
    await expect(header(company)).toHaveAttribute('aria-sort', 'ascending')
    await expect(header('Katılımcı')).toHaveAttribute('aria-sort', 'none')
    const asc = await page.evaluate(columnTexts, 0)
    expect(asc.length).toBeGreaterThan(5)
    expect(asc).toEqual(await page.evaluate(trSorted, asc))

    await activate(company)
    await expect(header(company)).toHaveAttribute('aria-sort', 'descending')
    expect(await page.evaluate(columnTexts, 0)).toEqual([...asc].reverse())

    await activate(fund)
    await expect(header(fund)).toHaveAttribute('aria-sort', 'descending')
    await expect(header(company)).toHaveAttribute('aria-sort', 'none')
    await activate(fund)
    await expect(header(fund)).toHaveAttribute('aria-sort', 'ascending')

    await page.getByRole('button', { name: 'Fonlar', exact: true }).click()
    const fundName = 'Fon adı'
    await activate(fundName)
    await expect(header(fundName)).toHaveAttribute('aria-sort', 'ascending')
    const index = await header(fundName).evaluate((th) => [...th.parentElement.children].indexOf(th))
    const names = await page.evaluate(columnTexts, index)
    expect(names.length).toBeGreaterThan(50)
    expect(names).toEqual(await page.evaluate(trSorted, names))
  })

  for (const tabName of ['Şirketler', 'Fonlar', 'Sektör']) {
    test(`${tabName}: Tab/Shift+Tab ile gelinen başlık yapışkan kolonun altında ya da kenar dışında kalmaz`, async ({
      page,
    }) => {
      const box = await openTable(page, tabName)
      await page.locator('.dtable-wrap__csv').focus()
      await box.evaluate((b) => {
        b.scrollLeft = 0
      })
      const stops = []
      for (let i = 0; i < MAX_STOPS; i++) {
        await page.keyboard.press('Tab')
        await settle(page)
        const p = await page.evaluate(probeHeaderFocus)
        if (p.where === 'box') continue
        if (p.where !== 'thead') break
        stops.push(p)
      }
      const forward = stops.length
      for (let i = 0; i < MAX_STOPS; i++) {
        await page.keyboard.press('Shift+Tab')
        await settle(page)
        const p = await page.evaluate(probeHeaderFocus)
        if (p.where !== 'thead') break
        stops.push(p)
      }
      expect(forward, 'Tab başlık satırına girer').toBeGreaterThan(1)
      expect(stops.length, 'Shift+Tab başlık satırında geri gezer').toBeGreaterThan(forward)
      expect(stops.filter((s) => !s.clear)).toEqual([])
    })
  }
})
