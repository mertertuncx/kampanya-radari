/* ============================================================
   Kampanya Evreni — tooltip HTML üreticileri (SAF).
   Zengin cam-tooltip içeriği: firma künyesi + 45g nabız sparkline + tema
   barları (hub), ya da kampanya künyesi (uydu). Stil .cosmos__tip-* CSS
   sınıflarında (tokens); buradaki dinamik değerler (renk, %, sparkline) inline.
   GÜVENLİK: firma/kampanya/tema metinleri kazıma/LLM kaynaklı → innerHTML'e
   girmeden ÖNCE esc() ile kaçışlanır.
   ============================================================ */

import { formatTRY, CATEGORY_LABELS, TYPE_LABELS } from '../../lib/campaigns.js'

/** HTML-özel karakterleri kaçışlar (innerHTML enjeksiyonuna karşı). */
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;'
      case '<': return '&lt;'
      case '>': return '&gt;'
      case '"': return '&quot;'
      default: return '&#39;'
    }
  })
}

/** 45-gün nabız sparkline'ı (SVG polyline). series = kova sayıları. */
function sparklineSVG(series, color) {
  const w = 116
  const h = 26
  const mx = Math.max(...series)
  const mn = Math.min(...series)
  const range = mx - mn || 1
  const pts = series
    .map((v, i) => {
      const x = (i / (series.length - 1)) * w
      const y = h - 2 - ((v - mn) / range) * (h - 4)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  return `<svg class="cosmos__tip-spark" width="${w}" height="${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${esc(color)}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
}

/** Fon büyüklüğünü büyüklüğe göre uygun birimle parçalar (milyar-altı değer
 * "1 milyar ₺" gibi yanıltıcı yuvarlanmasın). */
function fundParts(n) {
  if (n >= 1e9) {
    const v =
      n < 1e10
        ? (n / 1e9).toFixed(1).replace('.', ',') // 1–10B → tek ondalık (5,4)
        : Math.round(n / 1e9).toLocaleString('tr-TR')
    return { value: v, unit: 'milyar ₺' }
  }
  return { value: Math.round(n / 1e6).toLocaleString('tr-TR'), unit: 'milyon ₺' }
}

/** Tema dağılımı barları. themeDist = [{theme,count,pct}]. Bar GENİŞLİĞİ göreli
 * sıklık (`pct` = en sık temaya göre, görsel sıralama); SAYI ise gerçek gönderi
 * adedi (`count`) — Sosyal Nabız ThemeBars ile aynı dürüst gösterim. (Eskiden
 * sayı olarak `pct` yazılıyordu → en sık tema hep "%100" görünüp yanıltıyordu.) */
function themeBarsHTML(themeDist) {
  if (!themeDist || themeDist.length === 0) return ''
  const rows = themeDist
    .map(
      (t) =>
        `<div class="cosmos__tip-bar"><span class="cosmos__tip-bar-k">${esc(t.theme)}</span><span class="cosmos__tip-bar-track"><span class="cosmos__tip-bar-fill" style="width:${Math.max(0, Math.min(100, t.pct))}%"></span></span><span class="cosmos__tip-bar-v">${t.count}</span></div>`,
    )
    .join('')
  return `<div class="cosmos__tip-bars">${rows}</div>`
}

/**
 * Hub (sigortacı gezegeni) tooltip'i.
 * @param {object} hub buildCosmosModel hub
 * @returns {string} innerHTML
 */
export function hubTipHTML(hub) {
  const metaParts = [`${hub.count} kampanya`]
  if (hub.totalPosts > 0) metaParts.push(`${hub.totalPosts} gönderi`)
  if (typeof hub.participants === 'number')
    metaParts.push(`${(hub.participants / 1e6).toFixed(2)}M katılımcı`)

  const fp = typeof hub.fund === 'number' ? fundParts(hub.fund) : null
  const fundStat = fp
    ? `<div class="cosmos__tip-stat"><span class="cosmos__tip-k">Fon büyüklüğü</span><span class="cosmos__tip-v">${fp.value} <em>${fp.unit}</em></span></div>`
    : ''
  const pulseStat = hub.series
    ? `<div class="cosmos__tip-stat"><span class="cosmos__tip-k">45g nabız</span>${sparklineSVG(hub.series, hub.accent)}</div>`
    : ''
  const stats = fundStat || pulseStat ? `<div class="cosmos__tip-stats">${fundStat}${pulseStat}</div>` : ''

  return (
    `<div class="cosmos__tip-head"><span class="cosmos__tip-dot" style="background:${esc(hub.accent)};box-shadow:0 0 12px ${esc(hub.accent)}"></span><span class="cosmos__tip-name">${esc(hub.name)}</span></div>` +
    `<div class="cosmos__tip-meta">${esc(metaParts.join(' · '))}</div>` +
    stats +
    themeBarsHTML(hub.themeDist) +
    `<div class="cosmos__tip-foot"><span class="cosmos__tip-typed mono"></span></div>`
  )
}

/**
 * Uydu (kampanya) tooltip'i.
 * @param {object} sat buildCosmosModel sat
 * @param {number|null} daysLeftNum endDate'ten kalan gün (yoksa null)
 * @returns {string} innerHTML
 */
export function satTipHTML(sat, daysLeftNum) {
  const catLabel = CATEGORY_LABELS[sat.category] || ''
  const rewardStr = sat.rewardText || (sat.reward > 0 ? formatTRY(sat.reward) : '')
  const dateStr =
    daysLeftNum != null && daysLeftNum >= 0
      ? daysLeftNum === 0
        ? 'Bugün son gün'
        : `${daysLeftNum} gün kaldı`
      : ''

  const metaRow = `<div class="cosmos__tip-meta">${esc(sat.insurer)}${catLabel ? ` · <span style="color:${esc(sat.color)}">${esc(catLabel)}</span>` : ''}</div>`
  const statRow =
    rewardStr || dateStr
      ? `<div class="cosmos__tip-sat-stats">${rewardStr ? `<span>${esc(rewardStr)}</span>` : ''}${dateStr ? `<span class="cosmos__tip-days">${esc(dateStr)}</span>` : ''}</div>`
      : ''

  return (
    `<div class="cosmos__tip-head"><span class="cosmos__tip-dot" style="background:${esc(sat.color)};box-shadow:0 0 10px ${esc(sat.color)}"></span><span class="cosmos__tip-name">${esc(sat.name)}</span></div>` +
    metaRow +
    statRow +
    `<div class="cosmos__tip-foot"><span class="cosmos__tip-typed mono"></span></div>`
  )
}

/** Hub daktilo alt-metni. */
export function hubTypeText(hub) {
  return `İncelemek için tıkla → ${hub.short} filtresi`
}

/** Uydu daktilo alt-metni. */
export function satTypeText(sat) {
  const label = (sat.type && TYPE_LABELS[sat.type]) || 'Kampanya'
  return `${label} · tıkla → ${sat.insurer}`
}
