/**
 * Zengin kampanya detayı — iki yönün ortak paneli. Kartta yazanın ötesini verir:
 * özet, nasıl katılınır, ürün, süre ilerlemesi, şirketin resmî ölçeği (EGM),
 * aynı şirketin diğer kampanyaları ve benzer türdeki rakip kampanyalar.
 * Açılış: tıklanan kart panele dönüşür (FLIP paylaşılan öğe). Esc / arka plan kapatır.
 */
import { CAT, Flip, TYPE, daysLeft, dayIndex, escapeHtml, gsap, headlineFigure, reduceMotion, safeHref, shortDate, todayTr } from './shared.js'
import { typeIcon } from './icons.js'
import { emblem } from './emblems.js'

const NUM = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 })
const BIG = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 })

function progress(c, today) {
  if (!c.startDate || !c.endDate) return null
  const total = dayIndex(c.endDate) - dayIndex(c.startDate)
  if (total <= 0) return null
  const done = Math.min(Math.max(dayIndex(today) - dayIndex(c.startDate), 0), total)
  return Math.round((done / total) * 100)
}

function miniList(items, label) {
  if (!items.length) return ''
  return `<section class="dt-more"><h3>${label}</h3><ul>${items
    .map((o) => {
      const f = headlineFigure(o)
      return `<li><button type="button" class="dt-more__item" data-id="${escapeHtml(o.id)}">
        <span class="dt-more__fig">${f ? escapeHtml(f.text) : typeIcon(o.type)}</span>
        <span class="dt-more__txt"><b>${escapeHtml(o.short)}</b> ${escapeHtml(o.name)}</span>
      </button></li>`
    })
    .join('')}</ul></section>`
}

function render(c, data, today) {
  const fig = headlineFigure(c)
  const left = daysLeft(c.endDate, today)
  const pct = progress(c, today)
  const href = safeHref(c.sourceUrl)
  const ins = (data.insurers ?? []).find((i) => i.slug === c.slug)
  const sameInsurer = data.campaigns.filter((o) => o.slug === c.slug && o.id !== c.id).slice(0, 4)
  const similar = data.campaigns.filter((o) => o.type === c.type && o.slug !== c.slug).slice(0, 3)
  const scale =
    ins && (ins.participants || ins.voluntaryFund)
      ? `<section class="dt-scale"><h3>${escapeHtml(c.short)} resmî verilerle</h3><dl>
          ${ins.participants ? `<div><dt>BES katılımcısı</dt><dd>${NUM.format(ins.participants)}</dd></div>` : ''}
          ${ins.voluntaryFund ? `<div><dt>Fon büyüklüğü</dt><dd>₺${BIG.format(ins.voluntaryFund)}</dd></div>` : ''}
        </dl><p class="dt-note">Kaynak: EGM şirket bazlı veriler</p></section>`
      : ''
  return `
    <button type="button" class="dt-close" aria-label="Kapat">×</button>
    <header class="dt-head">
      ${c.logo ? `<img class="dt-logo" src="${c.logo}" alt="" width="44" height="44" />` : ''}
      <span class="dt-ems">${emblem(c.category, 'em', 56)}${emblem(c.type, 'em', 56)}</span>
      <div><p class="dt-who">${escapeHtml(c.insurer)}</p>
      <p class="dt-tags"><span>${typeIcon(c.type)} ${TYPE[c.type] ?? 'Kampanya'}</span><span>${CAT[c.category] ?? ''}</span>${c.product ? `<span>${escapeHtml(c.product)}</span>` : ''}</p></div>
    </header>
    <div class="dt-grid">
      <div class="dt-main">
        ${fig ? `<p class="dt-fig" data-kind="${fig.kind}">${escapeHtml(fig.text)}</p>` : ''}
        <h2 id="dt-title" class="dt-reward">${escapeHtml(c.reward ?? c.name)}</h2>
        <p class="dt-name">${escapeHtml(c.name)}</p>
        ${c.summary ? `<p class="dt-summary">${escapeHtml(c.summary)}</p>` : ''}
        ${c.action ? `<section class="dt-how"><h3>Nasıl katılırım?</h3><p>${escapeHtml(c.action)}</p></section>` : ''}
        <section class="dt-time"><h3>Süre</h3>
          <p class="dt-dates"><span>${shortDate(c.startDate)}</span><span class="dt-arrow">→</span><span>${c.endDate ? shortDate(c.endDate) : 'bitiş tarihi belirtilmemiş'}</span>
          ${left == null ? '' : `<b data-urgent="${left <= 7}">${left <= 0 ? 'son gün' : `${left} gün kaldı`}</b>`}</p>
          ${pct != null ? `<div class="dt-bar" role="img" aria-label="Sürenin yüzde ${pct}'i geçti"><span style="--p:${pct / 100}"></span></div>` : ''}
        </section>
        ${href ? `<a class="dt-go" href="${href}" target="_blank" rel="noopener noreferrer">Kampanya sayfasına git <span aria-hidden="true">→</span><span class="dt-go__host">${escapeHtml(c.sourceName ?? '')}</span></a>` : ''}
      </div>
      <aside class="dt-side">
        ${scale}
        ${miniList(sameInsurer, `${escapeHtml(c.short)} diğer kampanyalar`)}
        ${miniList(similar, `Benzer: diğer şirketlerde ${TYPE[c.type]?.toLocaleLowerCase('tr') ?? 'kampanyalar'}`)}
      </aside>
    </div>`
}

/**
 * Detay katmanını kur. Dönen open(cardEl, id) kartı panele dönüştürür.
 * @param {HTMLElement} root  yönün kök öğesi (tema değişkenleri için; katman body'ye eklenir)
 */
export function createDetail(root, data, { theme = 'light' } = {}) {
  const today = todayTr()
  const layer = document.createElement('div')
  layer.className = 'dt'
  layer.dataset.theme = theme
  layer.hidden = true
  layer.innerHTML = '<div class="dt-scrim"></div><article class="dt-panel" role="dialog" aria-modal="true" aria-labelledby="dt-title"></article>'
  // body'ye eklenir: açıkken sahne ve üst çubuk `inert` olur, odak panelde kalır.
  document.body.appendChild(layer)
  const background = () => [document.getElementById('stage'), document.querySelector('.lab-bar')].filter(Boolean)
  const panel = layer.querySelector('.dt-panel')
  const scrim = layer.querySelector('.dt-scrim')
  let origin = null
  let closing = null

  const fill = (id) => {
    const c = data.campaigns.find((x) => x.id === id)
    if (!c) return false
    panel.innerHTML = render(c, data, today)
    panel.scrollTop = 0
    return true
  }

  function open(cardEl, id) {
    if (closing) {
      closing.kill()
      closing = null
      gsap.killTweensOf([panel, scrim])
      gsap.set([panel, scrim], { clearProps: 'all' })
    }
    if (!fill(id)) return
    origin = cardEl
    // Kart ile panel aynı flip kimliğini taşır → Flip kartın kutusunu panele aktarır.
    if (cardEl) cardEl.dataset.flipId = 'dt-card'
    panel.dataset.flipId = 'dt-card'
    const state = cardEl ? Flip.getState(cardEl) : null
    if (cardEl) delete cardEl.dataset.flipId
    layer.hidden = false
    background().forEach((el) => (el.inert = true))
    document.documentElement.style.overflow = 'hidden'
    if (!reduceMotion()) {
      if (state) Flip.from(state, { targets: panel, duration: 0.65, ease: 'expo.out', scale: true })
      gsap.fromTo(scrim, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'power2.out' })
      gsap.from(panel.querySelectorAll('.dt-head, .dt-main > *, .dt-side > *'), { opacity: 0, y: 14, duration: 0.55, delay: 0.18, stagger: 0.035, ease: 'power3.out' })
      const bar = panel.querySelector('.dt-bar span')
      if (bar) gsap.from(bar, { scaleX: 0, duration: 1.1, delay: 0.35, ease: 'expo.out' })
    }
    panel.querySelector('.dt-close').focus()
  }

  function swap(id) {
    if (reduceMotion()) {
      fill(id)
      panel.querySelector('.dt-close').focus()
      return
    }
    gsap.to(panel.children, {
      opacity: 0,
      y: -8,
      duration: 0.18,
      ease: 'power2.in',
      onComplete: () => {
        fill(id)
        gsap.from(panel.querySelectorAll('.dt-head, .dt-main > *, .dt-side > *'), { opacity: 0, y: 12, duration: 0.45, stagger: 0.03, ease: 'power3.out' })
        panel.querySelector('.dt-close').focus()
      },
    })
  }

  function close() {
    if (layer.hidden || closing) return
    const done = () => {
      closing = null
      layer.hidden = true
      background().forEach((el) => (el.inert = false))
      document.documentElement.style.overflow = ''
      gsap.set(panel, { clearProps: 'all' })
      origin?.focus({ preventScroll: true })
    }
    if (reduceMotion()) return done()
    closing = gsap
      .timeline({ onComplete: done })
      .to(panel, { opacity: 0, y: 24, scale: 0.97, duration: 0.28, ease: 'power2.in' })
      .to(scrim, { opacity: 0, duration: 0.3 }, 0)
  }

  layer.addEventListener('click', (e) => {
    if (e.target === scrim || e.target.closest('.dt-close')) return close()
    const more = e.target.closest('.dt-more__item')
    if (more) swap(more.dataset.id)
  })
  const onKey = (e) => {
    if (layer.hidden) return
    if (e.key === 'Escape') return close()
    if (e.key !== 'Tab') return
    // Odak tuzağı: arka plan inert; panelin ilk/son odaklanabiliri arasında döner.
    const f = [...panel.querySelectorAll('button, a[href]')]
    if (!f.length) return
    const first = f[0]
    const last = f[f.length - 1]
    if (e.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
      e.preventDefault()
      first.focus()
    }
  }
  document.addEventListener('keydown', onKey)
  return {
    open,
    destroy: () => {
      document.removeEventListener('keydown', onKey)
      document.documentElement.style.overflow = ''
      background().forEach((el) => (el.inert = false))
      layer.remove()
    },
  }
}
