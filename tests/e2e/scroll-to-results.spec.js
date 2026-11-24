import { test, expect } from '@playwright/test'

// "Sonuçlara kaydır" (kapsam düğümü "kampanyalarını listele", kategori çipi, 3B
// evren seçimi, "Kampanya listesine atla" bağlantısı → scrollToId) TEK hareket olmalı ve kromun YAPIŞIK son hâline inmeli.
// Kök nedenler:
//  1) Tetiğin klavye focusin'inden sonraki 4 karelik odak-oturtma döngüsü (MotionProvider)
//     programatik kaydırmayı tetiğe GERİ çekiyordu; ~170–300 ms sonra sonuç başlığının
//     odaklanması ikinci kez (en küçük kaydırmayla, başlığı görünümün DİBİNE) kaydırıyordu.
//     scrollToId artık döngüyü keser.
//  2) İniş payı yapışmamış çubuğu da sayıyordu: başlık 61 → çubuk 77 → ızgara 149 (16px
//     nefes başlık ile çubuk ARASINDA). Artık: çubuk sticky top'unda, ızgara hemen altında.
//  3) Lenis yolu bayat kaydırma sınırına (~250 ms gecikmeli) takılabiliyordu → resize().

// Paralel + yazılım WebGL koşusunda rAF aç kalabiliyor: kaydırma izleri uzun sürer.
// Ölçüm (SwiftShader, 6 işçi): masaüstünde hareket açıkken sayfa tepesi hero aurora +
// 3B evren yüzünden 0.7–1.7 kare/s'e düşüyor (tek sayfada 10 kare/s; RM'de 60).
test.describe.configure({ timeout: 60_000 })

const DESKTOP = { width: 1280, height: 800 }
/** Odak, iniş DURDUKTAN sonra sonuç başlığına taşınır; uygulamanın kendi tavanı 5 s
 *  (page-scroll.js SMOOTH_SETTLE_MAX_MS) + yükte seyrek kare → varsayılan 5 s'lik bekleme
 *  onunla yarışıyordu. Sabit bekleme DEĞİL, taşımanın üst sınırı (app.spec.js ile aynı). */
const FOCUS_AFTER_GLIDE_TIMEOUT_MS = 15_000
/** Yerleşim oturma yoklamalarının üst sınırı (yükte geç inen 3B/sosyal bölümler). */
const LAYOUT_POLL_TIMEOUT_MS = 30_000
/** Kaydırma adımı bundan küçükse "hareketsiz" sayılır (Lenis kuyruğu / alt-piksel). */
const STEP_PX = 2
/** Bu kadar ardışık hareketsiz kare = ilk kaydırma bitti. */
const STILL_FRAMES = 12
const ROUNDING_PX = 2

async function open(page, { isMobile, lenis }) {
  // Harici font isteği reddedilir: bu ortamda TLS hatası saniyeler sonra geliyor ve geç font
  // takası ölçüm SIRASINDA yerleşimi kaydırıyordu (ölçülen şey tetiğin kaydırması, font değil).
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort())
  if (!isMobile) await page.setViewportSize(DESKTOP)
  await page.goto('/')
  await expect(page.locator('article.card').first()).toBeAttached()
  // Lenis dinamik chunk'tır: yükte iniş 5 s'yi aşabiliyor (varsayılan bekleme).
  if (lenis) await expect(page.locator('html')).toHaveClass(/\blenis\b/, { timeout: 20_000 })
  // networkidle beklenmez (harici font istekleri yükte asılı kalabiliyor); bunun yerine
  // geç yerleşen bölümler (kozmos, sosyal görseller) oturana dek ölçüm beklenir.
  let last = ''
  let streak = 0
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => `${document.getElementById('kampanyalar').offsetTop}|${document.body.scrollHeight}`)
        streak = now === last ? streak + 1 : 0
        last = now
        return streak >= 2
      },
      { intervals: [250], timeout: LAYOUT_POLL_TIMEOUT_MS },
    )
    .toBe(true)
}

/** Her karede scrollY kaydını başlatır (ilk örnek ANINDA: RM'de kaydırma ilk kareden önce biter). */
const startTrace = (page) =>
  page.evaluate(() => {
    window.__ys = [window.scrollY]
    window.__movedAt = performance.now()
    window.__stillFrames = 0
    window.__tracing = true
    const tick = () => {
      const y = window.scrollY
      const moved = Math.abs(y - window.__ys[window.__ys.length - 1]) >= 1
      if (moved) window.__movedAt = performance.now()
      window.__stillFrames = moved ? 0 : window.__stillFrames + 1
      window.__ys.push(y)
      if (window.__tracing) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })

/**
 * Kayıt, sayfa hareketsiz kalana dek sürer: ≥ 800 ms VE ≥ 30 kare. İkisi birden:
 * yazılım WebGL'li paralel koşuda rAF saniyelerce aç kalabiliyor (1 sn'de 6 kare)
 * — yalnız süreye bakmak kaydırma daha başlamadan "durdu" derdi.
 */
async function stopTraceWhenStill(page) {
  await expect
    .poll(
      () => page.evaluate(() => performance.now() - window.__movedAt > 800 && window.__stillFrames >= 30),
      { timeout: 40_000 },
    )
    .toBe(true)
  return page.evaluate(() => {
    window.__tracing = false
    return window.__ys
  })
}

/**
 * Kaydırma izinin biçimi: yön dönüşleri (ileri → geri) ve ilk hareket OTURDUKTAN
 * sonraki yol (ikinci düzeltme kaydırması). Tek hareket = 0 dönüş, ~0 geç yol.
 */
function scrollShape(ys) {
  let dir = 0
  let reversals = 0
  let still = 0
  let moved = false
  let settled = false
  let lateTravel = 0
  for (let i = 1; i < ys.length; i++) {
    const d = ys[i] - ys[i - 1]
    if (Math.abs(d) <= STEP_PX) {
      still += 1
      if (moved && still >= STILL_FRAMES) settled = true
      continue
    }
    still = 0
    if (settled) lateTravel += Math.abs(d)
    moved = true
    if (dir && Math.sign(d) !== dir) reversals += 1
    dir = Math.sign(d)
  }
  return { reversals, lateTravel, moved }
}

/** İniş geometrisi: çubuk sticky top'unda (yapışık), ızgara çubuğun hemen altında. */
async function expectStuckLanding(page) {
  const g = await page.evaluate(() => {
    const tb = document.getElementById('filtreler')
    const r = tb.getBoundingClientRect()
    return {
      headerBottom: document.querySelector('.site-header').getBoundingClientRect().bottom,
      stickyTop: parseFloat(getComputedStyle(tb).top),
      tbTop: r.top,
      tbBottom: r.bottom,
      grid: document.getElementById('kampanyalar').getBoundingClientRect().top,
    }
  })
  // Eskiden: başlık 61 → (16px şerit) → çubuk 77 → ızgara 149.
  expect(Math.abs(g.tbTop - g.stickyTop), 'çubuk yapışık (sticky top)').toBeLessThanOrEqual(1.5)
  expect(g.tbTop, 'başlık ile çubuk arasında şerit yok').toBeLessThanOrEqual(g.headerBottom)
  expect(Math.abs(g.grid - g.tbBottom), 'ızgara çubuğun hemen altında').toBeLessThanOrEqual(ROUNDING_PX)
}

/**
 * Kapsam ağının ilk düğümünü görünüme alır (tetik ekran içinde, ızgara aşağıda) ve
 * konum oturana dek bekler: üstteki 3B evren (yazılım WebGL'de yükte geç) yerleşimi
 * kaydırabilir, Lenis anlık kaydırmayı bir sonraki karelerde benimser — iz bunlardan
 * önce başlarsa tetiğin işi olmayan bir geri adım ölçülürdü.
 */
async function coverageNode(page) {
  const node = page.locator('.coverage button.node').first()
  await node.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  let last = ''
  let streak = 0
  await expect
    .poll(
      async () => {
        const now = await node.evaluate((el) => {
          const busy = document.documentElement.classList.contains('lenis-scrolling')
          return `${Math.round(el.getBoundingClientRect().top)}|${Math.round(window.scrollY)}|${busy}`
        })
        streak = now === last && !now.endsWith('true') ? streak + 1 : 0
        last = now
        // Zaman aşımında son okuma (düğüm üstü | scrollY | Lenis meşgul) iletide görünsün.
        return streak >= 3 ? 'oturdu' : `bekliyor: ${now}`
      },
      { intervals: [200], timeout: LAYOUT_POLL_TIMEOUT_MS },
    )
    .toBe('oturdu')
  return node
}

for (const motion of ['no-preference', 'reduce']) {
  test.describe(`Sonuçlara kaydırma tek hareket (${motion === 'reduce' ? 'azaltılmış hareket' : 'hareket açık'})`, () => {
    test.use({ contextOptions: { reducedMotion: motion } })
    const lenisFor = (isMobile) => motion === 'no-preference' && !isMobile

    test('kapsam düğümü — odaklanır odaklanmaz Enter: geri çekilme yok, ikinci kaydırma yok', async ({
      page,
      isMobile,
    }) => {
      await open(page, { isMobile, lenis: lenisFor(isMobile) })
      const node = await coverageNode(page)
      await startTrace(page)
      // Odak + Enter aynı karelerde: eskiden 4 karelik odak-oturtma döngüsü tetiği geri çekiyordu.
      await node.focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('#kampanyalar-baslik')).toBeFocused({ timeout: FOCUS_AFTER_GLIDE_TIMEOUT_MS })
      const shape = scrollShape(await stopTraceWhenStill(page))
      expect(shape.moved).toBe(true)
      expect(shape.reversals, 'yön dönüşü (tetiğe geri çekilme)').toBe(0)
      expect(shape.lateTravel, 'ilk iniş oturduktan sonraki yol').toBeLessThanOrEqual(ROUNDING_PX)
      await expectStuckLanding(page)
    })

    test('kapsam düğümü — fare/dokunuş: tek hareket, yapışık iniş', async ({ page, isMobile }) => {
      await open(page, { isMobile, lenis: lenisFor(isMobile) })
      const node = await coverageNode(page)
      await startTrace(page)
      await node.click()
      await expect(page.locator('#kampanyalar-baslik')).toBeFocused({ timeout: FOCUS_AFTER_GLIDE_TIMEOUT_MS })
      const shape = scrollShape(await stopTraceWhenStill(page))
      expect(shape.reversals).toBe(0)
      expect(shape.lateTravel).toBeLessThanOrEqual(ROUNDING_PX)
      await expectStuckLanding(page)
    })

    // Sayfa başından, ön-gezinme YOK: üstteki ertelenmiş bölümler yol sırasında açılsa da
    // iniş canlı hedefe oturur. Eski iniş (--sticky-h + 16) çubuğu yapışmadan durdurup
    // 16px şeridi başlık ile çubuk ARASINA koyuyordu.
    test('atlama bağlantısı (Tab → Enter, sayfa başından): tek hareket, yapışık iniş', async ({
      page,
      isMobile,
      browserName,
    }) => {
      await open(page, { isMobile, lenis: lenisFor(isMobile) })
      const skip = page.getByRole('link', { name: 'Kampanya listesine atla' })
      // WebKit (Safari varsayılanı): Tab bağlantıları atlar → bağlantı doğrudan odaklanır;
      // ölçülen şey Enter sonrası iniş.
      if (browserName === 'webkit') await skip.focus()
      else await page.keyboard.press('Tab')
      await expect(skip).toBeFocused()
      await startTrace(page)
      await skip.press('Enter')
      await expect(page.locator('#kampanyalar-baslik')).toBeFocused({ timeout: FOCUS_AFTER_GLIDE_TIMEOUT_MS })
      const shape = scrollShape(await stopTraceWhenStill(page))
      expect(shape.moved).toBe(true)
      expect(shape.reversals, 'yön dönüşü').toBe(0)
      expect(shape.lateTravel, 'odak taşındıktan sonra ikinci kaydırma').toBeLessThanOrEqual(ROUNDING_PX)
      await expectStuckLanding(page)
    })

    test('kategori çipi (çubuk akışta, ızgaranın üstünde): yapışık iniş, şerit yok', async ({
      page,
      isMobile,
    }) => {
      await open(page, { isMobile, lenis: lenisFor(isMobile) })
      await page.evaluate(() => {
        const tb = document.getElementById('filtreler')
        window.scrollTo({ top: tb.getBoundingClientRect().top + window.scrollY - 300, behavior: 'instant' })
      })
      await page.waitForTimeout(300)
      if (isMobile) {
        await page.locator('.toolbar__toggle').click()
        await expect(page.locator('.toolbar__panel')).toHaveAttribute('data-open', 'true')
      }
      await startTrace(page)
      await page.locator('.seg__chip').nth(1).click()
      // Filtre View Transition'ın güncelleme geri çağrısında işlenir (eski kare yakalandıktan
      // SONRA): yükte varsayılan 5 s doluyordu (tam koşu 1/4).
      await expect(page).toHaveURL(/[?&]kat=/, { timeout: FOCUS_AFTER_GLIDE_TIMEOUT_MS })
      const shape = scrollShape(await stopTraceWhenStill(page))
      expect(shape.reversals).toBe(0)
      expect(shape.lateTravel).toBeLessThanOrEqual(ROUNDING_PX)
      await expectStuckLanding(page)
    })
  })
}

test.describe('Lenis: bayat kaydırma sınırı inişi kırpmaz', () => {
  test.skip(({ isMobile }) => isMobile, 'Lenis yalnız ince işaretçide kurulur')

  test('belge az önce uzadıysa (Lenis sınırı ~250ms gecikmeli) iniş yine tam', async ({ page, isMobile }) => {
    await open(page, { isMobile, lenis: true })
    // Tek kampanyalı bir sigortacıya süz: ızgara kısa, belge sonu ızgaraya yakın.
    const single = page.locator('.coverage button.node[aria-label*=" 1 kampanya"]').first()
    test.skip((await single.count()) === 0, 'tek kampanyalı düğüm yok')
    await single.evaluate((el) => el.click())
    await expect(page.locator('#kampanyalar-baslik')).toBeFocused({ timeout: FOCUS_AFTER_GLIDE_TIMEOUT_MS })
    await page.waitForTimeout(500)
    // Izgaradan sonrasını gizle → Lenis sınırı küçülür (gecikmeli ölçüm oturur).
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('#kampanyalar ~ *, footer')) el.style.display = 'none'
      window.scrollTo({ top: 0, behavior: 'instant' })
    })
    await page.waitForTimeout(700)
    // Aynı görevde geri aç + aynı düğüm: hedef bayat sınırın ötesinde.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('#kampanyalar ~ *, footer')) el.style.display = ''
      document.querySelector('.coverage button.node[aria-label*=" 1 kampanya"]').click()
    })
    await startTrace(page)
    await stopTraceWhenStill(page)
    await expectStuckLanding(page)
  })
})

// Yenileme (F5): kayıt varsa konumu sayfa kendisi geri yükler (scrollRestoration
// 'manual', page-scroll.js). Kök neden: Chrome kendi PİKSEL konumunu load olayında
// YENİDEN uyguluyordu; F5'ten önceki sayfa dipte daha kısaysa (ızgara henüz boşta
// önceden çizilmemiş) o piksel artık dip değildi → dip gösterildikten sonra (≤ 2.9 s)
// sayfa 1.0–2.4k px yukarı sıçrıyordu (ya da hiç dibe inmiyordu).
const SELECTOR_PRERENDERED = '.campaign-grid__cells[data-prerendered]'
const HOLD_LOAD_PATH = '/__f5-hold-load.gif'
/** Yenilemeyi işaretler (sessionStorage): WebKit init betiği koşarken navigation girdisi
 *  henüz yok — performance.getEntriesByType('navigation') tipi orada okunamıyor. */
const RELOAD_FLAG = '__e2e-f5-reload'
const PIXEL_GIF = Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64')

/** Yalnız işaretli yenilemede (reloadTraced): kare başına [t, scrollY, maxY, bölüm üstleri?] + load
 *  anı; isteğe bağlı load olayı bir görselle bekletilir (load'u inişten SONRAYA almak için).
 *  `marks`: her karede bölüm (section[id], footer) görünüm üstleri — GÖRSEL kararlılık için
 *  (scroll anchoring scrollY'yi oynatır ama içerik yerinde kalır). */
const traceReload = (page, { holdLoad = false, marks = false } = {}) =>
  page.addInitScript(
    ({ hold, holdPath, withMarks, flag }) => {
      if (window.sessionStorage.getItem(flag) !== '1') return
      const f5 = { frames: [], loadAt: -1, movedAt: performance.now(), stillFrames: 0, done: false }
      window.__f5 = f5
      addEventListener('load', () => {
        f5.loadAt = Math.round(performance.now())
      })
      if (hold) {
        document.addEventListener('DOMContentLoaded', () => {
          const img = document.createElement('img')
          img.alt = ''
          img.hidden = true
          img.src = holdPath
          document.body.appendChild(img)
        })
      }
      const tick = () => {
        const y = Math.round(window.scrollY)
        const max = document.documentElement.scrollHeight - window.innerHeight
        const last = f5.frames[f5.frames.length - 1]
        const moved = !last || last[1] !== y || last[2] !== max
        if (moved) f5.movedAt = performance.now()
        f5.stillFrames = moved ? 0 : f5.stillFrames + 1
        const tops = {}
        if (withMarks) {
          for (const el of document.querySelectorAll('section[id], footer')) {
            tops[el.id || 'footer'] = Math.round(el.getBoundingClientRect().top)
          }
        }
        f5.frames.push([Math.round(performance.now()), y, max, tops])
        if (!f5.done) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    },
    { hold: holdLoad, holdPath: HOLD_LOAD_PATH, withMarks: marks, flag: RELOAD_FLAG },
  )

/** İzli yenileme: işaret konur, yanıt gelir gelmez döner (load bekletilebilir). */
async function reloadTraced(page) {
  await page.evaluate((flag) => window.sessionStorage.setItem(flag, '1'), RELOAD_FLAG)
  await page.reload({ waitUntil: 'commit' })
}

/** load bekletme görseli: `release()` çağrılana dek yanıt verilmez. */
async function holdLoadEvent(page) {
  let release = () => {}
  const released = new Promise((resolve) => {
    release = resolve
  })
  await page.route(`**${HOLD_LOAD_PATH}`, async (route) => {
    await released
    await route.fulfill({ status: 200, contentType: 'image/gif', body: PIXEL_GIF })
  })
  return release
}

/** Yenileme izi "oturdu": load'dan ve son hareketten bu kadar ms sonra... */
const RELOAD_STILL_MS = 800
/** ...ve en az bu kadar kare hareketsiz (kare aç kalırken süre tek başına "durdu" demesin). */
const RELOAD_STILL_FRAMES = 5

/**
 * load geçti, iz ≥ RELOAD_STILL_MS load sonrasını kapsıyor ve sayfa ≥ RELOAD_STILL_MS VE
 * ≥ RELOAD_STILL_FRAMES kare hareketsiz. Süre esastır, kare sayısı alt sınır: eskiden 30
 * kare isteniyordu — yükte (masaüstü, sayfa tepesinde yazılım WebGL, ~1 kare/s) bu tek
 * başına ≥ 30 s sürüyor ve test bunu iki kez bekliyordu ('sabit=1 kare, 1159 ms').
 */
async function settledReloadTrace(page) {
  await expect
    .poll(
      () =>
        page.evaluate(
          ([stillMs, stillFrames]) => {
            const f5 = window.__f5
            const now = performance.now()
            if (!f5) return 'iz yok'
            const settled =
              f5.loadAt >= 0 && now - f5.loadAt > stillMs && now - f5.movedAt > stillMs && f5.stillFrames >= stillFrames
            if (settled) return 'oturdu'
            // Zaman aşımında neyin beklendiği iletide görünsün.
            const last = f5.frames[f5.frames.length - 1] ?? []
            return `bekliyor: load=${f5.loadAt} sabit=${f5.stillFrames} kare, ${Math.round(now - f5.movedAt)} ms; son=${last.slice(0, 3).join('/')}`
          },
          [RELOAD_STILL_MS, RELOAD_STILL_FRAMES],
        ),
      { timeout: 30_000 },
    )
    .toBe('oturdu')
  return page.evaluate(() => {
    window.__f5.done = true
    return { frames: window.__f5.frames, loadAt: window.__f5.loadAt }
  })
}

/** Dip "oturdu" sayılmadan önce süreye EK olarak beklenen kare sayısı. */
const BOTTOM_SETTLE_FRAMES = 5

/**
 * Dipte ve belge artık büyümüyor (dipteki ertelenmiş gövde açılınca belge uzar). Süre
 * YETMEZ: yükte (6 işçi, yazılım GL) bir kare 250 ms'yi aşıyor; ertelenmiş gövdenin
 * görünürlüğü bir kare SONRA işlendiğinden dip "oturdu" sanılıp gövde F5'ten saniyeler
 * önce kullanıcının ALTINDA açılıyordu (ölçüm: 12372/12372'de "oturdu" → sonra 13671).
 */
async function goToBottom(page) {
  await expect
    .poll(
      () =>
        page.evaluate(async (frames) => {
          const max = () => document.documentElement.scrollHeight - window.innerHeight
          const before = document.documentElement.scrollHeight
          window.scrollTo({ top: max(), behavior: 'instant' })
          await new Promise((r) => setTimeout(r, 250))
          for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(r))
          return window.scrollY >= max() - 1 && document.documentElement.scrollHeight === before
        }, BOTTOM_SETTLE_FRAMES),
      { intervals: [100], timeout: 15_000 },
    )
    .toBe(true)
  return page.evaluate(() => Math.round(window.scrollY))
}

/**
 * Dip izinin biçimi (inişten sonra): en büyük YUKARI sıçrama (dipte değilken) ve
 * dipten uzakta geçen en uzun ardışık kare dizisi. Büyüyen karede rAF örneği
 * ResizeObserver düzeltmesinden ÖNCE alınır (o kare boyanmadan düzelir) → 1 kare tolere.
 */
function bottomShape(frames) {
  const gap = (f) => f[2] - f[1]
  const land = frames.findIndex((f) => f[1] > 0 && gap(f) <= ROUNDING_PX)
  let jumpBack = 0
  let offRun = 0
  let longestOff = 0
  for (let i = land + 1; land >= 0 && i < frames.length; i++) {
    const off = gap(frames[i]) > ROUNDING_PX
    if (off) jumpBack = Math.max(jumpBack, frames[i - 1][1] - frames[i][1])
    offRun = off ? offRun + 1 : 0
    longestOff = Math.max(longestOff, offRun)
  }
  return { landAt: land >= 0 ? frames[land][0] : null, jumpBack, longestOff, last: frames[frames.length - 1] }
}

/** Hata iletisi için izin özeti: yalnız değişen kareler (t:y/max), ilk 40. */
function traceSummary(frames, loadAt) {
  const changes = frames.filter((f, i) => i === 0 || f[1] !== frames[i - 1][1] || f[2] !== frames[i - 1][2])
  return `load@${loadAt} ${changes
    .slice(0, 40)
    .map((f) => `${f[0]}:${f[1]}/${f[2]}`)
    .join(' ')}`
}

function expectStaysAtBottom({ frames, loadAt }, bottomY) {
  const s = bottomShape(frames)
  const trace = traceSummary(frames, loadAt)
  expect(s.landAt, `dibe iniş — ${trace}`).not.toBeNull()
  expect(s.last[0], 'iz load olayının ötesini kapsar').toBeGreaterThan(loadAt)
  expect(s.jumpBack, `inişten sonra yukarı sıçrama (eskiden 1.0–2.4k px, load anında) — ${trace}`).toBeLessThanOrEqual(
    ROUNDING_PX,
  )
  expect(s.longestOff, `dipten uzakta kalan ardışık kare — ${trace}`).toBeLessThanOrEqual(1)
  expect(s.last[2] - s.last[1], `son konumun dibe uzaklığı — ${trace}`).toBeLessThanOrEqual(ROUNDING_PX)
  // Sayfa boyu yenilemede farklı çıkabilir (önceden çizilmemiş ızgara: +~2.4k px): niyet "dip".
  expect(s.last[1]).toBeGreaterThan(bottomY - 200)
}

/** İnişten sonra görünüm tepesini içeren bölümün (son karede üstü ≤ 1) en büyük görsel kayması. */
function sectionDrift(frames) {
  const last = frames[frames.length - 1][3]
  const ref = Object.keys(last)
    .filter((id) => last[id] <= 1)
    .sort((a, b) => last[b] - last[a])[0]
  const px = ref ? Math.max(...frames.map((f) => (f[3][ref] === undefined ? 0 : Math.abs(f[3][ref] - last[ref])))) : 0
  return { ref, px }
}

/** Masaüstünde Lenis kurulana dek beklenir (yenilemede Lenis yolu da sınanır); yavaş motorda
 *  (WebKit/Windows, paralel) dinamik Lenis importu 5 s'yi aşabildiğinden süre burada uzun. */
async function openForReload(page, isMobile) {
  // Harici font isteği (bu ortamda SSL hatası) yükte asılı kalıp load olayını 30 s+
  // bekletebiliyordu (WebKit, 6 denemenin 2'si: load hiç gelmedi) → anında reddedilir.
  // load'u sınayan iz deterministik kalır; ürün davranışı değişmez (font yedek yığını).
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort())
  await open(page, { isMobile, lenis: false })
  if (!isMobile) await expect(page.locator('html')).toHaveClass(/\blenis\b/, { timeout: 20_000 })
}

/** Bu boyun altındaki karelerde içerik henüz yok (React çizmeden önce belge = görünüm). */
const CONTENT_MIN_MAX_PX = 1000
/** "Sayfanın tepesi görünüyor": bu scrollY'nin altı. */
const TOP_OF_PAGE_PX = 100
/** Dibe uzaklık: dipteki ertelenmiş gövdenin (.resmi__body, ~1.0–1.3k px fark) içinde kalır. */
const NEAR_BOTTOM_OFFSET_PX = 500
/** Dip niyetinin süresi (page-scroll.js BOTTOM_INTENT_MS = 1000) rahatça aşılır. */
const STALE_INTENT_DWELL_MS = 2500

/** Anında `top`a kaydırır, kısa bekler; varılan konumu döner. */
async function scrollToY(page, top) {
  return page.evaluate(async (t) => {
    window.scrollTo({ top: t, behavior: 'instant' })
    await new Promise((r) => setTimeout(r, 250))
    return Math.round(window.scrollY)
  }, top)
}

const maxScroll = (page) => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)

/** scrollY ardışık 3 ölçümde (250 ms arayla) değişmeyene dek bekler; o konumu döner. WebKit
 *  taze yüklemede scroll anchoring ile konumu oynatmayı sürdürüyor (1000 → 1019 → 1047). */
async function settledScrollY(page) {
  let last = null
  let streak = 0
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => Math.round(window.scrollY))
        streak = now === last ? streak + 1 : 0
        last = now
        return streak >= 2
      },
      { intervals: [250], timeout: LAYOUT_POLL_TIMEOUT_MS },
    )
    .toBe(true)
  return last
}

/** Bölüm (section[id], footer) görünüm üstleri + scrollY. */
const viewMarks = (page) =>
  page.evaluate(() => {
    const tops = {}
    for (const el of document.querySelectorAll('section[id], footer')) {
      tops[el.id || 'footer'] = Math.round(el.getBoundingClientRect().top)
    }
    return { y: Math.round(window.scrollY), max: document.documentElement.scrollHeight - window.innerHeight, tops }
  })

/** Görünüm tepesini içeren bölüm (üstü ≤ 1 olanların en büyüğü). */
const sectionAtTop = (tops) =>
  Object.keys(tops)
    .filter((id) => tops[id] <= 1)
    .sort((a, b) => tops[b] - tops[a])[0]

/** Sonraki belge yüklemelerini izler (traceReload'un işareti; geri-ileri için). */
const armTrace = (page) => page.evaluate((flag) => window.sessionStorage.setItem(flag, '1'), RELOAD_FLAG)

/**
 * Geri-ileri izi: içerikli İLK kare tam `y`de (geri yüklemenin işi) ve sonra öteki girdinin
 * konumuna kaçılmıyor. Son konum için gevşek pay: WebKit + hareket açıkken hero yakınında
 * sayfa geri yüklemeden BAĞIMSIZ olarak birkaç on px süzülüyor (taze yüklemede de: 1000 →
 * 1033 → 1040; azaltılmış harekette yok).
 */
function expectLandsAt({ frames, loadAt }, y, label) {
  const trace = traceSummary(frames, loadAt)
  const land = frames.find((f) => f[2] > CONTENT_MIN_MAX_PX)
  expect(land, `${label}: içerikli kare — ${trace}`).toBeDefined()
  expect(Math.abs(land[1] - y), `${label}: ilk içerikli karede konum — ${trace}`).toBeLessThanOrEqual(ROUNDING_PX)
  expect(Math.abs(frames[frames.length - 1][1] - y), `${label}: son konum — ${trace}`).toBeLessThan(200)
}

/** "Meşgul cihaz": ilk yükte boşta-kalma hiç gelmez → ızgara önceden ÇİZİLMEZ (yenilemede çizilir). */
const starveIdleOnFirstLoad = (page) =>
  page.addInitScript((flag) => {
    if (window.sessionStorage.getItem(flag) === '1') return
    window.requestIdleCallback = () => 0
    window.cancelIdleCallback = () => {}
  }, RELOAD_FLAG)

test.describe('Yenileme (F5) konumu geri yükler, sonradan sıçramaz', () => {
  test('en dipte (ızgara önceden çizildikten sonra): dibe iner ve load sonrası da orada kalır', async ({
    page,
    isMobile,
  }) => {
    await openForReload(page, isMobile)
    await expect(page.locator(SELECTOR_PRERENDERED)).toBeAttached({ timeout: 20_000 })
    const bottomY = await goToBottom(page)
    await traceReload(page)
    await reloadTraced(page)
    expectStaysAtBottom(await settledReloadTrace(page), bottomY)
  })

  test('en dipte, ızgara önceden ÇİZİLMEDEN (End → F5): load inişten sonra gelse de geri sıçramaz', async ({
    page,
    isMobile,
  }) => {
    await starveIdleOnFirstLoad(page)
    await openForReload(page, isMobile)
    await expect(page.locator('.campaign-grid__cells')).not.toHaveAttribute('data-prerendered')
    const bottomY = await goToBottom(page)
    const releaseLoad = await holdLoadEvent(page)
    await traceReload(page, { holdLoad: true })
    await reloadTraced(page)
    // Önce dibe iniş (load bekletiliyor) — eskiden Chrome load'da kendi kısa piksel konumunu
    // yeniden uyguluyordu.
    await expect
      .poll(() => page.evaluate(() => window.__f5?.frames.some((f) => f[1] > 0 && f[2] - f[1] <= 2) ?? false), {
        timeout: 20_000,
      })
      .toBe(true)
    expect(await page.evaluate(() => window.__f5.loadAt), 'load henüz gelmedi').toBe(-1)
    releaseLoad()
    const trace = await settledReloadTrace(page)
    expect(trace.loadAt).toBeGreaterThan(bottomShape(trace.frames).landAt)
    expectStaysAtBottom(trace, bottomY)
  })

  test('sayfa ortasında: aynı konuma iner, inişten sonra kaymaz', async ({ page, isMobile }) => {
    await openForReload(page, isMobile)
    await expect(page.locator(SELECTOR_PRERENDERED)).toBeAttached({ timeout: 20_000 })
    const savedY = await page.evaluate(async () => {
      const top = Math.round((document.documentElement.scrollHeight - window.innerHeight) * 0.55)
      window.scrollTo({ top, behavior: 'instant' })
      await new Promise((r) => setTimeout(r, 250))
      return Math.round(window.scrollY)
    })
    await traceReload(page, { marks: true })
    await reloadTraced(page)
    const { frames, loadAt } = await settledReloadTrace(page)
    const trace = traceSummary(frames, loadAt)
    const land = frames.findIndex((f) => f[1] > 0)
    expect(land, `konum geri yüklendi — ${trace}`).toBeGreaterThanOrEqual(0)
    expect(Math.abs(frames[land][1] - savedY), `ilk iniş kayıtlı konumda — ${trace}`).toBeLessThanOrEqual(ROUNDING_PX)
    // Görsel kararlılık: görünüm tepesini içeren bölüm inişten sonra yerinde (scroll anchoring
    // scrollY'yi oynatabilir — üstteki ertelenmiş gövdeler açılınca — içerik kıpırdamaz).
    const drift = sectionDrift(frames.slice(land))
    expect(drift.px, `inişten sonra ${drift.ref} bölümünün görsel kayması — ${trace}`).toBeLessThanOrEqual(ROUNDING_PX)
    expect(Math.abs(frames[frames.length - 1][1] - savedY)).toBeLessThan(200)
  })

  // Eskiden: hedef yenilenen belgeye henüz sığmıyordu (dipteki .resmi__body ertelenmiş:
  // 1000 px tahmin) → sayfa TEPEDE bekliyordu (0.4–3.7 s), gövde görünüme hiç girmediği için
  // çizilmiyor, hedef hiç sığmıyordu → pencere kapanınca 400–1100 px KISA iniliyordu.
  test('dibin 500 px üstünde (dipteki ertelenmiş gövde çizildikten sonra): tepe görünmeden aynı konuma iner', async ({
    page,
    isMobile,
  }) => {
    await openForReload(page, isMobile)
    await expect(page.locator(SELECTOR_PRERENDERED)).toBeAttached({ timeout: 20_000 })
    await goToBottom(page) // .resmi__body görünüme girer → gerçek boyuyla çizilir
    const savedY = await scrollToY(page, (await maxScroll(page)) - NEAR_BOTTOM_OFFSET_PX)
    await traceReload(page, { marks: true })
    await reloadTraced(page)
    const { frames, loadAt } = await settledReloadTrace(page)
    const trace = traceSummary(frames, loadAt)
    const topFrames = frames.filter((f) => f[2] > CONTENT_MIN_MAX_PX && f[1] < TOP_OF_PAGE_PX)
    expect(topFrames.length, `içerik varken sayfanın tepesi görünen kare — ${trace}`).toBe(0)
    const land = frames.findIndex((f) => Math.abs(f[1] - savedY) <= ROUNDING_PX)
    expect(land, `kayıtlı konuma iniş — ${trace}`).toBeGreaterThanOrEqual(0)
    // Belge hedefe yetene dek tarayıcı gibi kırpılmış (dipte) iniş: bir kare (+1 rAF örneği).
    const clamped = frames.slice(0, land).filter((f) => f[1] > 0).length
    expect(clamped, `kırpılmış ara iniş karesi — ${trace}`).toBeLessThanOrEqual(2)
    const drift = sectionDrift(frames.slice(land))
    expect(drift.px, `inişten sonra ${drift.ref} bölümünün görsel kayması — ${trace}`).toBeLessThanOrEqual(ROUNDING_PX)
    expect(Math.abs(frames[frames.length - 1][1] - savedY), `son konum — ${trace}`).toBeLessThanOrEqual(ROUNDING_PX)
  })

  // Eskiden "dipte" niyeti hiç sönmüyordu: End → dipteki gövde kullanıcının ALTINDA açılır
  // (kaydırma olayı yok) → kullanıcı saniyelerce ara konuma bakar → F5 1.0–1.3k px aşağı açılırdı.
  test('End → sayfa kullanıcının altında uzar → saniyeler sonra F5: görülen ara konum geri gelir', async ({
    page,
    isMobile,
  }) => {
    await openForReload(page, isMobile)
    await expect(page.locator(SELECTOR_PRERENDERED)).toBeAttached({ timeout: 20_000 })
    const endY = await page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight - window.innerHeight, behavior: 'instant' })
      return Math.round(window.scrollY)
    })
    // Ön koşul: belge kaydırmasız uzadı (dipteki ertelenmiş gövde gerçek boyuyla çizildi).
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight - Math.round(window.scrollY)), {
        timeout: 10_000,
      })
      .toBeGreaterThan(300)
    await page.waitForTimeout(STALE_INTENT_DWELL_MS)
    const pre = await viewMarks(page)
    expect(pre.y, 'kullanıcı kaydırmadı').toBe(endY)
    const ref = sectionAtTop(pre.tops)
    await traceReload(page, { marks: true })
    await reloadTraced(page)
    const { frames, loadAt } = await settledReloadTrace(page)
    const trace = traceSummary(frames, loadAt)
    const last = frames[frames.length - 1]
    expect(Math.abs(last[1] - pre.y), `görülen konum geri geldi (dibe değil) — ${trace}`).toBeLessThanOrEqual(ROUNDING_PX)
    expect(Math.abs(last[3][ref] - pre.tops[ref]), `${ref} bölümü F5 öncesiyle aynı yerde — ${trace}`).toBeLessThanOrEqual(
      ROUNDING_PX,
    )
  })

  // Eskiden kayıt sekme başına TEKTİ (adresle anahtarlı): aynı adresli iki girdide geri-geri
  // A'ya C'nin konumu uygulanıyordu (5000 yerine 1000). Artık kayıt geçmiş girdisi başına.
  test('geri-ileri: aynı adresli iki geçmiş girdisi kendi konumuna döner', async ({ page, isMobile }) => {
    // Dört gezinme + iki oturma izi; girdi C (y=1000) 3B evreni görünümde tutar → masaüstünde
    // yükte ~1 kare/s. Ölçüm: tam koşuda 37.9 / 44.4 s (60 s bütçenin), 6 işçide 12/12 düştü.
    test.slow()
    await openForReload(page, isMobile)
    await expect(page.locator(SELECTOR_PRERENDERED)).toBeAttached({ timeout: 20_000 })
    await scrollToY(page, Math.round((await maxScroll(page)) * 0.5))
    const yA = await settledScrollY(page)
    await page.goto('/favicon.svg')
    await open(page, { isMobile, lenis: false }) // aynı adres, YENİ girdi (C)
    await scrollToY(page, 1000)
    const yC = await settledScrollY(page)
    expect(Math.abs(yA - yC), 'iki girdinin konumu ayırt edilebilir').toBeGreaterThan(1000)
    await traceReload(page)
    await page.goto('/robots.txt')
    await armTrace(page)
    await page.goBack()
    expectLandsAt(await settledReloadTrace(page), yC, 'girdi C')
    await page.goBack()
    await page.goBack()
    expectLandsAt(await settledReloadTrace(page), yA, 'girdi A')
  })

  test('kullanıcı girdisi düzeltmeyi HEMEN keser: sonraki büyüme dibe çekmez', async ({ page, isMobile }) => {
    // Dibe gezinme + bekletilen load + iki oturma izi: yükte 60 s bütçenin %78'ine çıkıyordu.
    test.slow()
    await openForReload(page, isMobile)
    await expect(page.locator(SELECTOR_PRERENDERED)).toBeAttached({ timeout: 20_000 })
    await goToBottom(page)
    const releaseLoad = await holdLoadEvent(page)
    await traceReload(page, { holdLoad: true })
    await reloadTraced(page)
    await expect
      .poll(() => page.evaluate(() => window.__f5?.frames.some((f) => f[1] > 0 && f[2] - f[1] <= 2) ?? false), {
        timeout: 20_000,
      })
      .toBe(true)
    const grow = (px) =>
      page.evaluate(async (h) => {
        const el = document.createElement('div')
        el.style.height = `${h}px`
        document.getElementById('root').appendChild(el)
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        return document.documentElement.scrollHeight - window.innerHeight - Math.round(window.scrollY)
      }, px)
    // Kontrol: pencere açık (load bekletiliyor) → girdisiz büyüme dibe İZLENİR.
    expect(await grow(300), 'girdisiz büyüme izlenir (pencere açık)').toBeLessThanOrEqual(ROUNDING_PX)
    // Tuşa basılır → pencere HEMEN kapanır; sonraki büyüme izlenmez (kullanıcı kazanır).
    await page.keyboard.press('Shift')
    const y0 = await page.evaluate(() => Math.round(window.scrollY))
    await grow(600)
    releaseLoad()
    const { frames } = await settledReloadTrace(page)
    const last = frames[frames.length - 1]
    // (scroll anchoring üstteki geç büyümede scrollY'yi birkaç on px oynatabilir; dibe çekilme ~600 px)
    expect(last[1] - y0, 'girdiden sonra dibe çekilmedi').toBeLessThan(300)
    expect(last[2] - last[1], 'büyüme izlenmedi (dibe uzaklık)').toBeGreaterThan(500)
  })
})
