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
 *   label?          : koşu logu/tablosunda görünen ad (banka-partner kanalını
 *                     sigortacının kendi kaynağından ayırt etmek için —
 *                     ör. "AgeSA ← Akbank"); karta basılmaz
 *   parse(html, source) : LİSTE düzeyi adaylar döndürür (Campaign DEĞİL):
 *       [{ title:      'Kampanya başlığı',
 *          sourceUrl:  'https://… (MUTLAK http(s) URL — aksi kayıt elenir)',
 *          category?:  'bes' | 'hayat' | 'diger'   // 'diger' elenir
 *          detailText?: 'liste sayfasındaki zengin metin (ör. akordeon içeriği)'
 *       }, …]
 *     Tarih/özet/ödül ALANLARINI parse üretmez — bunları detay zenginleştirme
 *     adımı (extract.mjs + opsiyonel LLM) ekler.
 *
 * ── Paylaşılan çekirdek (versiyonlanır, kopyalamanıza gerek yok) ──
 *   scripts/classify.mjs      → classify(title, slug, def) sezgisel sınıflandırıcı
 *                               (fetch-campaigns.mjs doğrudan import eder)
 *   scripts/parse-helpers.mjs → parseAnchorList / parseCampaignBoxes /
 *                               collectBeforePast + başlık/URL yardımcıları —
 *                               çoğu kaynak için parser yazmak 5 satırdır.
 *
 * NOT: Üçüncü taraf siteleri çekerken ilgili sitenin robots.txt ve kullanım
 * koşullarına uyun, makul aralıklarla isteyin ve kaynağı her zaman link'leyin.
 */

/* Çalışan bir parser örneği — kendi sources.js dosyanızda yorumdan çıkarıp
 * siteye göre uyarlayın:
 *
 * import { parseAnchorList } from './parse-helpers.mjs'
 *
 * const parse = (html) =>
 *   parseAnchorList(html, {
 *     base: 'https://www.ornek-sirket.com.tr',
 *     match: /^\/kampanyalar\/.+/i,   // detay sayfası PATHNAME deseni
 *     indexPath: '/kampanyalar',      // listenin kendisi aday sayılmasın
 *     def: 'bes',                     // sınıflandırıcı kararsızsa varsayılan
 *     // titleMatch: /bes|emeklilik/i // (ops.) banka kanallarında gürültü filtresi
 *   })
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
