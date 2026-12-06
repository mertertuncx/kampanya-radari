/**
 * Yön 3 — Cüzdan. Her şirket fiziksel bir kart destesi. Desteye dokun → kartlar
 * yelpaze gibi açılıp satıra dizilir (FLIP); karta dokun → detay kartı ekranın
 * ortasına büyür (paylaşılan öğe geçişi). Kart rengi şirketin marka tonundan.
 */
import '@fontsource/figtree/400.css'
import '@fontsource/figtree/600.css'
import '@fontsource/figtree/800.css'
import './d3-wallet.css'
import {
  CAT,
  Flip,
  chipRow,
  countsByCat,
  daysLeft,
  escapeHtml,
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

/** Yaklaşık marka tonları (OKLCH hue) — laboratuvar için; gerçek marka rengi değil. */
const BRAND_HUE = {
  'anadolu-hayat': 245, allianz: 250, agesa: 40, 'hdi-fibaemeklilik': 145, 'qnb-sigorta': 310,
  'qnb-emeklilik': 310, 'turkiye-hayat': 25, 'bnp-paribas-cardif': 160, 'garanti-emeklilik': 165,
  katilim: 150, bereket: 135, metlife: 235,
}

function miniCard(c, today, i) {
  const left = daysLeft(c.endDate, today)
  return `<li class="wl-card" style="--i:${i}" data-cat="${c.category}" data-id="${escapeHtml(c.id)}" tabindex="-1">
    <span class="wl-card__cat">${CAT[c.category] ?? ''}</span>
    <span class="wl-card__amt" data-text="${!Number.isFinite(c.amount)}">${Number.isFinite(c.amount) ? fmtTRY(c.amount) : escapeHtml(c.reward ?? '')}</span>
    <span class="wl-card__name">${escapeHtml(c.name)}</span>
    <span class="wl-card__left">${left == null ? 'Süresiz' : left <= 0 ? 'Son gün' : `${left} gün kaldı`}</span>
  </li>`
}

function deck(group, today) {
  const best = topByAmount(group.items)
  return `<section class="wl-deck" data-slug="${group.slug}" style="--h:${BRAND_HUE[group.slug] ?? 260}">
    <button type="button" class="wl-deck__face" aria-expanded="false">
      <span class="wl-deck__logo">${group.logo ? `<img src="${group.logo}" alt="" width="40" height="40" loading="lazy" />` : escapeHtml(group.short.slice(0, 2))}</span>
      <span class="wl-deck__name">${escapeHtml(group.insurer)}</span>
      <span class="wl-deck__n">${group.items.length} kampanya${best ? ` · en iyi ${fmtTRY(best.amount)}` : ''}</span>
    </button>
    <ul class="wl-deck__cards">${group.items.map((c, i) => miniCard(c, today, i)).join('')}</ul>
  </section>`
}

export default function mount(root, data) {
  const today = todayTr()
  const list = data.campaigns
  const groups = insurerRanking(list).map((r) => ({ ...r, items: list.filter((c) => c.slug === r.slug) }))
  const top = topByAmount(list)

  root.innerHTML = `
  <div class="wl">
    <header class="wl-head">
      <h1 class="wl-head__title">Kampanya<br />Radarı</h1>
      <p class="wl-head__lede">${groups.length} şirketin <span class="wl-odo"></span> canlı kampanyası. Bir desteye dokun, kampanyalar açılsın.</p>
      ${top ? `<p class="wl-head__top">En yüksek ödül <b>${fmtTRY(top.amount)}</b> · ${escapeHtml(top.short)}</p>` : ''}
      <div class="wl-chips"></div>
    </header>
    <div class="wl-wall">${groups.map((g) => deck(g, today)).join('')}</div>
    <div class="wl-sheet" hidden><div class="wl-sheet__scrim"></div><article class="wl-sheet__card" role="dialog" aria-modal="true" aria-labelledby="wl-sheet-t"></article></div>
  </div>`

  const wall = root.querySelector('.wl-wall')
  const decks = [...root.querySelectorAll('.wl-deck')]
  odometer(root.querySelector('.wl-odo'), String(list.length), { duration: 1.2, delay: 0.3 })

  const flipAll = (mutate, opts = {}) => {
    const targets = root.querySelectorAll('.wl-deck, .wl-card')
    const state = Flip.getState(targets)
    mutate()
    if (reduceMotion()) return
    Flip.from(state, { duration: 0.75, ease: 'expo.inOut', nested: true, stagger: 0.015, ...opts })
  }

  wall.addEventListener('click', (e) => {
    const face = e.target.closest('.wl-deck__face')
    if (face) {
      const d = face.closest('.wl-deck')
      const open = d.dataset.open !== 'true'
      flipAll(() => {
        decks.forEach((x) => {
          x.dataset.open = String(x === d && open)
          x.querySelector('.wl-deck__face').setAttribute('aria-expanded', String(x === d && open))
        })
      })
      if (open) {
        window.setTimeout(
          () => d.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }),
          reduceMotion() ? 0 : 420,
        )
      }
      return
    }
    const cardEl = e.target.closest('.wl-card')
    if (cardEl && cardEl.closest('.wl-deck').dataset.open === 'true') openSheet(cardEl)
  })

  chipRow(root.querySelector('.wl-chips'), countsByCat(list), (cat) =>
    flipAll(() => {
      root.querySelectorAll('.wl-card').forEach((el) => {
        el.hidden = !(cat === 'all' || el.dataset.cat === cat)
      })
      decks.forEach((d) => {
        d.hidden = !d.querySelector('.wl-card:not([hidden])')
      })
    }),
  'wl-chip')

  const sheet = root.querySelector('.wl-sheet')
  const sheetCard = root.querySelector('.wl-sheet__card')
  let lastCard = null
  function openSheet(cardEl) {
    const c = list.find((x) => x.id === cardEl.dataset.id)
    if (!c) return
    lastCard = cardEl
    const href = safeHref(c.sourceUrl)
    sheetCard.style.setProperty('--h', cardEl.closest('.wl-deck').style.getPropertyValue('--h'))
    sheetCard.innerHTML = `
      <button type="button" class="wl-sheet__close" aria-label="Kapat">×</button>
      <p class="wl-sheet__who">${escapeHtml(c.insurer)} · ${CAT[c.category] ?? ''}</p>
      <h2 id="wl-sheet-t" class="wl-sheet__amt" data-text="${!Number.isFinite(c.amount)}">${Number.isFinite(c.amount) ? fmtTRY(c.amount) : escapeHtml(c.reward ?? '')}</h2>
      ${Number.isFinite(c.amount) ? `<p class="wl-sheet__reward">${escapeHtml(c.reward ?? '')}</p>` : ''}
      <p class="wl-sheet__name">${escapeHtml(c.name)}</p>
      <dl class="wl-sheet__meta"><div><dt>Başlangıç</dt><dd>${shortDate(c.startDate)}</dd></div><div><dt>Bitiş</dt><dd>${shortDate(c.endDate)}</dd></div><div><dt>Kaynak</dt><dd>${escapeHtml(c.sourceName ?? '')}</dd></div></dl>
      ${href ? `<a class="wl-sheet__go" href="${href}" target="_blank" rel="noopener noreferrer">Kampanya sayfasına git →</a>` : ''}`
    const state = Flip.getState(cardEl)
    sheet.hidden = false
    if (!reduceMotion()) {
      Flip.from(state, { targets: sheetCard, duration: 0.6, ease: 'expo.out', absolute: true, scale: true })
      gsap.fromTo('.wl-sheet__scrim', { opacity: 0 }, { opacity: 1, duration: 0.4 })
      gsap.from(sheetCard.children, { opacity: 0, y: 12, duration: 0.5, delay: 0.2, stagger: 0.04, ease: 'power3.out' })
    }
    sheetCard.querySelector('.wl-sheet__close').focus()
  }
  function closeSheet() {
    if (sheet.hidden) return
    const done = () => {
      sheet.hidden = true
      lastCard?.focus({ preventScroll: true })
    }
    if (reduceMotion() || !lastCard) return done()
    const state = Flip.getState(sheetCard)
    Flip.from(state, { targets: lastCard, duration: 0.5, ease: 'expo.inOut', absolute: true, scale: true })
    gsap.to('.wl-sheet__scrim', { opacity: 0, duration: 0.3, onComplete: done })
    gsap.set(sheetCard, { opacity: 0 })
    gsap.delayedCall(0.3, () => gsap.set(sheetCard, { clearProps: 'opacity' }))
  }
  sheet.addEventListener('click', (e) => {
    if (e.target.classList.contains('wl-sheet__scrim') || e.target.closest('.wl-sheet__close')) closeSheet()
  })
  const onKey = (e) => {
    if (e.key === 'Escape') closeSheet()
  }
  document.addEventListener('keydown', onKey)

  if (!reduceMotion()) {
    gsap.from('.wl-head > *', { y: 24, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.08 })
    gsap.from(decks, { y: 40, rotate: (i) => (i % 2 ? 2 : -2), opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.05, delay: 0.2 })
  }
  return () => document.removeEventListener('keydown', onKey)
}
