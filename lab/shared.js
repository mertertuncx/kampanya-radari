/**
 * Laboratuvar ortak yardımcıları — biçimleme, tarih, hareket tercihleri,
 * FLIP filtreleme ve rakam silindiri (odometer). Tüm yönler bunları paylaşır.
 */
import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'

gsap.registerPlugin(Flip)

export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const TRY = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 })
export const fmtTRY = (n) => (Number.isFinite(n) ? `₺${TRY.format(n)}` : null)

const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
export function shortDate(iso) {
  if (!iso) return '—'
  const [, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

/** Bugün (TR takvim günü) 'YYYY-MM-DD'. */
export function todayTr() {
  const ms = Date.now() + 3 * 3600_000
  return new Date(ms).toISOString().slice(0, 10)
}

const DAY = 86_400_000
export const dayIndex = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY)
export function daysLeft(endDate, today = todayTr()) {
  if (!endDate) return null
  return dayIndex(endDate) - dayIndex(today)
}

export const CAT = { bes: 'BES', hayat: 'Hayat', marka: 'Ayrıcalık' }
export const CATS = [
  { id: 'all', label: 'Tümü' },
  { id: 'bes', label: 'BES' },
  { id: 'hayat', label: 'Hayat' },
  { id: 'marka', label: 'Ayrıcalık' },
]

export const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** Güvenli dış bağlantı (yalnız http/https). */
export function safeHref(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch {
    return null // geçersiz URL → bağlantı verilmez
  }
}

/**
 * FLIP filtreleme: öğelerin konumunu kaydet → görünürlüğü değiştir → eski
 * konumdan yenisine akış. Giren öğe ölçekle belirir, çıkan söner.
 * @param {HTMLElement[]} items
 * @param {(el: HTMLElement) => boolean} keep
 */
export function flipFilter(items, keep, { duration = 0.6, ease = 'expo.out' } = {}) {
  const state = Flip.getState(items)
  items.forEach((el) => {
    el.hidden = !keep(el)
  })
  if (reduceMotion()) return
  Flip.from(state, {
    duration,
    ease,
    absolute: true,
    nested: true,
    onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.45, ease: 'power3.out' }),
    onLeave: (els) => gsap.to(els, { opacity: 0, scale: 0.94, duration: 0.25, ease: 'power2.in' }),
  })
}

/**
 * Rakam silindiri: metindeki her rakam 0–9 sütununda kayar (tabular). Rakam
 * olmayan karakterler düz kalır. Ekran okuyucu için tam değer aria-label'da.
 */
export function odometer(el, text, { duration = 1.1, delay = 0, stagger = 0.04 } = {}) {
  el.setAttribute('aria-label', text)
  el.innerHTML = [...text]
    .map((ch) =>
      /\d/.test(ch)
        ? `<span class="odo" aria-hidden="true"><span class="odo__col" data-d="${ch}">${'0123456789'
            .split('')
            .map((n) => `<span>${n}</span>`)
            .join('')}</span></span>`
        : `<span aria-hidden="true"${ch === '₺' ? ' class="cur"' : ''}>${escapeHtml(ch)}</span>`,
    )
    .join('')
  const cols = el.querySelectorAll('.odo__col')
  // Bitince düz metne dön: oransal rakamlı yazı tiplerinde sütun genişliği boşluk bırakmasın.
  const settle = () => {
    el.innerHTML = escapeHtml(text).replace('₺', '<span class="cur">₺</span>')
  }
  if (reduceMotion()) {
    settle()
    return
  }
  gsap.fromTo(
    cols,
    { yPercent: 0 },
    {
      yPercent: (i, c) => -10 * Number(c.dataset.d),
      duration,
      delay,
      ease: 'expo.out',
      stagger: { each: stagger, from: 'end' },
      onComplete: settle,
    },
  )
}

/** Kategori sayıları (filtre çiplerinde). */
export function countsByCat(list) {
  const out = { all: list.length, bes: 0, hayat: 0, marka: 0 }
  list.forEach((c) => {
    if (out[c.category] != null) out[c.category] += 1
  })
  return out
}

/** En yüksek ₺ ödüllü kampanya (yalnız sayısal ödül). */
export function topByAmount(list) {
  return [...list].filter((c) => Number.isFinite(c.amount)).sort((a, b) => b.amount - a.amount)[0] ?? null
}

/** Şirket başına kampanya sayısı, çoktan aza. */
export function insurerRanking(list) {
  const m = new Map()
  list.forEach((c) => {
    const cur = m.get(c.slug) ?? { slug: c.slug, short: c.short, insurer: c.insurer, logo: c.logo, n: 0 }
    m.set(c.slug, { ...cur, n: cur.n + 1 })
  })
  return [...m.values()].sort((a, b) => b.n - a.n || a.short.localeCompare(b.short, 'tr'))
}

/** Filtre çipleri: tıklanınca onChange(id); aktif çip aria-pressed. */
export function chipRow(container, counts, onChange, cls = 'chip') {
  container.innerHTML = CATS.map(
    (c, i) =>
      `<button type="button" class="${cls}" data-cat="${c.id}" aria-pressed="${i === 0}">${c.label}<span class="${cls}__n">${counts[c.id] ?? 0}</span></button>`,
  ).join('')
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-cat]')
    if (!btn) return
    container.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
    onChange(btn.dataset.cat)
  })
}

export { gsap, Flip }
