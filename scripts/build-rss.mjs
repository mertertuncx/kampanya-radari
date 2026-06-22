#!/usr/bin/env node
/**
 * RSS beslemesi üretimi — committed `campaigns.generated.json`'dan
 * deterministik olarak `public/rss.xml` yazar (Vite build'de dist köküne
 * kopyalanır). prebuild zincirinde fetch'ten SONRA koşar; fetch atlansa da
 * (taze veri / sources.js yok) mevcut JSON'dan her zaman üretilebilir.
 *
 * Sıralama: firstSeen DESC (radara en yeni giren önce) — RSS okuyucusunda
 * "yeni kampanya" bildirimi tam bu sinyaldir. guid = dedupeKey (koşudan
 * koşuya kararlı; id'nin hash son-eki belge seçimine göre oynayabilir).
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dedupeKey } from './dedupe.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = resolve(ROOT, 'src/data/campaigns.generated.json')
const OUT = resolve(ROOT, 'public/rss.xml')

const SITE = 'https://kampanya-radari.pages.dev'
const MAX_ITEMS = 30

const xml = (s) =>
  String(s).replace(/[<>&'"]/g, (c) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;',
  })[c])

const rfc822 = (iso) => new Date(`${iso}T09:00:00+03:00`).toUTCString()

async function main() {
  let payload
  try {
    payload = JSON.parse(await readFile(SRC, 'utf8'))
  } catch {
    console.log('rss: campaigns.generated.json yok — besleme üretilmedi (build sürer).')
    return
  }
  const list = [...(payload.campaigns ?? [])]
    .sort((a, b) => ((b.firstSeen ?? '') < (a.firstSeen ?? '') ? -1 : 1))
    .slice(0, MAX_ITEMS)

  const items = list
    .map((c) => {
      const cat =
        c.category === 'hayat' ? 'Hayat' : c.category === 'marka' ? 'Marka' : 'BES'
      const title = `[${cat}] ${c.insurer} — ${c.name || c.title}`
      const desc = [
        c.reward,
        c.summary,
        c.endDate ? `Son katılım: ${c.endDate}` : 'Güncel',
      ]
        .filter(Boolean)
        .join(' · ')
      const pub = c.firstSeen || c.startDate
      return [
        '    <item>',
        `      <title>${xml(title)}</title>`,
        `      <link>${xml(c.sourceUrl)}</link>`,
        `      <guid isPermaLink="false">${xml(dedupeKey(c))}</guid>`,
        pub ? `      <pubDate>${rfc822(pub)}</pubDate>` : null,
        `      <description>${xml(desc)}</description>`,
        '    </item>',
      ]
        .filter(Boolean)
        .join('\n')
    })
    .join('\n')

  const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Kampanya Radarı — BES ve Hayat Sigortası Kampanyaları</title>
    <link>${SITE}</link>
    <atom:link href="${SITE}/rss.xml" rel="self" type="application/rss+xml"/>
    <description>Türkiye'de devam eden bireysel emeklilik (BES) ve hayat sigortası ürün kampanyaları — şirketlerin kendi sayfalarından derlenir. Bilgiler bağlayıcı değildir.</description>
    <language>tr</language>
    <lastBuildDate>${new Date(payload.generatedAt ?? Date.now()).toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`
  await mkdir(dirname(OUT), { recursive: true })
  await writeFile(OUT, feed, 'utf8')
  console.log(`rss: ${list.length} kampanya → public/rss.xml`)
}

main().catch((err) => {
  // Besleme üretimi build'i ASLA kırmaz (pipeline felsefesi).
  console.error('rss uyarı:', err?.message || err)
})
