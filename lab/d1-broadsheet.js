/**
 * Yön 1 — Ekonomi sayfası. Finans gazetesinin piyasa sayfası mantığı: serif
 * manşet (maskeli satır açılışı), en yüksek ödül rakam silindiriyle, şirket
 * sıralaması büyüyen çubuklarla, tüm kampanyalar akan bir piyasa tablosunda
 * (filtre = FLIP yeniden akış). Doku yok; tipografi + tek sinyal rengi.
 */
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource/hanken-grotesk/400.css'
import '@fontsource/hanken-grotesk/600.css'
import '@fontsource/hanken-grotesk/800.css'
import './d1-broadsheet.css'
import { SplitText } from 'gsap/SplitText'
import {
  CAT,
  chipRow,
  countsByCat,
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

gsap.registerPlugin(SplitText)

const LONG_DATE = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' })

function row(c, today) {
  const left = daysLeft(c.endDate, today)
  const href = safeHref(c.sourceUrl)
  const urgent = left != null && left <= 7
  return `<li class="bs-row" data-cat="${c.category}">
    <a class="bs-row__link" ${href ? `href="${href}" target="_blank" rel="noopener noreferrer"` : ''}>
      <span class="bs-row__date">${shortDate(c.startDate)}</span>
      <span class="bs-row__who">${c.logo ? `<img src="${c.logo}" alt="" width="22" height="22" loading="lazy" />` : ''}${escapeHtml(c.short)}</span>
      <span class="bs-row__name">${escapeHtml(c.name)}<em>${CAT[c.category] ?? ''}</em></span>
      <span class="bs-row__reward">${escapeHtml(c.reward ?? '—')}</span>
      <span class="bs-row__left" data-urgent="${urgent}">${left == null ? 'süresiz' : left <= 0 ? 'son gün' : `${left} gün`}</span>
      <span class="bs-row__arrow" aria-hidden="true">→</span>
    </a>
  </li>`
}

export default function mount(root, data) {
  const today = todayTr()
  const list = data.campaigns
  const top = topByAmount(list)
  const ranking = insurerRanking(list).slice(0, 9)
  const max = ranking[0]?.n ?? 1

  root.innerHTML = `
  <div class="bs">
    <header class="bs-head">
      <p class="bs-head__line"><span>${LONG_DATE.format(new Date())}</span><span>${list.length} canlı kampanya · ${ranking.length}+ şirket</span></p>
      <h1 class="bs-head__name">Kampanya Radarı</h1>
      <p class="bs-head__sub">BES, hayat sigortası ve ayrıcalık kampanyalarının günlük piyasa sayfası</p>
    </header>

    <section class="bs-lead">
      ${
        top
          ? `<article class="bs-lead__story">
        <h2 class="bs-lead__title">${escapeHtml(top.short)} ${escapeHtml(top.name)}</h2>
        <p class="bs-lead__amount"><span class="bs-odo"></span></p>
        <p class="bs-lead__deck">${escapeHtml(top.reward)}</p>
        <p class="bs-lead__meta">En yüksek ₺ ödül · son gün ${shortDate(top.endDate)} · <a href="${safeHref(top.sourceUrl) ?? '#'}" target="_blank" rel="noopener noreferrer">kaynak</a></p>
      </article>`
          : ''
      }
      <aside class="bs-rank" aria-labelledby="bs-rank-t">
        <h2 id="bs-rank-t" class="bs-rank__title">Şirket sıralaması</h2>
        <ol>${ranking
          .map(
            (r) => `<li><span class="bs-rank__who">${escapeHtml(r.short)}</span><span class="bs-rank__bar"><span style="--w:${r.n / max}"></span></span><span class="bs-rank__n">${r.n}</span></li>`,
          )
          .join('')}</ol>
      </aside>
    </section>

    <section class="bs-market" aria-labelledby="bs-market-t">
      <div class="bs-market__head">
        <h2 id="bs-market-t">Bütün kampanyalar</h2>
        <div class="bs-chips"></div>
      </div>
      <div class="bs-cols" aria-hidden="true"><span>Başladı</span><span>Şirket</span><span>Kampanya</span><span>Ödül</span><span>Kalan</span></div>
      <ul class="bs-list">${list.map((c) => row(c, today)).join('')}</ul>
    </section>
  </div>`

  const items = [...root.querySelectorAll('.bs-row')]
  chipRow(root.querySelector('.bs-chips'), countsByCat(list), (cat) =>
    flipFilter(items, (el) => cat === 'all' || el.dataset.cat === cat, { duration: 0.7 }),
  'bs-chip')

  if (top) odometer(root.querySelector('.bs-odo'), fmtTRY(top.amount), { duration: 1.6, delay: 0.5 })

  if (reduceMotion()) {
    root.querySelectorAll('.bs-rank__bar span').forEach((s) => gsap.set(s, { scaleX: Number(s.style.getPropertyValue('--w')) }))
    return () => {}
  }

  const splits = [new SplitText(root.querySelector('.bs-head__name'), { type: 'lines', mask: 'lines' }), new SplitText(root.querySelector('.bs-lead__title'), { type: 'lines', mask: 'lines' })]
  // Maske satırları Türkçe büyük harf aksanlarını (Ü, Ö, İ) kırpar → bitince geri al.
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' }, onComplete: () => splits.forEach((s) => s.revert()) })
  tl.from(splits[0].lines, { yPercent: 105, duration: 1.2 })
    .from('.bs-head__line, .bs-head__sub', { opacity: 0, y: 8, duration: 0.6, stagger: 0.08 }, '<0.2')
    .from(splits[1].lines, { yPercent: 105, duration: 1, stagger: 0.08 }, '<0.1')
    .from('.bs-lead__deck, .bs-lead__meta', { opacity: 0, y: 10, duration: 0.7, stagger: 0.08 }, '<0.3')
    .fromTo('.bs-rank__bar span', { scaleX: 0 }, { scaleX: (i, el) => Number(el.style.getPropertyValue('--w')), duration: 1.1, stagger: 0.05 }, '<')
    .from('.bs-row', { opacity: 0, y: 14, duration: 0.6, stagger: 0.025 }, '<0.2')
  return () => {
    tl.kill()
    splits.forEach((s) => s.revert())
  }
}
