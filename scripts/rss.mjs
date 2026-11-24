/**
 * RSS 2.0 beslemesi — saf üretici (I/O yok). Vite build eklentisi
 * (vite.config.js `kampanyaRss`) bunu her build'de çağırıp `rss.xml`'i dist'e
 * yazar; böylece deploy yolu (`npx vite build`, prebuild'siz) da güncel besleme
 * yayınlar (eskiden besleme yalnız prebuild'de üretiliyor, sayfayla ayrışıyordu).
 *
 * Sıralama: firstSeen DESC (radara en yeni giren önce), eşitlikte guid —
 * karşılaştırıcı tutarlı (0 döndürebilir) → koşudan koşuya aynı çıktı.
 * guid = dedupeKey (kararlı); aynı anahtarlı ikinci canlı baskı ayırıcı ek alır
 * (bkz. editionGuids). Süresi dolmuş kampanya beslemeye girmez.
 */
import { dedupeKey } from './dedupe.mjs'
import { trDateString } from '../src/lib/tr-date.js'

export const SITE = 'https://kampanya.mertertunc.com'
const MAX_ITEMS = 30

// XML 1.0'da yasak kontrol karakterleri ve eşleşmemiş vekiller — tek bir tanesi
// tüm beslemeyi geçersiz kılar (kazınan/LLM metninden gelebilir).
const ILLEGAL_XML = new RegExp(
  // eslint-disable-next-line no-control-regex -- kontrol karakterlerini AYIKLAMAK amacıyla
  '[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\uFFFE\\uFFFF]|[\\uD800-\\uDBFF](?![\\uDC00-\\uDFFF])|(?<![\\uD800-\\uDBFF])[\\uDC00-\\uDFFF]',
  'g',
)
const ESC = { '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }

export const xml = (s) => String(s ?? '').replace(ILLEGAL_XML, '').replace(/[<>&'"]/g, (c) => ESC[c])

/** 'YYYY-MM-DD' → RFC 822 (09:00 TR); geçersizse null (pubDate yazılmaz). */
export function rfc822(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso ?? ''))) return null
  const d = new Date(`${iso}T09:00:00+03:00`)
  return Number.isNaN(d.getTime()) ? null : d.toUTCString()
}

const cmpStr = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0)
const editionStart = (c) => c.startDate || c.endDate || ''

/**
 * Canlı kayıt → guid. guid = dedupeKey (kararlı); ama aynı anahtarı paylaşan
 * birden çok CANLI baskı (Temmuz + Ağustos aynı gün yayında) tek guid'i paylaşırsa
 * okuyucular yeni baskıyı "zaten görüldü" sayıp düşürür. En eski baskı düz
 * anahtarı korur (okuyucuların bildiği guid), diğerleri `#<başlangıç>` (yoksa
 * `#<id>`) ayırıcısı alır. Saf; sonuç girdi sırasından bağımsızdır.
 * @returns {Map<object, string>}
 */
export function editionGuids(live) {
  const byKey = new Map()
  for (const c of live) byKey.set(dedupeKey(c), [...(byKey.get(dedupeKey(c)) ?? []), c])
  const guids = new Map()
  const used = new Set()
  for (const [key, group] of byKey) {
    const ordered = [...group].sort((a, b) => cmpStr(editionStart(a), editionStart(b)) || cmpStr(a.id, b.id))
    ordered.forEach((c, i) => {
      const tag = i === 0 ? key : `${key}#${editionStart(c) || c.id}`
      const guid = used.has(tag) ? `${key}#${c.id}` : tag
      used.add(guid)
      guids.set(c, guid)
    })
  }
  return guids
}

// firstSeen DESC; eşitlikte guid (aynı anahtarlı baskılar da kararlı sıralanır).
const byFirstSeenDesc = (guids) => (a, b) =>
  cmpStr(b.firstSeen ?? '', a.firstSeen ?? '') || cmpStr(guids.get(a), guids.get(b))

const CATEGORY = { hayat: 'Hayat', marka: 'Marka' }

function renderItem(c, guid) {
  const title = `[${CATEGORY[c.category] ?? 'BES'}] ${c.insurer} — ${c.name || c.title}`
  const desc = [c.reward, c.summary, c.endDate ? `Son katılım: ${c.endDate}` : 'Güncel']
    .filter(Boolean)
    .join(' · ')
  const pub = rfc822(c.firstSeen || c.startDate)
  return [
    '    <item>',
    `      <title>${xml(title)}</title>`,
    `      <link>${xml(c.sourceUrl)}</link>`,
    `      <guid isPermaLink="false">${xml(guid)}</guid>`,
    pub ? `      <pubDate>${pub}</pubDate>` : null,
    `      <description>${xml(desc)}</description>`,
    '    </item>',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * @param {{campaigns?: Array, generatedAt?: string}} payload
 * @param {{now?: Date, site?: string, maxItems?: number}} [opts]
 * @returns {string} RSS XML
 */
export function renderRss(payload, { now = new Date(), site = SITE, maxItems = MAX_ITEMS } = {}) {
  const today = trDateString(now)
  const live = (payload?.campaigns ?? []).filter(
    (c) => /^https?:\/\//i.test(c.sourceUrl ?? '') && (!c.endDate || c.endDate >= today),
  )
  // guid'ler TÜM canlı listeden atanır (maxItems kesimi ataması değiştirmesin).
  const guids = editionGuids(live)
  const list = [...live].sort(byFirstSeenDesc(guids)).slice(0, maxItems)
  const built = new Date(payload?.generatedAt ?? now)
  const lastBuild = Number.isNaN(built.getTime()) ? now.toUTCString() : built.toUTCString()
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Kampanya Radarı — BES ve Hayat Sigortası Kampanyaları</title>
    <link>${site}</link>
    <atom:link href="${site}/rss.xml" rel="self" type="application/rss+xml"/>
    <description>Türkiye'de devam eden bireysel emeklilik (BES) ve hayat sigortası ürün kampanyaları — şirketlerin kendi sayfalarından derlenir. Bilgiler bağlayıcı değildir.</description>
    <language>tr</language>
    <lastBuildDate>${lastBuild}</lastBuildDate>
${list.map((c) => renderItem(c, guids.get(c))).join('\n')}
  </channel>
</rss>
`
}
