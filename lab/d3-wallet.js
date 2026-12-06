/**
 * Yön B — Cüzdan (tur 2). Her şirket bir kart destesi; desteye dokun → kartlar
 * akarak dizilir; karta dokun → zengin detay paneline dönüşür.
 * Tur 2 değişiklikleri (Mert: "filtre/kart geçişinde takılma", "detayda kartta
 * yazandan fazlası yok"):
 *  - Kapalı destenin arka kartları artık sahte katmanlar (CSS); gerçek kartlar
 *    yalnız açıkken DOM akışında → FLIP ile CSS transform'ları yarışmıyor.
 *  - Açma/kapama ve filtre tek ortak akışta (flipReflow, nested): desteler kayar,
 *    kartlar sırayla süzülür, önceki animasyon hep tamamlanır.
 *  - Detay: özet, nasıl katılırım, süre ilerlemesi, şirketin EGM ölçeği, aynı
 *    şirketin diğer kampanyaları, diğer şirketlerdeki benzerleri.
 *  - Kartlar <button>: klavyeyle açılır; Esc kapatır.
 */
import '@fontsource/figtree/400.css'
import '@fontsource/figtree/600.css'
import '@fontsource/figtree/800.css'
import './d3-wallet.css'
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
  flipReflow,
  fmtTRY,
  gsap,
  headlineFigure,
  insurerRanking,
  isFresh,
  odometer,
  reduceMotion,
  todayTr,
  topByAmount,
  debounce,
  matchQuery,
} from './shared.js'

/** Yaklaşık marka tonları (OKLCH hue) — laboratuvar için; resmî marka rengi değil. */
const BRAND_HUE = {
  'anadolu-hayat': 245, allianz: 250, agesa: 40, 'hdi-fibaemeklilik': 145, 'qnb-sigorta': 310,
  'qnb-emeklilik': 310, 'turkiye-hayat': 25, 'bnp-paribas-cardif': 160, 'garanti-emeklilik': 165,
  katilim: 150, bereket: 135, metlife: 235,
}

function miniCard(c, today) {
  const fig = headlineFigure(c)
  const left = daysLeft(c.endDate, today)
  const urgent = left != null && left >= 0 && left <= 7
  return `<li class="wl-card" data-cat="${c.category}" data-id="${escapeHtml(c.id)}">
    <button type="button" class="wl-card__in">
      <span class="wl-card__em">${emblem(c.type, 'em', 52)}</span>
      <span class="wl-card__row"><span class="wl-card__type">${typeIcon(c.type)}${TYPE[c.type] ?? 'Kampanya'}</span>${isFresh(c, today) ? '<span class="wl-card__new">Yeni</span>' : ''}</span>
      ${fig ? `<span class="wl-card__fig">${escapeHtml(fig.text)}</span>` : ''}
      <span class="wl-card__reward" data-lead="${!fig}">${escapeHtml(c.reward ?? c.name)}</span>
      <span class="wl-card__name">${escapeHtml(c.name)}</span>
      <span class="wl-card__foot"><span>${CAT[c.category] ?? ''}</span><span data-urgent="${urgent}">${left == null ? 'Bitiş belirtilmemiş' : left <= 0 ? 'Son gün' : `${left} gün`}</span></span>
    </button>
  </li>`
}

function deck(group, today) {
  const best = topByAmount(group.items)
  const freshN = group.items.filter((c) => isFresh(c, today)).length
  return `<section class="wl-deck" data-slug="${group.slug}" data-n="${Math.min(group.items.length, 3)}" style="--h:${BRAND_HUE[group.slug] ?? 260}">
    <button type="button" class="wl-deck__face" aria-expanded="false">
      <span class="wl-deck__logo">${group.logo ? `<img src="${group.logo}" alt="" width="40" height="40" loading="lazy" />` : escapeHtml(group.short.slice(0, 2))}</span>
      <span class="wl-deck__name">${escapeHtml(group.insurer)}</span>
      <span class="wl-deck__meta"><span class="wl-deck__n" data-total="${group.items.length}">${group.items.length} kampanya</span>${best ? ` · en iyi ${fmtTRY(best.amount)}` : ''}${freshN ? ` · <b>${freshN} yeni</b>` : ''}</span>
      <span class="wl-deck__types" aria-hidden="true">${[...new Set(group.items.map((c) => c.type))].slice(0, 5).map((t) => emblem(t, 'em', 30)).join('')}</span>
      <span class="wl-deck__chev" aria-hidden="true"></span>
    </button>
    <ul class="wl-deck__cards">${group.items.map((c) => miniCard(c, today)).join('')}</ul>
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
      <p class="wl-head__lede">${groups.length} şirketin <span class="wl-odo"></span> canlı kampanyası. Bir desteye dokun, kampanyalar açılsın; karta dokun, ayrıntısı gelsin.</p>
      ${top ? `<p class="wl-head__top">En yüksek ödül <b>${fmtTRY(top.amount)}</b> · ${escapeHtml(top.short)}</p>` : ''}
      <div class="wl-tools">
        <label class="wl-search"><span class="visually-hidden">Kampanya ara</span>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" placeholder="Şirket, ödül, ürün ara" autocomplete="off" />
        </label>
        <div class="wl-chips" role="group" aria-label="Kategori"></div>
      </div>
    </header>
    <div class="wl-wall">${groups.map((g) => deck(g, today)).join('')}</div>
    <div class="wl-empty" hidden><p>Bu aramada kampanya yok.</p><button type="button" class="wl-empty__reset">Temizle</button></div>
  </div>`

  const wall = root.querySelector('.wl-wall')
  const decks = [...wall.querySelectorAll('.wl-deck')]
  const cards = [...wall.querySelectorAll('.wl-card')]
  let cat = 'all'
  let q = ''
  let fadeSwap = null
  const byIdData = new Map(list.map((c) => [c.id, c]))
  const empty = root.querySelector('.wl-empty')
  const input = root.querySelector('.wl-search input')

  // Desteler FLIP ile kayar; kartlar ayrı, kendi koreografisiyle süzülür (iç içe
  // mutlak konumlandırma yok → üst üste binme/takılma yok).
  const revealCards = (d) => {
    if (reduceMotion() || !d) return
    const visible = [...d.querySelectorAll('.wl-card:not([hidden])')]
    gsap.fromTo(
      visible,
      { opacity: 0, y: -18, scale: 0.96 },
      { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: 'expo.out', delay: 0.12, stagger: 0.045, clearProps: 'transform,opacity' },
    )
  }
  const openDeck = () => decks.find((d) => d.dataset.open === 'true') ?? null
  const moveDecks = (mutate) => flipReflow(wall, decks, mutate, { duration: 0.7 })

  const applyCat = () => {
    cards.forEach((el) => (el.hidden = !((cat === 'all' || el.dataset.cat === cat) && matchQuery(byIdData.get(el.dataset.id), q))))
    decks.forEach((d) => {
      const n = d.querySelectorAll('.wl-card:not([hidden])').length
      d.hidden = n === 0
      const label = d.querySelector('.wl-deck__n')
      const total = Number(label.dataset.total)
      // Filtre varken "3 / 9 kampanya": destenin ne kadarının eşleştiğini gösterir.
      label.textContent = n === total ? `${total} kampanya` : `${n} / ${total} kampanya`
    })
    empty.hidden = decks.some((d) => !d.hidden)
  }

  const setOpen = (target) => {
    decks.forEach((d) => {
      const on = d === target
      d.dataset.open = String(on)
      d.querySelector('.wl-deck__face').setAttribute('aria-expanded', String(on))
    })
  }

  odometer(root.querySelector('.wl-odo'), String(list.length), { duration: 1.2, delay: 0.3 })

  const detail = createDetail(root.querySelector('.wl'), data, { theme: 'wallet' })

  wall.addEventListener('click', (e) => {
    const face = e.target.closest('.wl-deck__face')
    if (face) {
      const d = face.closest('.wl-deck')
      const opening = d.dataset.open !== 'true'
      const prev = openDeck()
      const go = () => {
        moveDecks(() => setOpen(opening ? d : null))
        if (opening) revealCards(d)
      }
      // Açık deste kapanırken kartları önce hızla söndür, sonra desteleri kaydır.
      if (prev && !reduceMotion()) {
        gsap.to(prev.querySelectorAll('.wl-card'), { opacity: 0, y: -10, duration: 0.16, ease: 'power2.in', onComplete: () => {
          gsap.set(prev.querySelectorAll('.wl-card'), { clearProps: 'opacity,transform' })
          go()
        } })
      } else go()
      if (opening) {
        window.setTimeout(
          () => d.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }),
          reduceMotion() ? 0 : 380,
        )
      }
      return
    }
    const cardEl = e.target.closest('.wl-card')
    if (cardEl) {
      const panelHue = cardEl.closest('.wl-deck').style.getPropertyValue('--h')
      document.querySelector('.dt[data-theme="wallet"]')?.style.setProperty('--h', panelHue)
      detail.open(cardEl.querySelector('button'), cardEl.dataset.id)
    }
  })

  const refilter = () => {
      // Filtre açık destenin boyunu çok değiştirebilir (9 kart ↔ 1 kart): desteleri
      // yüzlerce piksel kaydırmak yerine kısa bir söndür → değiştir → sırayla belir.
      if (reduceMotion()) return applyCat()
      fadeSwap?.kill()
      fadeSwap = gsap
        .timeline()
        .to(wall, { opacity: 0, y: 6, duration: 0.16, ease: 'power2.in' })
        .add(() => {
          applyCat()
          gsap.set(wall, { opacity: 1, y: 0 })
          const shown = [...wall.querySelectorAll('.wl-deck:not([hidden])')]
          const firstCards = [...(openDeck()?.querySelectorAll('.wl-card:not([hidden])') ?? [])]
          gsap.fromTo(
            [...shown.slice(0, 1), ...firstCards, ...shown.slice(1)],
            { opacity: 0, y: 14 },
            { opacity: 1, y: 0, duration: 0.5, ease: 'expo.out', stagger: 0.03, clearProps: 'opacity,transform' },
          )
        })
  }
  chipRow(root.querySelector('.wl-chips'), countsByCat(list), (next) => {
    cat = next
    refilter()
  }, 'wl-chip')
  input.addEventListener('input', debounce(() => {
    q = input.value
    refilter()
  }))
  root.querySelector('.wl-empty__reset').addEventListener('click', () => {
    input.value = ''
    q = ''
    root.querySelector('.wl-chip[data-cat="all"]').click()
  })

  // İmleçle hafif eğilme — açık destedeki kartlar fiziksel nesne gibi tepki verir
  // (yay benzeri yumuşatma, quickTo). Dokunmatik ve azaltılmış harekette kapalı.
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
  const onMove = (e) => {
    const btn = e.target.closest('.wl-deck[data-open="true"] .wl-card__in')
    if (!btn) return
    const r = btn.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width - 0.5
    const py = (e.clientY - r.top) / r.height - 0.5
    gsap.to(btn, { rotateY: px * 7, rotateX: -py * 7, transformPerspective: 700, duration: 0.5, ease: 'power3.out', overwrite: 'auto' })
  }
  const onLeave = (e) => {
    const btn = e.target.closest?.('.wl-card__in')
    if (btn && !btn.contains(e.relatedTarget)) gsap.to(btn, { rotateX: 0, rotateY: 0, duration: 0.7, ease: 'elastic.out(1, 0.6)' })
  }
  if (fine && !reduceMotion()) {
    wall.addEventListener('pointermove', onMove)
    wall.addEventListener('pointerout', onLeave)
  }

  if (!reduceMotion()) {
    gsap.from('.wl-head > *', { y: 24, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.08 })
    gsap.from(decks, { y: 40, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.05, delay: 0.2, clearProps: 'transform,opacity' })
  }
  return () => detail.destroy()
}
