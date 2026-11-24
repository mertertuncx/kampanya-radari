import { test, expect } from '@playwright/test'
import { forceGLTier, trackGLFrames, glFramesDuring } from './gl-tier.js'

// Kampanya Evreni kartının yaşam döngüsü — girdi türüne göre (parmak, kalem, fare).
// Kaba işaretçide (Pixel 7) kart DOKUNUŞA aittir: işaretçinin tuvalden ayrılışı
// onu kapatmaz. İnce işaretçide (masaüstü) kart hover'a aittir: ayrılış kapatır.
// Azaltılmış hareket: sahne statik (oto-dönüş yok) → düğüm koordinatları kararlı,
// kart görünürlüğü tek karede hedefe atlar (geçiş yok). Sayfa yüklenmeden
// ÖNCE uygulanmalı (sahne kurulumda okur) → bağlam seçeneği, emulateMedia değil.
// Dosyanın sonunda hareket AÇIK iki yol: yazılım GPU (varsayılan statik yol —
// bu ortamın SwiftShader'ı) ve donanım GPU (sürekli döngü, gl-tier.js opt-in).
test.use({ contextOptions: { reducedMotion: 'reduce' } })
// Yükte (SwiftShader, 6 işçi + paralel koşular) sayfa yüklemesi + 3B chunk + font
// oturması tek başına 20 s'yi aşabiliyor → varsayılan 30 s test bütçesi yetmiyor.
test.describe.configure({ timeout: 60_000 })

/** Sahne yükleme/oturma yoklamalarının üst sınırı (yükte geç inen 3B chunk + font). */
const LOAD_TIMEOUT_MS = 40_000
/** Döngü yolunda gezegen hareket eder: nokta her denemede yeniden ölçülür. */
const OPEN_CARD_TIMEOUT_MS = 40_000
/** Tek denemede kartın açılması için bekleme (yükte kare aralığı saniyeleri bulur). */
const OPEN_CARD_TRY_MS = 5000
/** Statik yolda "park etti" ölçüm penceresi (bu sürede evren hiç kare çizmemeli). */
const IDLE_WINDOW_MS = 1000

const tip = (page) => page.locator('.cosmos__tip')

const FONT_CSS = 'link[rel="stylesheet"][href*="fonts.googleapis.com"]'

/**
 * Web fontu stil sayfasının (src/lib/fonts.js, script-ekli) yüklendiğini ya da
 * düştüğünü işaretler. Sayfa betiklerinden ÖNCE kurulur (olay kaçmasın); link
 * olayları kabarmaz → yakalama evresinde dinlenir.
 */
function trackFontCss() {
  const mark = (e) => {
    const t = e.target
    if (t instanceof HTMLLinkElement && t.rel === 'stylesheet' && t.href.includes('fonts.googleapis.com')) {
      window.__fontCss = e.type // 'load' | 'error'
    }
  }
  document.addEventListener('load', mark, true)
  document.addEventListener('error', mark, true)
}

/**
 * Yerleşim oturdu mu: font stil sayfası yüklendi/düştü, kullanılan yüzler indi.
 * Takas tuvalin ÜSTÜNDEKİ bant başlığını yeniden kırar (Pixel 7: tuval 24 px
 * yukarı) → takastan önce hesaplanan dokunuş noktası gezegenin altındaki
 * boşluğa düşüyor, kart hiç açılmıyordu. `offsetHeight` stili uygulatır →
 * gereken yüzlerin indirmesi başlar; en az biri sonuçlanmadan "hazır" sayılmaz.
 * Yüz durumuna bakılır, `document.fonts.status`a DEĞİL: WebKit'te yüzlerin bir
 * kısmı 'error' ile bitince küme durumu sonsuza dek 'loading' kalıyor.
 */
function fontsSettled(selector) {
  if (document.querySelector(selector) && !window.__fontCss) return false
  void document.body.offsetHeight
  const faces = [...document.fonts]
  if (faces.some((f) => f.status === 'loading')) return false
  return window.__fontCss !== 'load' || faces.some((f) => f.status === 'loaded' || f.status === 'error')
}

/** Sahnenin kabı art arda `frames` karede aynı yerde (başka geç kayma yok). */
function rectStable(frames) {
  return new Promise((resolve) => {
    let last = null
    let same = 0
    const tick = () => {
      const r = document.querySelector('.cosmos').getBoundingClientRect()
      const key = `${r.left},${r.top},${r.width},${r.height}`
      same = key === last ? same + 1 : 0
      last = key
      if (same >= frames) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

/** Sahneyi görünür alana al; WebGL yoksa (statik poster) testi atla. */
async function openCosmos(page) {
  await page.addInitScript(trackFontCss)
  await page.goto('/')
  const wrap = page.locator('.cosmos').first()
  await expect(async () => {
    await wrap.scrollIntoViewIfNeeded({ timeout: 2000 })
    await expect(wrap.locator('canvas, .cosmos__poster-node').first()).toBeAttached({ timeout: 2000 })
  }).toPass({ timeout: LOAD_TIMEOUT_MS })
  test.skip((await wrap.locator('canvas').count()) === 0, 'WebGL yok: statik poster çiziliyor')
  await expect(page.locator('.cosmos[data-ready="1"]')).toBeVisible({ timeout: LOAD_TIMEOUT_MS })
  // Dokunuş noktaları pill konumundan hesaplanır → yerleşim OTURMADAN ölçme.
  await page.waitForFunction(fontsSettled, FONT_CSS, { timeout: LOAD_TIMEOUT_MS })
  await page.evaluate(rectStable, 3)
}

/**
 * En büyük görünür gezegenin üzerinde, etiketinin (pill) hemen ALTINDA bir
 * istemci noktası. Pill transform'u = translate(-50%, -50% - lift) +
 * translate(hubX, hubY) (cosmos-frame projectPills) → lift en büyük olan
 * gezegen en büyük disktir; merkezin `lift` px altı pill'in dışında, diskin içinde.
 */
async function planetPoint(page) {
  const p = await page.evaluate(() => {
    const wrap = document.querySelector('.cosmos').getBoundingClientRect()
    const RE = /calc\(-50% - ([\d.]+)px\)\) translate\(([-\d.]+)px, ([-\d.]+)px\)/
    const best = [...document.querySelectorAll('.cosmos__pill')]
      .map((el) => {
        const m = RE.exec(el.style.transform)
        return m && { lift: +m[1], x: +m[2], y: +m[3], op: +el.style.opacity }
      })
      .filter((h) => h && h.op > 0.5 && h.x > 60 && h.x < wrap.width - 60 && h.y > 60 && h.y < wrap.height - 140)
      .sort((a, b) => b.lift - a.lift)[0]
    if (!best) return null
    const x = wrap.left + best.x
    const y = wrap.top + best.y + best.lift + 2
    const onCanvas = document.elementFromPoint(x, y)?.classList.contains('cosmos__canvas') ?? false
    return { x, y, onCanvas, above: wrap.top - 30, corner: { x: wrap.left + 8, y: wrap.top + 8 } }
  })
  expect(p, 'görünür bir gezegen bulunmalı').not.toBeNull()
  expect(p.onCanvas, 'nokta tuvalin kendisine düşmeli (pill/kart değil)').toBe(true)
  return p
}

/** Sahne bekleyen çizimi işlesin (azaltılmış harekette kart tek karede güncellenir). */
const settleFrames = (page) =>
  page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))),
  )

/** Ölçülmüş font takası kayması (Pixel 7: bant başlığı bir satır değişir). */
const LATE_SHIFT_PX = 24

/**
 * Sayfa başında (scrollY 0 → kaydırma çapası/scroll olayı yok), fare tuvalin
 * boş bir noktasında durur ve kıpırdar → uygulama kap ölçüsünü önbelleğe alır.
 */
async function restMouseOnCanvas(page) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await page.evaluate(rectStable, 3)
  const rest = await page.evaluate(() => {
    const r = document.querySelector('.cosmos').getBoundingClientRect()
    for (let y = r.top + 60; y < Math.min(r.bottom, innerHeight) - 40; y += 7) {
      for (let x = r.left + 30; x < r.right - 30; x += 7) {
        if (document.elementFromPoint(x, y)?.classList.contains('cosmos__canvas')) return { x, y }
      }
    }
    return null
  })
  expect(rest, 'tuvalde boş bir dinlenme noktası olmalı').not.toBeNull()
  await page.mouse.move(rest.x, rest.y)
  await page.mouse.move(rest.x + 3, rest.y + 3)
}

/**
 * Tuvalin ÜSTÜNDEKİ bant başlığı uzar (font takasıyla aynı etki): kap kayar,
 * kaydırma/yeniden boyut olayı OLMAZ. Kaymanın gerçekten olduğu doğrulanır.
 */
async function shiftAboveCanvas(page, px) {
  const moved = await page.evaluate(async (h) => {
    const top = () => document.querySelector('.cosmos').getBoundingClientRect().top
    const before = top()
    document.querySelector('.cosmos-band__lede').style.paddingBottom = `${h}px`
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    return { by: top() - before, scrollY: window.scrollY }
  }, px)
  expect(moved).toEqual({ by: px, scrollY: 0 })
}

/** CDP üzerinden kalem (pointerType 'pen') girdisi — yalnız Chromium. */
async function penOf(page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, x, y, extra = {}) =>
    cdp.send('Input.dispatchMouseEvent', { type, x, y, pointerType: 'pen', ...extra })
  return {
    move: (x, y) => send('mouseMoved', x, y),
    tap: async (x, y) => {
      await send('mouseMoved', x, y)
      await send('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 })
      await send('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 })
    },
  }
}

test.describe('Kampanya Evreni — dokunmatik öncelikli cihaz (kaba işaretçi)', () => {
  test.skip(({ isMobile }) => !isMobile, 'kaba işaretçi davranışı (mobil proje)')

  test('kalemle dokunulan kart, kalem menzilden çıkınca da açık kalır', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'kalem girdisi CDP gerektirir')
    await openCosmos(page)
    const pt = await planetPoint(page)
    const pen = await penOf(page)

    await pen.tap(pt.x, pt.y)
    await expect(tip(page)).toHaveAttribute('data-show', '1')
    await pen.move(pt.x, pt.above) // hover'lı kalem (S-Pen) tuvalden ayrılır
    await settleFrames(page)
    await expect(tip(page)).toHaveAttribute('data-show', '1')

    // Hover'sız kalem (iPad + Pencil): spec, pointerup'ın hemen ardından
    // pointerout/pointerleave gönderir — aynı diziyi yeniden üret.
    await pen.tap(pt.x, pt.y)
    await page.locator('.cosmos__canvas').evaluate((c) => {
      c.dispatchEvent(new PointerEvent('pointerout', { pointerType: 'pen', bubbles: true }))
      c.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'pen' }))
    })
    await settleFrames(page)
    await expect(tip(page)).toHaveAttribute('data-show', '1')
  })

  test('fareyle açılan karta CTA’ya kadar gidilir ve CTA firmayı seçer', async ({ page }) => {
    await openCosmos(page)
    const pt = await planetPoint(page)

    await page.mouse.click(pt.x, pt.y)
    await expect(tip(page)).toHaveAttribute('data-show', '1')
    const cta = page.locator('.cosmos__tip-cta')
    // Kısa kaba görünümde (iPhone 13: 390×664) alta yaslı kart katlamanın altında
    // kalabilir → önce görünüme al, kutuyu SONRA ölç (kaydırma kutuyu taşır).
    await cta.scrollIntoViewIfNeeded()
    const box = await cta.boundingBox()
    // CTA bandı tuvalin üstünde ayrı katman: ona gitmek tuvalden ayrılmaktır.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 })
    await settleFrames(page)
    await expect(tip(page)).toHaveAttribute('data-show', '1')

    // Locator tıklaması: görünürlük + isabet hedefi (yapışkan başlık örtmüyor) denetimi.
    await cta.click()
    await expect(page).toHaveURL(/[?&]firma=/)
    // Seçim sayfayı sonuçlara kaydırır (asenkron, düzeltme kaydırması dahil);
    // ekran dışı sahne çizimi durdurur → kartın kapandığı, sahneye geri dönünce
    // doğrulanır (uygulamanın kaydırması bitene dek yeniden denenir).
    const wrap = page.locator('.cosmos').first()
    await expect(wrap).not.toBeInViewport()
    await expect(async () => {
      await wrap.scrollIntoViewIfNeeded()
      await expect(tip(page)).toHaveAttribute('data-show', '0', { timeout: 1500 })
    }).toPass({ timeout: 15_000 })
  })

  test('parmakla açılan kart ayrılışta kalır, boş tuvale dokunuşla kapanır', async ({ page }) => {
    await openCosmos(page)
    const pt = await planetPoint(page)

    await page.touchscreen.tap(pt.x, pt.y) // pointerup → pointerout/pointerleave
    await settleFrames(page)
    await expect(tip(page)).toHaveAttribute('data-show', '1')

    await page.touchscreen.tap(pt.corner.x, pt.corner.y)
    await expect(tip(page)).toHaveAttribute('data-show', '0')
  })

  test('fare tuvalde dururken üstteki yerleşim kayarsa görünen gezegene tık yine kartını açar', async ({ page }) => {
    await openCosmos(page)
    await restMouseOnCanvas(page)
    await shiftAboveCanvas(page, LATE_SHIFT_PX)
    const pt = await planetPoint(page) // kaymadan SONRAKİ gerçek konum

    await page.mouse.click(pt.x, pt.y) // tek adım: tuvalden tuvale, giriş/çıkış olayı yok
    await expect(tip(page)).toHaveAttribute('data-show', '1')
  })
})

test.describe('Kampanya Evreni — masaüstü (ince işaretçi)', () => {
  test.skip(({ isMobile }) => isMobile, 'ince işaretçi davranışı (masaüstü proje)')

  test('fare hover kartı tuvalden ayrılınca kapanır', async ({ page }) => {
    await openCosmos(page)
    const pt = await planetPoint(page)

    await page.mouse.move(pt.x, pt.y, { steps: 4 })
    await expect(tip(page)).toHaveAttribute('data-show', '1')
    await page.mouse.move(pt.x, pt.above, { steps: 4 })
    await expect(tip(page)).toHaveAttribute('data-show', '0')
  })

  test('kalem hover kartı (Surface Pen) kalem ayrılınca kapanır', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'kalem girdisi CDP gerektirir')
    await openCosmos(page)
    const pt = await planetPoint(page)
    const pen = await penOf(page)

    await pen.move(pt.x - 4, pt.y)
    await pen.move(pt.x, pt.y)
    await expect(tip(page)).toHaveAttribute('data-show', '1')
    await pen.move(pt.x, pt.above)
    await expect(tip(page)).toHaveAttribute('data-show', '0')
  })

  test('fare tuvalde dururken üstteki yerleşim kayarsa görünen gezegene tık yine onu seçer', async ({ page }) => {
    await openCosmos(page)
    await restMouseOnCanvas(page)
    await shiftAboveCanvas(page, LATE_SHIFT_PX)
    const pt = await planetPoint(page)

    await page.mouse.click(pt.x, pt.y)
    await expect(page).toHaveURL(/[?&]firma=/)
  })
})

/**
 * Gezegenin kartını aç (dokunmatik: dokun; masaüstü: üzerine gel). Döngü yolunda
 * sahne döner → her deneme güncel noktayı ölçer; kart açılınca hover/dokunuş
 * oto-dönüşü durdurur (aynı nokta sonra da gezegenin üstündedir).
 * @returns {Promise<{x:number, y:number, above:number, corner:{x:number,y:number}}>}
 */
async function openCardOnPlanet(page, isMobile) {
  let pt = null
  await expect(async () => {
    pt = await planetPoint(page)
    if (isMobile) await page.touchscreen.tap(pt.x, pt.y)
    else await page.mouse.move(pt.x, pt.y, { steps: 4 })
    await expect(tip(page)).toHaveAttribute('data-show', '1', { timeout: OPEN_CARD_TRY_MS })
  }).toPass({ timeout: OPEN_CARD_TIMEOUT_MS })
  return pt
}

/**
 * Statik yol: evren intro'sunu bitirip PARK etti mi (gerçek koşul — bir pencere
 * boyunca hiç kare yok). Intro sürerken kamera yaklaşır → ölçülen nokta kayardı.
 */
async function cosmosParked(page) {
  await expect
    .poll(async () => (await glFramesDuring(page, IDLE_WINDOW_MS)).cosmos, {
      timeout: LOAD_TIMEOUT_MS,
      intervals: [0],
      message: 'statik yol: evren park etmedi (intro sonrası kare sürüyor)',
    })
    .toBe(0)
}

test.describe('Kampanya Evreni — hareket açık · yazılım GPU (varsayılan statik yol)', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } })
  test.beforeEach(async ({ page }) => {
    await forceGLTier(page, 'software')
    await trackGLFrames(page)
  })

  test('gezegen kartı açılır; ayrılış (fare) / boş tuvale dokunuş (parmak) kapatır', async ({ page, isMobile }) => {
    await openCosmos(page)
    await cosmosParked(page)
    const pt = await openCardOnPlanet(page, isMobile)

    if (isMobile) await page.touchscreen.tap(pt.corner.x, pt.corner.y)
    else await page.mouse.move(pt.x, pt.above, { steps: 4 })
    await expect(tip(page)).toHaveAttribute('data-show', '0')
  })

  test('kartın sigortacısı seçilir (masaüstü: gezegene tık, dokunmatik: CTA)', async ({ page, isMobile }) => {
    await openCosmos(page)
    await cosmosParked(page)
    const pt = await openCardOnPlanet(page, isMobile)

    if (isMobile) {
      const cta = page.locator('.cosmos__tip-cta')
      await cta.scrollIntoViewIfNeeded()
      await cta.click()
    } else {
      await page.mouse.click(pt.x, pt.y)
    }
    await expect(page).toHaveURL(/[?&]firma=/, { timeout: OPEN_CARD_TRY_MS })
  })
})

/**
 * Döngü yolunda kart KARE KARE söner (cosmos-frame updateTooltip: tipF ← tipF·0.8,
 * data-show '0' ≤ 0.02 → ~18 kare; 60 kare/s'te ~0.3 s). Yükte (SwiftShader,
 * 6 işçi) kare hızı 1–4/s'e iniyor → sabit 5 s'lik duvar saati bekleyişi
 * kırılgandı. Ölçüt ÇİZİLEN kare bütçesidir: bu kadar karede kapanmayan kart hata.
 */
const TIP_FADE_FRAME_BUDGET = 30
/** Kare bütçesinin duvar saati tavanı (yükte ~1 kare/s'in altı = başka bir sorun). */
const TIP_FADE_TIMEOUT_MS = 40_000

/** Sayfada çalışır: kartın görünürlüğü + evrenin şimdiye dek çizdiği kare sayısı. */
const tipAndFrames = () => ({
  show: document.querySelector('.cosmos__tip')?.dataset.show ?? null,
  frames: window.__glFrames.cosmos,
})

/**
 * Kart, evren TIP_FADE_FRAME_BUDGET kare daha çizmeden kapanmalı (gerçek koşul:
 * kare ilerler ama kart açık kalırsa hata; kare hiç ilerlemezse tavanda hata).
 */
async function expectTipClosesWithinBudget(page, label) {
  const start = (await page.evaluate(tipAndFrames)).frames
  let last = null
  await expect
    .poll(
      async () => {
        last = await page.evaluate(tipAndFrames)
        return last.show === '0' || last.frames - start >= TIP_FADE_FRAME_BUDGET
      },
      { timeout: TIP_FADE_TIMEOUT_MS, message: `${label}: ${TIP_FADE_TIMEOUT_MS} ms'de kart kapanmadı, kare bütçesi de dolmadı (döngü kare çizmiyor)` },
    )
    .toBe(true)
  expect(last.show, `${label}: kart ${last.frames - start} kare sonra hâlâ açık`).toBe('0')
}

test.describe('Kampanya Evreni — hareket açık · donanım GPU (döngü yolu, opt-in)', () => {
  // Sahne sürekli döner (intro + oto-dönüş) ve bu ortamda CPU'da çizilir: tek,
  // kısa test — kart hareketli sahnede de açılır ve ayrılışta kapanır.
  test.use({ contextOptions: { reducedMotion: 'no-preference' } })
  // Sınırlı ardışık bekleyişler: sahne (LOAD) + kart açılışı (OPEN_CARD) + sönüş (TIP_FADE).
  test.describe.configure({ timeout: 150_000 })
  test.beforeEach(async ({ page }) => {
    await forceGLTier(page, 'hardware')
    await trackGLFrames(page)
  })

  test('dönen sahnede gezegen kartı açılır; ayrılış / boş tuvale dokunuş kapatır', async ({ page, isMobile }) => {
    await openCosmos(page)
    await openCardOnPlanet(page, isMobile)

    if (!isMobile) {
      // Sahne döner: bant başlığına taşan bir etiket (pill) "üstteki" noktada olabilir →
      // fare kozmos bandının tamamen dışına (sayfa üst kenarı) çıkar.
      await page.mouse.move(2, 2, { steps: 4 })
      await expectTipClosesWithinBudget(page, 'döngü yolu (fare ayrılışı)')
      return
    }
    // Dokunmatik: kart kenara yaslıdır, sahne döner → her denemede gezegenlerden,
    // etiketlerden ve karttan EN UZAK boş tuval noktası yeniden seçilir (dokunuş
    // arada gelen bir gezegene düşerse kart açık kalır → bütçe dolar → yeni deneme).
    await expect(async () => {
      const spot = await page.evaluate(emptyCanvasSpot)
      expect(spot, 'tuvalde boş bir nokta olmalı').not.toBeNull()
      await page.touchscreen.tap(spot.x, spot.y)
      await expectTipClosesWithinBudget(page, 'döngü yolu (boş tuvale dokunuş)')
    }).toPass({ timeout: OPEN_CARD_TIMEOUT_MS + TIP_FADE_TIMEOUT_MS })
  })
})

/** Sayfada çalışır: tuvalin kendisine düşen, etiketlerden/karttan en uzak görünür nokta. */
function emptyCanvasSpot() {
  const wrap = document.querySelector('.cosmos').getBoundingClientRect()
  const avoid = [...document.querySelectorAll('.cosmos__pill, .cosmos__tip')].map((el) => {
    const r = el.getBoundingClientRect()
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }
  })
  let best = null
  const top = Math.max(wrap.top, 0) + 12
  const bottom = Math.min(wrap.bottom, innerHeight) - 12
  for (let y = top; y < bottom; y += 16) {
    for (let x = wrap.left + 12; x < wrap.right - 12; x += 16) {
      if (!document.elementFromPoint(x, y)?.classList.contains('cosmos__canvas')) continue
      const d = Math.min(...avoid.map((a) => Math.hypot(a.x - x, a.y - y)), Infinity)
      if (!best || d > best.d) best = { x, y, d }
    }
  }
  return best
}
