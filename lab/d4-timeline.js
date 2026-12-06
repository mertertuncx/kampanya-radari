/**
 * Yön 4 — Zaman çizelgesi. Kampanyalar başlangıç→bitiş çubukları olarak bir
 * zaman ekseninde; bugün çizgisi, sürükleyerek gezme (atalet), çubuğa gelince
 * ayrıntı paneli. Aciliyet konumdan okunur: bugün çizgisine yaklaşan bitiş.
 */
import '@fontsource/schibsted-grotesk/400.css'
import '@fontsource/schibsted-grotesk/600.css'
import '@fontsource/schibsted-grotesk/800.css'
import '@fontsource/jetbrains-mono/500.css'
import './d4-timeline.css'
import { Draggable } from 'gsap/Draggable'
import { InertiaPlugin } from 'gsap/InertiaPlugin'
import {
  CAT,
  chipRow,
  countsByCat,
  dayIndex,
  daysLeft,
  escapeHtml,
  flipFilter,
  fmtTRY,
  gsap,
  insurerRanking,
  odometer,
  reduceMotion,
  safeHref,
  shortDate,
  todayTr,
  topByAmount,
} from './shared.js'

gsap.registerPlugin(Draggable, InertiaPlugin)

const PPD = 9 // piksel / gün
const BEFORE = 75
const AFTER = 160
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']

function isoFromIndex(i) {
  return new Date(i * 86_400_000).toISOString().slice(0, 10)
}

export default function mount(root, data) {
  const today = todayTr()
  const t0 = dayIndex(today) - BEFORE
  const t1 = dayIndex(today) + AFTER
  const width = (t1 - t0) * PPD
  const x = (iso) => (Math.min(Math.max(dayIndex(iso), t0), t1) - t0) * PPD
  const list = data.campaigns
  const order = insurerRanking(list).map((r) => r.slug)
  const sorted = [...list].sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug) || (a.endDate || '9').localeCompare(b.endDate || '9'))
  const endingWeek = list.filter((c) => {
    const l = daysLeft(c.endDate, today)
    return l != null && l >= 0 && l <= 7
  }).length
  const fresh = list.filter((c) => c.startDate && dayIndex(today) - dayIndex(c.startDate) <= 14 && dayIndex(c.startDate) <= dayIndex(today)).length
  const top = topByAmount(list)

  const months = []
  for (let i = t0; i <= t1; i++) {
    const iso = isoFromIndex(i)
    if (iso.endsWith('-01')) months.push(`<span class="tl-month" style="left:${(i - t0) * PPD}px">${MONTHS[Number(iso.slice(5, 7)) - 1]}</span>`)
  }

  const rows = sorted
    .map((c) => {
      const s = c.startDate ? x(c.startDate) : 0
      const e = c.endDate ? x(c.endDate) + PPD : width
      const left = daysLeft(c.endDate, today)
      const tone = left != null && left <= 7 ? 'soon' : c.category
      return `<li class="tl-row" data-cat="${c.category}">
        <span class="tl-row__who">${c.logo ? `<img src="${c.logo}" alt="" width="18" height="18" loading="lazy" />` : ''}${escapeHtml(c.short)}</span>
        <span class="tl-row__lane"><a class="tl-bar" data-tone="${tone}" data-open="${!c.endDate}" data-id="${escapeHtml(c.id)}" style="left:${s}px;width:${Math.max(e - s, PPD * 2)}px" ${safeHref(c.sourceUrl) ? `href="${safeHref(c.sourceUrl)}" target="_blank" rel="noopener noreferrer"` : ''}><span class="tl-bar__label">${escapeHtml(c.reward ?? c.name)}</span></a></span>
      </li>`
    })
    .join('')

  root.innerHTML = `
  <div class="tl">
    <header class="tl-head">
      <h1 class="tl-head__title">Kampanya Radarı</h1>
      <dl class="tl-stats">
        <div><dt>Bu hafta bitiyor</dt><dd class="tl-odo" data-v="${endingWeek}"></dd></div>
        <div><dt>Son 14 günde başladı</dt><dd class="tl-odo" data-v="${fresh}"></dd></div>
        <div><dt>Canlı kampanya</dt><dd class="tl-odo" data-v="${list.length}"></dd></div>
        ${top ? `<div><dt>En yüksek ödül · ${escapeHtml(top.short)}</dt><dd class="tl-odo" data-v="${fmtTRY(top.amount)}"></dd></div>` : ''}
      </dl>
      <div class="tl-controls"><div class="tl-chips"></div><p class="tl-hint">Sürükle ya da kaydır · çubuğa gel, ayrıntıyı gör</p></div>
    </header>
    <div class="tl-board">
      <div class="tl-viewport">
        <div class="tl-canvas" style="width:${width + 180}px">
          <div class="tl-axis" style="width:${width}px">${months.join('')}</div>
          <div class="tl-today" style="left:${180 + x(today)}px"><span>Bugün · ${shortDate(today)}</span></div>
          <ul class="tl-rows" style="--w:${width}px">${rows}</ul>
        </div>
      </div>
      <aside class="tl-detail" aria-live="polite"><p class="tl-detail__empty">Bir çubuğun üstüne gel.</p></aside>
    </div>
  </div>`

  root.querySelectorAll('.tl-odo').forEach((el, i) => odometer(el, el.dataset.v, { duration: 1.4, delay: 0.2 + i * 0.12 }))

  const viewport = root.querySelector('.tl-viewport')
  viewport.scrollLeft = Math.max(0, x(today) - 260)
  // Çubuk etiketi görünür alanın soluna yapışır (çubuk sol kenarın dışında başlasa da okunur).
  const bars = [...root.querySelectorAll('.tl-bar')].map((el) => ({ el, label: el.firstElementChild, left: el.offsetLeft, w: el.offsetWidth }))
  let raf = 0
  const pinLabels = () => {
    raf = 0
    const sl = viewport.scrollLeft
    bars.forEach(({ label, left, w }) => {
      const shift = Math.min(Math.max(sl - left, 0), Math.max(w - 140, 0))
      label.style.transform = shift ? `translateX(${shift}px)` : ''
    })
  }
  const onScroll = () => {
    if (!raf) raf = requestAnimationFrame(pinLabels)
  }
  viewport.addEventListener('scroll', onScroll, { passive: true })
  pinLabels()
  const drag = Draggable.create(viewport, { type: 'scrollLeft', inertia: !reduceMotion(), edgeResistance: 0.85, allowNativeTouchScrolling: true, dragClickables: false })

  const detail = root.querySelector('.tl-detail')
  const show = (bar) => {
    const c = list.find((it) => it.id === bar.dataset.id)
    if (!c) return
    const l = daysLeft(c.endDate, today)
    detail.innerHTML = `<p class="tl-detail__who">${escapeHtml(c.insurer)} · ${CAT[c.category] ?? ''}</p>
      <p class="tl-detail__amt">${Number.isFinite(c.amount) ? fmtTRY(c.amount) : ''}</p>
      <p class="tl-detail__reward">${escapeHtml(c.reward ?? '')}</p>
      <p class="tl-detail__name">${escapeHtml(c.name)}</p>
      <p class="tl-detail__dates"><span>${shortDate(c.startDate)}</span> → <span>${shortDate(c.endDate)}</span> · <b>${l == null ? 'süresiz' : l <= 0 ? 'son gün' : `${l} gün kaldı`}</b></p>`
    if (!reduceMotion()) gsap.fromTo(detail.children, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, stagger: 0.03, ease: 'power3.out' })
  }
  root.querySelector('.tl-rows').addEventListener('pointerover', (e) => {
    const bar = e.target.closest('.tl-bar')
    if (bar) show(bar)
  })
  root.querySelector('.tl-rows').addEventListener('focusin', (e) => {
    const bar = e.target.closest('.tl-bar')
    if (bar) show(bar)
  })

  const items = [...root.querySelectorAll('.tl-row')]
  chipRow(root.querySelector('.tl-chips'), countsByCat(list), (cat) =>
    flipFilter(items, (el) => cat === 'all' || el.dataset.cat === cat, { duration: 0.6 }),
  'tl-chip')

  if (!reduceMotion()) {
    gsap.from('.tl-head__title', { y: 30, opacity: 0, duration: 1, ease: 'expo.out' })
    gsap.fromTo('.tl-bar', { scaleX: 0, transformOrigin: 'left center' }, { scaleX: 1, duration: 1.1, ease: 'expo.out', stagger: 0.02, delay: 0.3, clearProps: 'transform' })
    gsap.from('.tl-today', { scaleY: 0, transformOrigin: 'top', duration: 0.9, ease: 'expo.out', delay: 0.2 })
  }
  return () => {
    viewport.removeEventListener('scroll', onScroll)
    drag.forEach((d) => d.kill())
  }
}
