/**
 * Laboratuvar ortak yardımcıları — biçimleme, tarih, hareket tercihleri,
 * FLIP filtreleme ve rakam silindiri (odometer). Tüm yönler bunları paylaşır.
 */
import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'
import { emblem } from './emblems.js'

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

/** Kapsayıcı başına çalışan FLIP zaman çizelgesi — yeni filtre gelince eskisi biter. */
const running = new WeakMap()

/**
 * FLIP yeniden akış (filtre ya da sıralama): öğelerin konumunu kaydet → DOM'u
 * değiştir (mutate) → eski konumdan yenisine tek, kesintisiz hareket.
 * Pürüzsüzlük için: önceki animasyon hemen tamamlanır (üst üste binmez), çıkan
 * öğe hızlı söner, giren öğe kısa bir gecikmeyle süzülür, kapsayıcının yüksekliği
 * de animasyonla değişir (sayfa zıplamaz). Öğelerde CSS transform/opacity
 * geçişi OLMAMALI — GSAP ile yarışır.
 * @param {HTMLElement} container
 * @param {HTMLElement[]} items
 * @param {() => void} mutate
 */
export function flipReflow(container, items, mutate, { duration = 0.7, ease = 'expo.out', nested = false } = {}) {
  running.get(container)?.progress(1)
  const shown = (el) => !el.hidden && el.offsetParent !== null
  const before = new Set(items.filter(shown))
  const state = Flip.getState(items, { props: 'opacity' })
  const h0 = container.offsetHeight
  mutate()
  if (reduceMotion()) return
  const h1 = container.offsetHeight
  // Yalnız ÇIKAN öğeler akış dışı (absolute) söner; kalanlar ve girenler akışta
  // kalır → hiçbir kart kapsayıcının köşesine/sayfanın üstüne sıçramaz.
  const leaving = [...before].filter((el) => !shown(el))
  const tl = Flip.from(state, {
    duration,
    ease,
    absolute: leaving.length ? leaving : false,
    prune: true,
    nested,
    onEnter: (els) =>
      gsap.fromTo(
        els,
        { opacity: 0, y: 18, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: 'expo.out', delay: 0.08, stagger: 0.03 },
      ),
    onLeave: (els) => gsap.to(els, { opacity: 0, scale: 0.96, duration: 0.2, ease: 'power2.in' }),
    onComplete: () => running.delete(container),
  })
  // Yükseklik değişimi de akar (sayfa altı zıplamaz).
  if (h0 !== h1) tl.fromTo(container, { height: h0 }, { height: h1, duration, ease, clearProps: 'height' }, 0)
  running.set(container, tl)
}

/** Filtre: keep(el) false olan öğe gizlenir. */
export function flipFilter(container, items, keep, opts) {
  flipReflow(container, items, () => items.forEach((el) => (el.hidden = !keep(el))), opts)
}

/** Sıralama: öğeleri verilen sırayla kapsayıcıya yeniden ekle. */
export function flipSort(container, items, ordered, opts) {
  flipReflow(container, items, () => ordered.forEach((el) => container.appendChild(el)), opts)
}

export const TYPE = {
  'ek-katki': 'Ek katkı',
  cekilis: 'Çekiliş',
  hediye: 'Hediye',
  indirim: 'İndirim',
  taksit: 'Taksit',
  sadakat: 'Sadakat',
  tavsiye: 'Tavsiye',
  hosgeldin: 'Hoş geldin',
}

/**
 * Kartın "manşet rakamı": ödül metninden en anlamlı tek değer. Her kartın bir
 * çapası olsun diye ₺ → % → mil → taksit sırasıyla aranır; yoksa null.
 */
export function headlineFigure(c) {
  if (Number.isFinite(c.amount)) return { kind: 'tl', text: fmtTRY(c.amount) }
  const r = String(c.reward ?? '')
  const pct = r.match(/%\s?(\d+(?:[.,]\d+)?)/)
  if (pct) return { kind: 'pct', text: `%${pct[1]}` }
  // Kademeli mil (ör. "5.000 Mil veya 50.000'e varan Mil"): en yüksek kademe, "varan" ile.
  const miles = [...r.matchAll(/(\d[\d.]*)\s*(?:'?[ey]?\s*varan\s*)?mil\b/gi)]
  if (miles.length) {
    const toNum = (s) => Number(s.replace(/\./g, ''))
    const best = miles.reduce((a, m) => (toNum(m[1]) > toNum(a[1]) ? m : a))
    return { kind: 'mil', text: miles.length > 1 ? `${best[1]} mile varan` : `${best[1]} mil` }
  }
  const tak = r.match(/(\d+)\s*taksit/i)
  if (tak) return { kind: 'taksit', text: `${tak[1]} taksit` }
  return null
}

/** Önem puanı: ödül büyüklüğü + yenilik + aciliyet (sıralama ve vurgu için). */
export function importance(c, today = todayTr()) {
  const amt = Number.isFinite(c.amount) ? Math.log10(Math.max(c.amount, 1)) / 5 : 0 // ₺100.000 → 1
  const age = c.startDate ? dayIndex(today) - dayIndex(c.startDate) : 999
  const fresh = age >= 0 && age <= 14 ? 0.6 : 0
  const left = daysLeft(c.endDate, today)
  const urgent = left != null && left >= 0 && left <= 7 ? 0.5 : 0
  const fig = headlineFigure(c) ? 0.15 : 0
  return amt + fresh + urgent + fig
}

export const isFresh = (c, today = todayTr()) => {
  if (!c.startDate) return false
  const age = dayIndex(today) - dayIndex(c.startDate)
  return age >= 0 && age <= 14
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
      `<button type="button" class="${cls}" data-cat="${c.id}" aria-pressed="${i === 0}">${c.id === 'all' ? '' : emblem(c.id, `${cls}__em`, 22)}${c.label}<span class="${cls}__n">${counts[c.id] ?? 0}</span></button>`,
  ).join('')
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-cat]')
    if (!btn) return
    container.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
    onChange(btn.dataset.cat)
  })
}

export { gsap, Flip }

/** Türkçe duyarsız arama için katlama (İ/ı, aksanlar). */
export function fold(s) {
  return String(s ?? '')
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i')
}

/** Kampanya bir arama sorgusuyla eşleşiyor mu (şirket, ad, ödül, ürün, tür). */
export function matchQuery(c, q) {
  const needle = fold(q).trim()
  if (!needle) return true
  const hay = fold([c.insurer, c.short, c.name, c.reward, c.product, TYPE[c.type], c.summary].join(' '))
  return needle.split(/\s+/).every((w) => hay.includes(w))
}

/** Öne çıkan kartın gerçek nedeni (tek satır, kampanyanın kendi verisinden). */
export function whyFeatured(c, today = todayTr()) {
  const left = daysLeft(c.endDate, today)
  if (left != null && left >= 0 && left <= 7) return left === 0 ? 'Bugün bitiyor' : `${left} gün kaldı`
  if (isFresh(c, today)) return 'Son 14 günde başladı'
  if (c.type === 'cekilis') return 'Çekiliş'
  if (Number.isFinite(c.amount) && c.amount >= 10000) return 'Yüksek ₺ ödül'
  return TYPE[c.type] ?? 'Öne çıkan'
}

/** Basit gecikmeli çağrı (yazarken her tuşta yeniden akış olmasın). */
export function debounce(fn, ms = 140) {
  let t = 0
  return (...args) => {
    window.clearTimeout(t)
    t = window.setTimeout(() => fn(...args), ms)
  }
}
