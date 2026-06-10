/**
 * Kampanya kaynakları — ÖRNEK yapılandırma.
 *
 * Gerçek kullanım için bu dosyayı `scripts/sources.js` olarak kopyalayın
 * (o dosya artık repoda versiyonlanır — data-as-code) ve her kaynak için
 * bir `parse` fonksiyonu yazın.
 * Bu örnek dosya BİLEREK çalışan parser içermez: `sources.js` yokken
 * `fetch-campaigns.mjs` veri üretmeden çıkar (mevcut veri asla ezilmez).
 *
 * ── Kaynak nesnesi sözleşmesi (fetch-campaigns.mjs'in beklediği şema) ──
 *   insurer         : Şirket adı (karta basılır)
 *   insurerSlug     : URL-dostu kısaltma (id üretimi + dedupe ailesi)
 *   defaultCategory : 'bes' | 'hayat' — parse kategori vermezse varsayılan
 *   url             : Kampanya liste/duyuru sayfasının adresi
 *   needsBrowser?   : true → liste VE detay sayfaları headless Chromium ile
 *                     render edilir (SPA/bot-korumalı siteler; Playwright gerekir)
 *   parse(html, source) : LİSTE düzeyi adaylar döndürür (Campaign DEĞİL):
 *       [{ title:      'Kampanya başlığı',
 *          sourceUrl:  'https://… (MUTLAK http(s) URL — aksi kayıt elenir)',
 *          category?:  'bes' | 'hayat' | 'diger'   // 'diger' elenir
 *          detailText?: 'liste sayfasındaki zengin metin (ör. akordeon içeriği)'
 *       }, …]
 *     Tarih/özet/ödül ALANLARINI parse üretmez — bunları detay zenginleştirme
 *     adımı (extract.mjs + opsiyonel LLM) ekler.
 *
 * ── Modül düzeyi opsiyonel export ──
 *   classify(title, slug, def = 'bes') → 'bes' | 'hayat' | 'diger' | undefined
 *     Sezgisel sınıflandırıcı (anahtar kelime/regex). Verilmezse boru hattı
 *     sınıflandırma yapmadan defaultCategory'ye güvenir; perakende/hayat-dışı
 *     eleme (zenginleştirme sonrası 'diger' filtresi) de devre dışı kalır.
 *
 * NOT: Üçüncü taraf siteleri çekerken ilgili sitenin robots.txt ve kullanım
 * koşullarına uyun, makul aralıklarla isteyin ve kaynağı her zaman link'leyin.
 */

/* Çalışan bir parser örneği (cheerio ile) — kendi sources.js dosyanızda
 * yorumdan çıkarıp siteye göre uyarlayın:
 *
 * import * as cheerio from 'cheerio'
 *
 * function parseExampleList(html, source) {
 *   const $ = cheerio.load(html)
 *   const items = []
 *   $('a[href^="/kampanyalar/"]').each((_, a) => {
 *     const href = $(a).attr('href')
 *     const title = $(a).attr('title') || $(a).text().replace(/\s+/g, ' ').trim()
 *     if (!href || !title) return
 *     items.push({
 *       title,
 *       sourceUrl: new URL(href, source.url).href, // MUTLAK http(s) yap
 *     })
 *   })
 *   return items
 * }
 *
 * export function classify(title, slug, def = 'bes') {
 *   const t = `${title} ${slug}`.toLowerCase()
 *   if (/(kasko|trafik|konut|dask|sağlık|saglik|seyahat)/.test(t)) return 'diger'
 *   if (/(hayat|vefat|prim iadeli)/.test(t)) return 'hayat'
 *   if (/(bes|emeklilik|katkı|katki|oks)/.test(t)) return 'bes'
 *   return def
 * }
 */

/** @type {Array<{insurer: string, insurerSlug: string, defaultCategory: 'bes'|'hayat', url: string, needsBrowser?: boolean, parse?: Function}>} */
export const sources = [
  {
    insurer: 'Anadolu Hayat Emeklilik',
    insurerSlug: 'anadolu-hayat',
    defaultCategory: 'bes',
    url: 'https://www.anadoluhayat.com.tr/kampanyalar',
    // parse: parseExampleList,
  },
  {
    insurer: 'AgeSA Hayat ve Emeklilik',
    insurerSlug: 'agesa',
    defaultCategory: 'hayat',
    url: 'https://www.agesa.com.tr',
    // needsBrowser: true, // SPA/bot-korumalı siteler için
  },
  // ... gerçek bağlantılar sources.js içine eklenir.
]

export default sources
