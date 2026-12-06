/**
 * Yön A — Tek renk sinyal (tur 2). Kemik zemin + mürekkep + tek asit sarısı.
 * Tur 2 değişiklikleri (Mert: "her kampanya aynı görünüyor, ne önemli anlaşılmıyor";
 * "filtre geçişinde takılma var"):
 *  - Hiyerarşi: önem puanıyla ilk 3 "öne çıkan" ayrı, büyük; #1 asit sarısı, #2–3 mürekkep.
 *  - Her kartın bir manşet rakamı var (₺ / % / mil / taksit) ya da türü büyük yazılır;
 *    tür ikonu, YENİ köşesi ve son günler için siyah geri sayım şeridi kartları ayırır.
 *  - Sıralama (Önerilen / En yeni / En yüksek ödül / Bitiyor) ve filtre tek FLIP
 *    akışında; önceki animasyon bitirilir, kapsayıcı yüksekliği akar, kaydırma
 *    tetikli gizli kart yok (takılmanın kaynağı buydu).
 *  - Karta tıklayınca zengin detay paneli (özet, katılım, süre, EGM ölçeği, benzerleri).
 */
import '@fontsource/unbounded/500.css'
import '@fontsource/unbounded/800.css'
import '@fontsource/hanken-grotesk/400.css'
import '@fontsource/hanken-grotesk/600.css'
import '@fontsource/hanken-grotesk/800.css'
import './d2-signal.css'
import './detail.css'
import { createDetail } from './detail.js'
import { typeIcon } from './icons.js'
import { emblem } from './emblems.js'
import {
  CAT,
  TYPE,
  chipRow,
  countsByCat,
  daysLeft,
  escapeHtml,
  flipFilter,
  flipReflow,
  flipSort,
  debounce,
  matchQuery,
  whyFeatured,
  fmtTRY,
  gsap,
  headlineFigure,
  importance,
  isFresh,
  odometer,
  reduceMotion,
  shortDate,
  todayTr,
  topByAmount,
} from './shared.js'

const SORTS = [
  { id: 'onerilen', label: 'Önerilen' },
  { id: 'yeni', label: 'En yeni' },
  { id: 'odul', label: 'En yüksek ödül' },
  { id: 'bitiyor', label: 'Bitiyor' },
]

function card(c, today, rank) {
  const fig = headlineFigure(c)
  const left = daysLeft(c.endDate, today)
  const urgent = left != null && left >= 0 && left <= 7
  return `<li class="sg-card" data-cat="${c.category}" data-id="${escapeHtml(c.id)}" data-fig="${fig ? fig.kind : 'none'}" data-rank="${rank}">
    <button type="button" class="sg-card__in" aria-label="${escapeHtml(`${c.short}: ${c.reward ?? c.name}`)}">
      ${isFresh(c, today) ? '<span class="sg-card__new">Yeni</span>' : ''}
      <span class="sg-card__top">
        ${c.logo ? `<img src="${c.logo}" alt="" width="22" height="22" loading="lazy" />` : ''}
        <span class="sg-card__who">${escapeHtml(c.short)}</span>
        <span class="sg-card__cat">${CAT[c.category] ?? ''}</span>
      </span>
      <span class="sg-card__type">${typeIcon(c.type)}${TYPE[c.type] ?? 'Kampanya'}</span>
      <span class="sg-card__em">${emblem(c.type, 'em', 56)}</span>
      ${fig ? `<span class="sg-card__fig">${escapeHtml(fig.text)}</span>` : ''}
      <span class="sg-card__reward">${escapeHtml(c.reward ?? '')}</span>
      <span class="sg-card__name">${escapeHtml(c.name)}</span>
      <span class="sg-card__foot" data-urgent="${urgent}">
        ${urgent ? `<b>${left === 0 ? 'Son gün' : `${left} gün kaldı`}</b>` : `<span>${shortDate(c.startDate)} → ${c.endDate ? shortDate(c.endDate) : 'bitiş belirtilmemiş'}</span>`}
        <span class="sg-card__more" aria-hidden="true">Detay →</span>
      </span>
    </button>
  </li>`
}

function featured(c, today, i) {
  const fig = headlineFigure(c)
  return `<li class="sg-feat" data-pos="${i}" data-id="${escapeHtml(c.id)}">
    <button type="button" class="sg-feat__in">
      <span class="sg-feat__no">${String(i + 1).padStart(2, '0')}</span>
      <span class="sg-feat__em">${emblem(c.type, 'em', 120)}</span>
      <span class="sg-feat__who">${escapeHtml(c.short)} · ${TYPE[c.type] ?? ''}</span>
      <span class="sg-feat__fig" data-text="${fig ? escapeHtml(fig.text) : escapeHtml(TYPE[c.type] ?? 'Kampanya')}">${fig ? escapeHtml(fig.text) : escapeHtml(TYPE[c.type] ?? 'Kampanya')}</span>
      <span class="sg-feat__reward">${escapeHtml(c.reward ?? c.name)}</span>
      <span class="sg-feat__why">${escapeHtml(whyFeatured(c, today))}</span>
    </button>
  </li>`
}

const sorters = {
  onerilen: (today) => (a, b) => importance(b, today) - importance(a, today),
  yeni: () => (a, b) => (b.startDate || '').localeCompare(a.startDate || ''),
  odul: () => (a, b) => (b.amount ?? -1) - (a.amount ?? -1),
  bitiyor: () => (a, b) => (a.endDate || '9999').localeCompare(b.endDate || '9999'),
}

export default function mount(root, data) {
  const today = todayTr()
  const list = data.campaigns
  const top = topByAmount(list)
  const ranked = [...list].sort(sorters.onerilen(today))
  const feats = ranked.slice(0, 3)
  const fresh = list.filter((c) => isFresh(c, today))
  const tickerItems = (fresh.length ? fresh : list.slice(0, 8))
    .map((c) => `<span class="sg-tick__item"><b>${escapeHtml(c.short)}</b> ${escapeHtml(c.reward ?? c.name)}</span>`)
    .join('<span class="sg-tick__sep" aria-hidden="true">✶</span>')

  root.innerHTML = `
  <div class="sg">
    <header class="sg-hero">
      <p class="sg-hero__brand">Kampanya<br />Radarı</p>
      <div class="sg-hero__count">
        <p class="sg-hero__n"><span class="sg-odo"></span></p>
        <p class="sg-hero__lbl">canlı BES, hayat ve ayrıcalık kampanyası · ${fresh.length} tanesi son 14 günde başladı</p>
      </div>
      ${
        top
          ? `<button type="button" class="sg-hero__top" data-id="${escapeHtml(top.id)}">
        <span class="sg-hero__toplbl">En yüksek ödül</span>
        <span class="sg-hero__topamt">${fmtTRY(top.amount)}</span>
        <span class="sg-hero__topname">${escapeHtml(top.short)} · ${escapeHtml(top.name)}</span>
      </button>`
          : ''
      }
    </header>

    <div class="sg-tick" aria-label="Yeni başlayan kampanyalar">
      <div class="sg-tick__track"><div class="sg-tick__run">${tickerItems}</div><div class="sg-tick__run" aria-hidden="true">${tickerItems}</div></div>
    </div>

    <section class="sg-feats" aria-labelledby="sg-feats-t">
      <h2 id="sg-feats-t" class="sg-h2">Öne çıkanlar</h2>
      <ol class="sg-feats__list">${feats.map((c, i) => featured(c, today, i)).join('')}</ol>
    </section>

    <section class="sg-list" aria-labelledby="sg-list-t">
      <h2 id="sg-list-t" class="sg-h2">Tüm kampanyalar</h2>
      <div class="sg-bar">
        <div class="sg-controls">
          <label class="sg-search"><span class="visually-hidden">Kampanya ara</span>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input type="search" placeholder="Şirket, ödül, ürün ara" autocomplete="off" />
          </label>
          <div class="sg-chips" role="group" aria-label="Kategori"></div>
          <div class="sg-seg" role="group" aria-label="Sırala">${SORTS.map(
            (s, i) => `<button type="button" data-sort="${s.id}" aria-pressed="${i === 0}">${s.label}</button>`,
          ).join('')}</div>
          <div class="sg-seg" role="group" aria-label="Yoğunluk">
            <button type="button" data-d="wide" aria-pressed="true">Geniş</button>
            <button type="button" data-d="tight" aria-pressed="false">Kompakt</button>
          </div>
          <p class="sg-count" aria-live="polite"><b>${list.length}</b> kampanya</p>
        </div>
      </div>
      <ul class="sg-grid" data-density="wide">${ranked.map((c, i) => card(c, today, i)).join('')}</ul>
      <div class="sg-empty" hidden><p>Bu filtrede kampanya yok.</p><button type="button" class="sg-empty__reset">Filtreleri temizle</button></div>
    </section>
  </div>`

  const grid = root.querySelector('.sg-grid')
  const items = [...grid.querySelectorAll('.sg-card')]
  const byId = new Map(items.map((el) => [el.dataset.id, el]))
  const byIdData = new Map(list.map((c) => [c.id, c]))
  const countEl = root.querySelector('.sg-count b')
  const empty = root.querySelector('.sg-empty')
  const input = root.querySelector('.sg-search input')
  let cat = 'all'
  let q = ''

  const keep = (el) => (cat === 'all' || el.dataset.cat === cat) && matchQuery(byIdData.get(el.dataset.id), q)
  const refilter = () => {
    flipFilter(grid, items, keep)
    const n = items.filter((el) => !el.hidden).length
    odometer(countEl, String(n), { duration: 0.6, stagger: 0.02 })
    empty.hidden = n > 0
  }
  chipRow(root.querySelector('.sg-chips'), countsByCat(list), (next) => {
    cat = next
    refilter()
  }, 'sg-chip')
  input.addEventListener('input', debounce(() => {
    q = input.value
    refilter()
  }))
  root.querySelector('.sg-empty__reset').addEventListener('click', () => {
    input.value = ''
    q = ''
    root.querySelector('.sg-chip[data-cat="all"]').click()
  })

  root.querySelectorAll('[data-sort]').forEach((btn) =>
    btn.addEventListener('click', () => {
      root.querySelectorAll('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
      const ordered = [...list].sort(sorters[btn.dataset.sort](today)).map((c) => byId.get(c.id))
      flipSort(grid, items, ordered)
    }),
  )
  root.querySelectorAll('[data-d]').forEach((btn) =>
    btn.addEventListener('click', () => {
      if (grid.dataset.density === btn.dataset.d) return
      root.querySelectorAll('[data-d]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
      flipReflow(grid, items, () => (grid.dataset.density = btn.dataset.d), { duration: 0.7 })
    }),
  )

  const detail = createDetail(root.querySelector('.sg'), data, { theme: 'signal' })
  root.querySelector('.sg').addEventListener('click', (e) => {
    const hit = e.target.closest('.sg-card, .sg-feat, .sg-hero__top')
    if (hit?.dataset.id) detail.open(hit.querySelector('button') ?? hit, hit.dataset.id)
  })

  odometer(root.querySelector('.sg-odo'), String(list.length), { duration: 1.4, delay: 0.3 })
  // Öne çıkanların rakamları da silindirle açılır (yalnız rakam içerenler)
  root.querySelectorAll('.sg-feat__fig').forEach((el, i) => {
    if (/\d/.test(el.dataset.text)) odometer(el, el.dataset.text, { duration: 1.3, delay: 0.55 + i * 0.12, stagger: 0.03 })
  })

  // Kontrol çubuğu yapıştığında alt çizgisi belirir (başlık görünümden çıkınca).
  const bar = root.querySelector('.sg-bar')
  const io = new IntersectionObserver(([e]) => (bar.dataset.stuck = String(!e.isIntersecting)), { threshold: 0 })
  io.observe(root.querySelector('#sg-list-t'))

  const disposers = [() => detail.destroy(), () => io.disconnect()]
  if (!reduceMotion()) {
    const tween = gsap.to(root.querySelector('.sg-tick__track'), { xPercent: -50, duration: 42, ease: 'none', repeat: -1 })
    const tick = root.querySelector('.sg-tick')
    tick.addEventListener('mouseenter', () => gsap.to(tween, { timeScale: 0.15, duration: 0.6 }))
    tick.addEventListener('mouseleave', () => gsap.to(tween, { timeScale: 1, duration: 0.6 }))
    disposers.push(() => tween.kill())
    const intro = gsap.timeline({ defaults: { ease: 'expo.out' } })
    intro
      .from('.sg-hero__brand, .sg-hero__lbl, .sg-hero__top', { y: 30, opacity: 0, duration: 1, stagger: 0.1 })
      .from('.sg-feat', { y: 50, opacity: 0, duration: 1, stagger: 0.09 }, '<0.25')
      // yalnız ilk ekranda görünen kartlar — kaydırma tetikli gizleme YOK
      .from(items.slice(0, 8), { y: 30, opacity: 0, duration: 0.8, stagger: 0.04, clearProps: 'transform,opacity' }, '<0.2')
    disposers.push(() => intro.kill())
  }
  return () => disposers.forEach((d) => d())
}
