/**
 * Yön 2 — Tek renk sinyal. Kemik zemin + mürekkep + tek asit sarısı. Dev geniş
 * rakamlar, akan "yeni çıkanlar" bandı, Geniş/Kompakt yoğunluk geçişi (FLIP),
 * kaydırınca yükselen kartlar, hover'da sarı mürekkep süpürmesi.
 */
import '@fontsource/unbounded/500.css'
import '@fontsource/unbounded/800.css'
import '@fontsource/hanken-grotesk/400.css'
import '@fontsource/hanken-grotesk/600.css'
import './d2-signal.css'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import {
  CAT,
  Flip,
  chipRow,
  countsByCat,
  daysLeft,
  escapeHtml,
  flipFilter,
  fmtTRY,
  gsap,
  odometer,
  reduceMotion,
  safeHref,
  shortDate,
  todayTr,
  topByAmount,
} from './shared.js'

gsap.registerPlugin(ScrollTrigger)

function card(c, today) {
  const left = daysLeft(c.endDate, today)
  const href = safeHref(c.sourceUrl)
  const big = Number.isFinite(c.amount) ? fmtTRY(c.amount) : null
  return `<li class="sg-card" data-cat="${c.category}">
    <a class="sg-card__in" ${href ? `href="${href}" target="_blank" rel="noopener noreferrer"` : ''}>
      <span class="sg-card__top"><span>${escapeHtml(c.short)}</span><span>${CAT[c.category] ?? ''}</span></span>
      ${big ? `<span class="sg-card__big">${big}</span>` : ''}
      <span class="sg-card__reward">${escapeHtml(c.reward ?? '')}</span>
      <span class="sg-card__name">${escapeHtml(c.name)}</span>
      <span class="sg-card__foot"><span>${shortDate(c.startDate)} → ${shortDate(c.endDate)}</span><span data-urgent="${left != null && left <= 7}">${left == null ? 'süresiz' : left <= 0 ? 'son gün' : `${left} gün`}</span></span>
    </a>
  </li>`
}

export default function mount(root, data) {
  const today = todayTr()
  const list = data.campaigns
  const top = topByAmount(list)
  const newest = list.slice(0, 10)

  const tickerItems = newest
    .map((c) => `<span class="sg-tick__item"><b>${escapeHtml(c.short)}</b> ${escapeHtml(c.name)}</span>`)
    .join('<span class="sg-tick__sep" aria-hidden="true">✶</span>')

  root.innerHTML = `
  <div class="sg">
    <header class="sg-hero">
      <p class="sg-hero__brand">Kampanya<br />Radarı</p>
      <div class="sg-hero__count">
        <p class="sg-hero__n"><span class="sg-odo"></span></p>
        <p class="sg-hero__lbl">canlı BES, hayat ve ayrıcalık kampanyası · bugün ${shortDate(today)}</p>
      </div>
      ${
        top
          ? `<a class="sg-hero__top" href="${safeHref(top.sourceUrl) ?? '#'}" target="_blank" rel="noopener noreferrer">
        <span class="sg-hero__toplbl">En yüksek ödül</span>
        <span class="sg-hero__topamt">${fmtTRY(top.amount)}</span>
        <span class="sg-hero__topname">${escapeHtml(top.short)} · ${escapeHtml(top.name)}</span>
      </a>`
          : ''
      }
    </header>

    <div class="sg-tick" aria-label="Yeni çıkan kampanyalar">
      <div class="sg-tick__track"><div class="sg-tick__run">${tickerItems}</div><div class="sg-tick__run" aria-hidden="true">${tickerItems}</div></div>
    </div>

    <section class="sg-list" aria-labelledby="sg-list-t">
      <div class="sg-bar">
        <h2 id="sg-list-t">Kampanyalar</h2>
        <div class="sg-chips"></div>
        <div class="sg-density" role="group" aria-label="Yoğunluk">
          <button type="button" data-d="wide" aria-pressed="true">Geniş</button>
          <button type="button" data-d="tight" aria-pressed="false">Kompakt</button>
        </div>
      </div>
      <ul class="sg-grid" data-density="wide">${list.map((c) => card(c, today)).join('')}</ul>
    </section>
  </div>`

  const grid = root.querySelector('.sg-grid')
  const items = [...root.querySelectorAll('.sg-card')]
  chipRow(root.querySelector('.sg-chips'), countsByCat(list), (cat) =>
    flipFilter(items, (el) => cat === 'all' || el.dataset.cat === cat, { duration: 0.75, ease: 'power4.out' }),
  'sg-chip')

  root.querySelector('.sg-density').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-d]')
    if (!btn || grid.dataset.density === btn.dataset.d) return
    root.querySelectorAll('.sg-density button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
    const state = Flip.getState(items)
    grid.dataset.density = btn.dataset.d
    if (!reduceMotion()) Flip.from(state, { duration: 0.8, ease: 'power4.inOut', nested: true, stagger: 0.008 })
  })

  odometer(root.querySelector('.sg-odo'), String(list.length), { duration: 1.4, delay: 0.3 })

  const disposers = []
  if (!reduceMotion()) {
    const tween = gsap.to('.sg-tick__track', { xPercent: -50, duration: 38, ease: 'none', repeat: -1 })
    const tick = root.querySelector('.sg-tick')
    const slow = () => gsap.to(tween, { timeScale: 0.15, duration: 0.6 })
    const fast = () => gsap.to(tween, { timeScale: 1, duration: 0.6 })
    tick.addEventListener('mouseenter', slow)
    tick.addEventListener('mouseleave', fast)
    disposers.push(() => tween.kill())

    gsap.from('.sg-hero__brand, .sg-hero__lbl, .sg-hero__top', { y: 30, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.1 })
    gsap.set(items, { y: 60, opacity: 0 })
    const batch = ScrollTrigger.batch(items, {
      start: 'top 92%',
      once: true,
      onEnter: (els) => gsap.to(els, { y: 0, opacity: 1, duration: 0.9, ease: 'expo.out', stagger: 0.06 }),
    })
    disposers.push(() => batch.forEach((t) => t.kill()))
  }
  return () => disposers.forEach((d) => d())
}
