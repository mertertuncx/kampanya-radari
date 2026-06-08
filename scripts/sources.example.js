/**
 * Kampanya kaynakları — ÖRNEK yapılandırma.
 *
 * Gerçek kullanim icin bu dosyayi `scripts/sources.js` olarak kopyalayin
 * (o dosya .gitignore'dadir) ve her kaynak icin bir `parse` fonksiyonu yazin.
 *
 * Her kaynak nesnesi:
 *   insurer      : Şirket adı (karta basılır)
 *   insurerSlug  : URL-dostu kısaltma (id üretiminde kullanılır)
 *   category     : 'bes' | 'hayat'
 *   url          : Kampanya/duyuru sayfasının adresi
 *   parse(html, source) : HTML'den Campaign[] üretir (src/data/campaigns.js şeması)
 *
 * NOT: Üçüncü taraf siteleri çekerken ilgili sitenin robots.txt ve kullanım
 * koşullarına uyun, makul aralıklarla isteyin ve kaynağı her zaman link'leyin.
 */

/** @type {Array<{insurer: string, insurerSlug: string, category: 'bes'|'hayat', url: string, parse?: Function}>} */
export const sources = [
  {
    insurer: 'Anadolu Hayat Emeklilik',
    insurerSlug: 'anadolu-hayat',
    category: 'bes',
    url: 'https://www.anadoluhayat.com.tr',
    // parse: (html, source) => [ /* ... */ ],
  },
  {
    insurer: 'AgeSA Hayat ve Emeklilik',
    insurerSlug: 'agesa',
    category: 'hayat',
    url: 'https://www.agesa.com.tr',
  },
  // ... kullanıcının ileteceği bağlantılar buraya eklenecek.
]

export default sources
