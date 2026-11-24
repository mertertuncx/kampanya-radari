import { test, expect } from '@playwright/test'

// "Kampanya listesine atla" / kapsam düğümü "kampanyalarını listele" → Enter → Tab.
// Odak, iniş durunca sonuç başlığına taşınır (page-scroll.js focusWhenScrollSettles).
// Eskiden her tuş bu taşımayı iptal ediyordu: Lenis inişi boşta 1.7 s (yükte > 5 s)
// sürerken basılan Tab odağı TETİKTEN sürdürüyordu — atlama bağlantısında başlıktaki
// wordmark'a (sayfa 5586'da), sonraki Tab'da kapsam düğümüne gidip sayfa 5586 → 2319
// geri zıplıyordu; kapsam düğümünde Tab sonraki düğüme gidiyordu (WCAG 2.4.1 / 2.4.3).
// Artık Tab inişi anında bitirir, odağı başlığa taşır; tarayıcının Tab'ı oradan sürer.
//
// Tab'ın ZAMANI yarışa bırakılmaz: sayfa içi bir KAPI (armFrameGate / armUpdateGate) sınanan anı Tab gelene
// dek sabitler — test ile tarayıcı arasındaki gecikme (yükte saniyeler) sonucu değiştirmez.
//  - 'hemen' (kapsam düğümü, hareket açık): View Transition güncelleme geri çağrısı Tab'a
//    dek bekletilir — eskiden bu aralıktaki Tab sıradaki düğüme gidiyordu.
//  - 'iniş sürerken': kaydırma başladığı karede rAF kuyruğu Tab'a dek dondurulur (Lenis
//    inişi yolun ortasında, odak taşıması bekliyor).
//  - 'tavan': aynı dondurma, ama uygulamanın bekleme tavanı (5 s) dolana dek; tavan
//    inişi SÜRERKEN dolar. Eskiden odak iniş sürerken taşınıyordu (252 px kala); sonraki
//    Tab'ın odak kaydırması 193 px aşıp hâlâ süren iniş sayfayı geri çekiyordu (yön dönüşü).
//  - 'odak taşındıktan sonra': başlık odaklanınca (kapı yok).
// Her durumun ön koşulu (Tab anında odak taşınmış mı, güncelleme uygulanmış mı) ayrıca doğrulanır.

// Yazılım WebGL + paralel işçide sayfa tepesinde kareler saniyeye yayılabiliyor.
test.describe.configure({ timeout: 90_000 })

const DESKTOP = { width: 1280, height: 800 }
/** Alt-piksel / yuvarlama payı. */
const ROUNDING_PX = 2
/** Kaydırma adımı bundan küçükse yön dönüşü sayılmaz. */
const STEP_PX = 2
/** İz, sayfa bu kadar ms VE bu kadar kare kıpırdamayınca biter (yükte kareler seyrek). */
const STILL_MS = 800
const STILL_FRAMES = 5
/** Odak taşımasının üst sınırı (uygulamanın tavanı 5 s + yükte seyrek kare). */
const FOCUS_MOVE_TIMEOUT_MS = 15_000
/** İnişin başlamasının / sayfanın durmasının / kapının üst sınırı. */
const SCROLL_WAIT_TIMEOUT_MS = 20_000
/** page-scroll.js SMOOTH_SETTLE_MAX_MS (Lenis süzülürken bekleme tavanı; Lenis'siz 1800) + pay. */
const SETTLE_CAP_HOLD_MS = 5000 + 300
/** 'tavan' ön koşulu: dondurulan iniş inişin bu kadar px gerisindeydi (yolun ortası). */
const MID_GLIDE_PX = 50
const HEADING_ID = 'kampanyalar-baslik'

async function open(page, { isMobile, lenis }) {
  // Harici font isteği yükte asılı kalabiliyor; ölçülen şey odak/kaydırma, font değil.
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort())
  if (!isMobile) await page.setViewportSize(DESKTOP)
  await page.goto('/')
  await expect(page.locator('article.card').first()).toBeAttached()
  if (lenis) await expect(page.locator('html')).toHaveClass(/\blenis\b/, { timeout: 20_000 })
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
      { intervals: [250], timeout: 30_000 },
    )
    .toBe(true)
}

/**
 * Kare başına BOYANAN scrollY izi + başlığın odaklandığı an (Tab'dan önce mi?). Örnek, karenin
 * rAF geri çağrılarından SONRA alınır (rAF → setTimeout 0): uygulama bir sapmayı aynı karenin
 * rAF'inde, boyamadan önce geri alıyorsa (page-scroll.js guardLanding) ara değer ekrana hiç
 * gelmez — rAF içinde örneklemek onu "zıplama" sayardı.
 */
const startTrace = (page) =>
  page.evaluate((headingId) => {
    const t0 = performance.now()
    const t = { ys: [window.scrollY], log: [], movedAt: t0, still: 0, on: true, focusMovedBeforeTab: null }
    window.__glide = t
    const at = () => Math.round(performance.now() - t0)
    t.mark = (what) => t.log.push(`${what}@${at()}ms:y=${Math.round(window.scrollY)}`)
    // Kapı serbest bırakınca: iz o andan (donmuş konumdan) itibaren de değerlendirilir.
    t.markRelease = () => {
      t.releaseAt = t.ys.length - 1
      t.mark('serbest')
    }
    document.addEventListener('focusin', (e) => {
      t.mark(`odak:${e.target.id || String(e.target.className).split(' ')[0]}`)
    })
    // Uygulamanın dinleyicisinden ÖNCE kurulur (window, yakalama): tuş anındaki konum.
    window.addEventListener(
      'keydown',
      (e) => {
        t.mark(`tuş:${e.key}`)
        if (e.key !== 'Tab' || t.tabAt != null) return
        t.tabAt = t.ys.length - 1
        // Uygulamanın Tab işleyicisinden ÖNCE: odak o an zaten başlıkta mıydı?
        t.focusMovedBeforeTab = document.activeElement?.id === headingId
      },
      true,
    )
    const tick = () => {
      const y = window.scrollY
      const moved = Math.abs(y - t.ys[t.ys.length - 1]) >= 1
      if (moved) t.movedAt = performance.now()
      if (moved) t.log.push(`${at()}:${Math.round(y)}`)
      t.still = moved ? 0 : t.still + 1
      t.ys.push(y)
      if (t.on) requestAnimationFrame(() => setTimeout(tick, 0))
    }
    requestAnimationFrame(() => setTimeout(tick, 0))
  }, HEADING_ID)

/**
 * Sayfa içi kare kapısı (Enter'dan ÖNCE kurulur; Tab dinleyicisi uygulamanınkinden önce koşar).
 * scrollY `startY`den ayrıldığı İLK karede rAF kuyruğu dondurulur (Lenis adımı, odak bekleme
 * döngüsü, iz). Tab'ın keydown'ında — uygulamanın Tab işleyicisinden ÖNCE — ya da
 * `releaseAfterMs` sonra serbest bırakılır: bekleyen geri çağrılar aynı sırayla gerçek rAF'e
 * devredilir (iptaller kimlik eşlemesiyle izlenir). Tarayıcının native yumuşak kaydırması
 * (bileşikleyici) dondurulmaz: o iniş gerçekte sürer.
 */
function armFrameGate({ startY, releaseAfterMs, headingId }) {
  const g = { holding: false, released: false, tabSeen: false, heldFromY: null }
  window.__gate = g
  const realRaf = window.requestAnimationFrame.bind(window)
  const realCaf = window.cancelAnimationFrame.bind(window)
  const held = new Map()
  const handedOver = new Map()
  let nextId = -1
  window.requestAnimationFrame = (cb) => {
    if (!g.holding) return realRaf(cb)
    const id = nextId
    nextId -= 1
    held.set(id, cb)
    return id
  }
  window.cancelAnimationFrame = (id) => {
    if (!held.delete(id)) realCaf(handedOver.get(id) ?? id)
  }
  const release = () => {
    if (!g.holding) return
    Object.assign(g, { holding: false, released: true, yAtRelease: Math.round(window.scrollY) })
    g.focusMovedAtRelease = document.activeElement?.id === headingId
    window.__glide?.markRelease()
    for (const [id, cb] of held) handedOver.set(id, realRaf(cb))
    held.clear()
  }
  const watch = () => {
    if (g.tabSeen) return
    if (Math.round(window.scrollY) === startY) return void realRaf(watch)
    Object.assign(g, { holding: true, heldFromY: Math.round(window.scrollY) })
    if (releaseAfterMs) window.setTimeout(release, releaseAfterMs)
  }
  realRaf(watch)
  const onTab = (e) => {
    if (e.key !== 'Tab' || g.tabSeen) return
    g.tabSeen = true
    if (!releaseAfterMs) release()
  }
  window.addEventListener('keydown', onTab, true)
}

/**
 * Sayfa içi güncelleme kapısı: View Transition güncelleme geri çağrısı Tab görülene dek
 * bekletilir, sonra bir görev sonra (uygulamanın Tab işleyicisi önce koşsun) çalışır —
 * gerçekte eski hâlin yakalanması ~1 kare sürer; kapı o aralığı Tab'a dek uzatır.
 */
function armUpdateGate() {
  const g = { tabSeen: false, updateRequested: false, updateRan: false }
  window.__gate = g
  const deferred = []
  const start = document.startViewTransition?.bind(document)
  if (start) {
    document.startViewTransition = (update) => {
      g.updateRequested = true
      return start(
        () =>
          new Promise((resolve, reject) => {
            const run = () => {
              g.updateRan = true
              try {
                resolve(update())
              } catch (err) {
                reject(err)
              }
            }
            if (g.tabSeen) window.setTimeout(run, 0)
            else deferred.push(run)
          }),
      )
    }
  }
  const onTab = (e) => {
    if (e.key !== 'Tab' || g.tabSeen) return
    Object.assign(g, { tabSeen: true, updateAppliedAtTab: g.updateRan })
    for (const run of deferred.splice(0)) window.setTimeout(run, 0)
  }
  window.addEventListener('keydown', onTab, true)
}

const GATES = { frames: armFrameGate, update: armUpdateGate }

/** Sayfa içi: scrollY `frames` kare boyunca değişmeyince çözülür; süre aşımında reddeder. */
function scrollStill({ frames, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now()
    let last = null
    let same = 0
    const tick = () => {
      const y = Math.round(window.scrollY)
      same = y === last ? same + 1 : 0
      last = y
      if (same >= frames) resolve(y)
      else if (performance.now() - t0 > timeoutMs) reject(new Error(`sayfa durmadı: scrollY=${y}`))
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

const gateFlag = (page, key) =>
  expect
    .poll(() => page.evaluate((k) => window.__gate[k], key), { timeout: SCROLL_WAIT_TIMEOUT_MS, message: `kapı: ${key}` })
    .toBe(true)
const headingFocused = (page) => expect(page.locator(`#${HEADING_ID}`)).toBeFocused({ timeout: FOCUS_MOVE_TIMEOUT_MS })

/**
 * Zamanlama: kapı (Enter'dan önce) + Tab'dan önce beklenen GERÇEK koşul (sabit bekleme yok)
 * + ön koşul (Tab anında odak taşınmış mıydı; 'hemen'de güncelleme uygulanmış mıydı).
 */
const TIMINGS = {
  hemen: {
    gate: { kind: 'update' },
    before: async () => {},
    movedBeforeTab: false,
    precondition: (gate, { detail }) => {
      expect(gate.updateRequested, `ön koşul: geçişli yol (View Transition) — ${detail}`).toBe(true)
      expect(gate.updateAppliedAtTab, `ön koşul: Tab geçiş güncellemesinden ÖNCE geldi — ${detail}`).toBe(false)
    },
  },
  'iniş sürerken': {
    gate: { kind: 'frames' },
    before: (page) => gateFlag(page, 'holding'),
    movedBeforeTab: false,
    precondition: (gate, { startY, detail }) => expect(gate.heldFromY, `ön koşul: iniş başlamıştı — ${detail}`).not.toBe(startY),
  },
  tavan: {
    gate: { kind: 'frames', releaseAfterMs: SETTLE_CAP_HOLD_MS },
    before: async (page) => {
      await gateFlag(page, 'released')
      await headingFocused(page)
    },
    movedBeforeTab: true,
    precondition: (gate, { lenis, finalY, detail }) => {
      expect(gate.focusMovedAtRelease, `ön koşul: tavan dolarken odak henüz taşınmamıştı — ${detail}`).toBe(false)
      // Lenis: iniş yolun ortasında donmuştu → odağı TAVAN taşıdı, iniş SÜRERKEN.
      if (lenis) expect(Math.abs(finalY - gate.yAtRelease), `ön koşul: tavan iniş sürerken doldu — ${detail}`).toBeGreaterThan(MID_GLIDE_PX)
    },
  },
  'odak taşındıktan sonra': {
    gate: null,
    before: (page) => headingFocused(page),
    movedBeforeTab: true,
    precondition: () => {},
  },
}

async function stopTraceWhenStill(page) {
  await expect
    .poll(() => page.evaluate(([ms, n]) => performance.now() - window.__glide.movedAt > ms && window.__glide.still >= n, [STILL_MS, STILL_FRAMES]), {
      timeout: 30_000,
    })
    .toBe(true)
  return page.evaluate(() => {
    const t = window.__glide
    t.on = false
    // Tab'dan (ya da kapının serbest bırakılmasından) itibaren — tetiğin kendi tek-hareket
    // sözleşmesi scroll-to-results.spec.js'te.
    return t.ys.slice(Math.min(t.tabAt ?? 0, t.releaseAt ?? Infinity))
  })
}

/** Yön dönüşü sayısı (aşağı inerken yukarı zıplama = geri sıçrama). */
function reversals(ys) {
  let dir = 0
  let n = 0
  for (let i = 1; i < ys.length; i++) {
    const d = ys[i] - ys[i - 1]
    if (Math.abs(d) <= STEP_PX) continue
    if (dir && Math.sign(d) !== dir) n += 1
    dir = Math.sign(d)
  }
  return n
}

/** Son durum: odak nerede, ızgara kromun altında mı, odak örtülmemiş bantta mı. */
const finalState = (page) =>
  page.evaluate((headingId) => {
    const a = document.activeElement
    const heading = document.getElementById(headingId)
    const header = document.querySelector('.site-header').getBoundingClientRect()
    const bar = document.getElementById('filtreler')
    const barRect = bar.getBoundingClientRect()
    const stuck = getComputedStyle(bar).position === 'sticky' && Math.abs(barRect.top - parseFloat(getComputedStyle(bar).top)) <= 1.5
    const r = a.getBoundingClientRect()
    return {
      focus: `${a.tagName.toLowerCase()}.${String(a.className).split(' ')[0]}`,
      inResults: Boolean(a.closest('#kampanyalar')) && a !== heading,
      afterHeading: Boolean(heading.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING),
      chromeBottom: stuck ? Math.max(header.bottom, barRect.bottom) : header.bottom,
      gridTop: document.getElementById('kampanyalar').getBoundingClientRect().top,
      focusTop: r.top,
      focusBottom: r.bottom,
      vh: window.innerHeight,
      y: Math.round(window.scrollY),
    }
  }, HEADING_ID)

const TRIGGERS = {
  'atlama bağlantısı': async (page, browserName) => {
    const skip = page.getByRole('link', { name: 'Kampanya listesine atla' })
    // WebKit (Safari varsayılanı) Tab ile bağlantıları atlar → doğrudan odak.
    if (browserName === 'webkit') await skip.focus()
    else await page.keyboard.press('Tab')
    await expect(skip).toBeFocused()
    return skip
  },
  'kapsam düğümü': async (page) => {
    const node = page.locator('.coverage button.node').first()
    await node.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.evaluate(scrollStill, { frames: STILL_FRAMES, timeoutMs: SCROLL_WAIT_TIMEOUT_MS })
    await node.focus()
    return node
  },
}

/** Tetik × zamanlama. 'hemen' yalnız geçişli yolda (kapsam düğümü, hareket açık): azaltılmış
 *  harekette geçiş yok, güncelleme senkron — o durum 'iniş sürerken'in aynısıdır. */
const CASES = [
  ['atlama bağlantısı', 'iniş sürerken'],
  ['atlama bağlantısı', 'tavan'],
  ['atlama bağlantısı', 'odak taşındıktan sonra'],
  ['kapsam düğümü', 'hemen'],
  ['kapsam düğümü', 'iniş sürerken'],
  ['kapsam düğümü', 'odak taşındıktan sonra'],
]

/** Sonucun ortak sözleşmesi: odak ızgarada, geri zıplama yok, iniş ve odak örtülmemiş bantta. */
function expectLanded({ s, ys, browserName, detail }) {
  // WebKit Tab'da bağlantıları atlar: sıradaki durak ızgaranın SONRASINDA olabilir —
  // yine de başlıktan sürer (tetiğe / sayfa başına dönmez).
  expect(s.afterHeading, `odak sonuç başlığından sonra — ${detail}`).toBe(true)
  if (browserName !== 'webkit') expect(s.inResults, `odak ızgarada (ilk kart bağlantısı) — ${detail}`).toBe(true)
  expect(reversals(ys), `geri zıplama — ${detail}`).toBe(0)
  expect(s.gridTop, `ızgara yapışkan kromun altına indi (scrollY ≥ ızgara − krom) — ${detail}`).toBeLessThanOrEqual(
    s.chromeBottom + ROUNDING_PX,
  )
  // WebKit Tab'da bağlantıları atlar: sıradaki durak inişte görünmeyebilir (Tümünü göster /
  // arşiv özeti) → tarayıcı ona kaydırır; inişin kendisi yalnız Chromium'da ölçülür.
  if (browserName !== 'webkit') {
    // İlk kart bağlantısı inişte görünür → Tab ile bitirilen iniş normal inişin AYNISI
    // (ızgara kromun hemen altında; aşmadı — eskiden mobilde 381 px aşıp geri dönüyordu).
    expect(Math.abs(s.gridTop - s.chromeBottom), `iniş ızgaranın üstünde — ${detail}`).toBeLessThanOrEqual(ROUNDING_PX)
  }
  expect(s.focusTop, `odak kromun altında — ${detail}`).toBeGreaterThanOrEqual(s.chromeBottom - ROUNDING_PX)
  expect(s.focusBottom, `odak görünümde — ${detail}`).toBeLessThanOrEqual(s.vh + ROUNDING_PX)
}

for (const motion of ['no-preference', 'reduce']) {
  test.describe(`Enter → Tab: sıradaki odak sonuçlardan sürer (${motion === 'reduce' ? 'azaltılmış hareket' : 'hareket açık'})`, () => {
    test.use({ contextOptions: { reducedMotion: motion } })

    for (const [name, timing] of CASES) {
      if (timing === 'hemen' && motion === 'reduce') continue
      test(`${name} → Enter → Tab (${timing}): odak ızgarada, sayfa geri zıplamaz`, async ({
        page,
        isMobile,
        browserName,
      }) => {
        const lenis = motion === 'no-preference' && !isMobile
        const plan = TIMINGS[timing]
        await open(page, { isMobile, lenis })
        const trigger = await TRIGGERS[name](page, browserName)
        const startY = await page.evaluate(() => Math.round(window.scrollY))
        await startTrace(page)
        if (plan.gate) await page.evaluate(GATES[plan.gate.kind], { ...plan.gate, startY, headingId: HEADING_ID })
        await trigger.press('Enter')
        await plan.before(page)
        await page.keyboard.press('Tab')
        const ys = await stopTraceWhenStill(page)
        const s = await finalState(page)
        const log = await page.evaluate(() => window.__glide.log.slice(0, 80).join(' '))
        const gate = await page.evaluate(() => window.__gate ?? null)
        const detail = `${JSON.stringify(s)} — kapı: ${JSON.stringify(gate)} — iz: ${log}`
        // Ön koşul: sınanan durum GERÇEKTEN oluştu (zamanlamaya bırakılmadı).
        const movedBeforeTab = await page.evaluate(() => window.__glide.focusMovedBeforeTab)
        expect(movedBeforeTab, `ön koşul: Tab anında odak ${plan.movedBeforeTab ? 'taşınmıştı' : 'henüz taşınmamıştı'} — ${detail}`).toBe(
          plan.movedBeforeTab,
        )
        if (gate) plan.precondition(gate, { startY, lenis, finalY: s.y, detail })
        expectLanded({ s, ys, browserName, detail })
      })
    }
  })
}
