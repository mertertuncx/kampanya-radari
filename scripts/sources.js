/**
 * Kampanya kaynakları — gerçek yapılandırma + ince parse closure'ları.
 *
 * Paylaşılan ayrıştırma çekirdeği `parse-helpers.mjs`'te (geçmiş-bölümü sınırı,
 * pathname eşlemesi, başlık çıkarımı), sınıflandırıcı `classify.mjs`'te yaşar.
 * Her `parse(html, source)` LİSTE düzeyinde ham aday döndürür:
 *   { title, sourceUrl, category?, detailText? }
 * Zenginleştirme (insurer, id, sourceName) ve 'diger' eleme işini
 * fetch-campaigns.mjs yapar.
 */
import * as cheerio from 'cheerio'
import { classify } from './classify.mjs'
import {
  parseAnchorList,
  parseCampaignBoxes,
  clean,
  lastSeg,
  abs,
  ownText,
  HEADINGISH,
  PAST_SECTION,
} from './parse-helpers.mjs'

/** @type {Array<{insurer,insurerSlug,defaultCategory,url,needsBrowser?,parse?}>} */
export const sources = [
  {
    insurer: 'Türkiye Sigorta',
    insurerSlug: 'turkiye-sigorta',
    defaultCategory: 'bes',
    url: 'https://www.turkiyesigorta.com.tr/aktif-kampanyalar',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.turkiyesigorta.com.tr',
        match: /^\/aktif-kampanyalar\/.+/i,
        indexPath: '/aktif-kampanyalar',
        def: 'bes',
      }),
  },
  {
    insurer: 'Anadolu Hayat Emeklilik',
    insurerSlug: 'anadolu-hayat',
    defaultCategory: 'bes',
    url: 'https://www.anadoluhayat.com.tr/kampanyalar',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.anadoluhayat.com.tr',
        match: /\/kampanyalar\/detay\/.+/i,
        indexPath: '/kampanyalar',
        def: 'bes',
      }),
  },
  {
    // BANKA-PARTNER kanalı: Anadolu Hayat'ın BES kampanyaları İş Bankası
    // kategori sayfasında bazen daha erken/zengin koşullarla yayınlanır
    // (SSR — headless gerekmez; kendi "Geçmiş Kampanyalar" bölümü
    // collectBeforePast sınırıyla birebir uyumlu). Kategori nav linkleri ve
    // banka perakende gürültüsü titleMatch ile KAYNAKTA kesilir; sigortacının
    // kendi sayfasındaki aynı kampanyayla birleşme normKey dedupe'a emanettir
    // (aynı insurerSlug → aynı aile). Kartta kaynak şeffaftır: sourceName
    // URL host'undan türediği için "isbank.com.tr" görünür.
    insurer: 'Anadolu Hayat Emeklilik',
    insurerSlug: 'anadolu-hayat',
    label: 'Anadolu Hayat ← İş Bankası',
    defaultCategory: 'bes',
    url: 'https://www.isbank.com.tr/kampanyalar/bireysel-emeklilik',
    parse: (html) => {
      const $ = cheerio.load(html)
      // Kaynakta iki söküm: (1) kategori nav'ı (kmp_Category*) — bu linkler
      // titleUp tırmanışıyla sayfa H1'ini ("Bireysel Emeklilik ve Sigorta")
      // miras alıp 20 sahte aday üretiyordu; (2) sitenin KENDİ pasif/geçmiş
      // kart kapsayıcıları (cardPassive*) — süresi dolmuşlar hiç toplanmaz.
      $('[class*="kmp_Category"], [class*="cardPassive"]').remove()
      return parseAnchorList($.html(), {
        base: 'https://www.isbank.com.tr',
        match: /^\/kampanyalar\/.+/i,
        indexPath: '/kampanyalar/bireysel-emeklilik',
        def: 'bes',
        titleMatch: /\bbes\b|bireysel emeklilik|anadolu hayat|emeklilik plan/i,
      })
    },
  },
  {
    insurer: 'HDI Fibaemeklilik',
    insurerSlug: 'hdi-fibaemeklilik',
    defaultCategory: 'bes',
    url: 'https://www.hdifibaemeklilik.com.tr/hakkimizda/kampanyalar',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.hdifibaemeklilik.com.tr',
        match: /\/hakkimizda\/kampanyalar\/.+/i,
        indexPath: '/hakkimizda/kampanyalar',
        def: 'bes',
      }),
  },
  {
    insurer: 'QNB Sigorta',
    insurerSlug: 'qnb-sigorta',
    defaultCategory: 'hayat',
    // "Ayrıcalıklar Kulübü" bir SADAKAT perk hub'ıdır: QNB Sigorta müşterisine,
    // sigorta ürünüyle ilgili YENİ bir finansal işlem yapmadan sunulan partner
    // ayrıcalıkları (çiçek/uygulama indirimleri vb.). Bu perkler classify'da
    // 'diger' (perakende) çıkar; kullanıcı kararıyla DAHİL edilirler:
    // loyaltyChannel açık → 'diger' eleme atlanır, perk type='sadakat' olarak
    // kurtarılır (kaynağın kendi kategorisinde yayınlanır). Yalnız bu kaynağa
    // özeldir — global perakende eleme gevşetilmez, başka sigortacının perk'leri
    // radara akın etmez.
    loyaltyChannel: true,
    url: 'https://www.qnbsigorta.com.tr/ayricaliklar-kulubu',
    // Aktif perkler SSR (headless gerekmez). Çoğu `/ayricaliklar-kulubu/<slug>`
    // altında; bazıları KÖK URL'de yayınlanır (ör. `/eczacibasi-kampanyasi-...`)
    // ve önceki dar desen bunları kaçırıyordu. `collectBeforePast` "Geçmiş
    // Kampanyalar" başlığında durduğundan kök "-kampanyasi" eşlemesi yalnız
    // AKTİF bölümdeki perkleri yakalar (online-doktor vb. -kampanyasi içermez).
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.qnbsigorta.com.tr',
        match: /\/ayricaliklar-kulubu\/.+|\/[^/]+-kampanyasi/i,
        indexPath: '/ayricaliklar-kulubu',
        def: 'hayat',
      }),
  },
  {
    insurer: 'Garanti BBVA Emeklilik',
    insurerSlug: 'garanti-emeklilik',
    defaultCategory: 'bes',
    url: 'https://www.garantibbvaemeklilik.com.tr/kampanyalarimiz',
    // Kampanyalar bir AEM AKORDEONUNDA: her satır <dt>BAŞLIK</dt> +
    // <dd class="accorddion__content">…PDF "buradan"…</dd>. Liste JS ile
    // render olduğundan HEADLESS gerekir. AKTİF kampanyalar "Geçmiş Kampanyalar"
    // başlığından ÖNCEDİR. Başlık AKORDEON HEADER'ından (dd.prev) alınır, dosya
    // adından DEĞİL — örn. "Miles-Smiles…" dosyası "BES Miles&Smiles…" başlığını
    // gizleyip kampanyayı yanlışlıkla perakende ('diger') sandırıyordu.
    needsBrowser: true,
    parse: (html) => {
      const $ = cheerio.load(html)
      const base = 'https://www.garantibbvaemeklilik.com.tr'
      const out = []
      const seen = new Set()
      const seenKey = new Set()
      // Yakın kopyaları (… Koşulları / … Ek Fayda Metni …) tekille.
      const normKey = (t) =>
        t
          .toLocaleLowerCase('tr')
          .replace(/ko[şs]ullar[ıi]|legal metin|ek fayda( metni)?|metni|ve legal/gi, '')
          .replace(/[^a-z0-9çğıöşü]+/gi, '')
          .trim()
      let stop = false
      $('body *').each((_, el) => {
        if (stop) return false
        const tag = el.tagName
        // "Geçmiş/Pasif Kampanyalar" sınırı — sonrası arşiv, alınmaz.
        if (HEADINGISH.test(tag)) {
          const h = ownText($, el)
          if (h && h.length <= 60 && PAST_SECTION.test(h)) {
            stop = true
            return false
          }
        }
        if (tag !== 'a') return
        const href = ($(el).attr('href') || '').trim()
        if (!/\.pdf(\?|$)/i.test(href)) return
        // Başlık: akordeon header (dd.prev) > akordeon öğesi prev. Yoksa bu PDF
        // bir kampanya akordeonu değildir (nav/altbilgi) → atla.
        let title = clean($(el).closest('dd').prev().text())
        if (!title || title.length < 6)
          title = clean($(el).closest('[class*="accord"]').prev().text())
        if (!title || title.length < 6) return
        const file = decodeURIComponent(lastSeg(href))
        // Kazanan/sonuç listeleri (başlık ya da dosyada) — kampanya değil.
        if (/kazananlar|sonu[çc]lar[ıi]|kazanan listesi/i.test(title)) return
        if (/kazanan|sonu[çc]|listesi|cepsube|intsube|int\s?sube|mpi/i.test(file)) return
        const url = abs(href, base)
        if (seen.has(url)) return
        const key = normKey(title)
        if (key && seenKey.has(key)) return
        seen.add(url)
        seenKey.add(key)
        // Akordeon içeriği (ödül/koşul) PDF ince olduğunda zenginleştirme için
        // kullanılır — DijiBES gibi kampanyalarda ödül burada yazılı.
        const detailText = clean($(el).closest('dd').text())
        out.push({
          title,
          sourceUrl: url,
          category: classify(title, '', 'bes'),
          detailText,
        })
      })
      return out
    },
  },
  {
    insurer: 'Allianz Türkiye',
    insurerSlug: 'allianz',
    defaultCategory: 'hayat',
    url: 'https://www.allianz.com.tr/tr_TR/faaliyetlerimiz/kampanyalar.html',
    // Bot korumalı (düz fetch'te HTTP 403); fetch-campaigns.mjs bu sayfayı
    // headless tarayıcı (Playwright) ile render edip parse'a verir.
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.allianz.com.tr',
        match: /\/faaliyetlerimiz\/kampanyalar\/.+\.html?$/i,
        indexPath: '/tr_TR/faaliyetlerimiz/kampanyalar',
        def: 'hayat',
      }),
  },
  {
    insurer: 'Türkiye Hayat ve Emeklilik',
    insurerSlug: 'turkiye-hayat',
    defaultCategory: 'bes',
    url: 'https://www.turkiyehayatemeklilik.com.tr/aktif-kampanyalar',
    // SPA: kampanya listesi JS ile render olur → headless (Türkiye Sigorta ile aynı yapı).
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.turkiyehayatemeklilik.com.tr',
        match: /^\/aktif-kampanyalar\/.+/i,
        indexPath: '/aktif-kampanyalar',
        def: 'bes',
      }),
  },
  {
    // insurerSlug TRACKED_INSURERS ('bnp-paribas-cardif') ile HİZALI olmalı —
    // aksi halde kampanya çıksa bile radar/kapsam düğümü yanmaz (eski 'bnp-cardif'
    // hiçbir TRACKED slug'ıyla eşleşmiyordu). Banka kanalı (TEB) de bu slug'ı
    // kullanır → normKey dedupe ikisini aynı aile altında birleştirir.
    insurer: 'BNP Paribas Cardif Emeklilik',
    insurerSlug: 'bnp-paribas-cardif',
    defaultCategory: 'bes',
    url: 'https://www.bnpparibascardif.com.tr/cardif-dunyasi/kampanyalar',
    // Detay kartları JS ile yüklenir → headless.
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.bnpparibascardif.com.tr',
        match: /^\/cardif-dunyasi\/kampanyalar\/.+/i,
        indexPath: '/cardif-dunyasi/kampanyalar',
        def: 'bes',
      }),
  },
  {
    insurer: 'AgeSA Hayat ve Emeklilik',
    insurerSlug: 'agesa',
    defaultCategory: 'bes',
    url: 'https://www.agesa.com.tr/tum-kampanyalar',
    // Kampanya kartları .campaign-box içinde; detay linkleri kök seviye slug
    // olduğundan ön-ek eşlemesi yerine kapsayıcı bazlı ayrıştırma kullanılır.
    // Detay sayfaları JS ile render olduğundan tarih/ödül/aksiyon çıkarımı için
    // headless gerekir (aksi halde süresi dolmuş kampanyalar tarihsiz görünür).
    needsBrowser: true,
    parse: (html) =>
      parseCampaignBoxes(html, {
        base: 'https://www.agesa.com.tr',
        containerSel: '.campaign-box',
        def: 'bes',
      }),
  },
  {
    // BANKA-PARTNER kanalı (EN DEĞERLİ): AgeSA'nın kendi sayfası çoğunlukla
    // arşivken Akbank kampanya hub'ında AKTİF AgeSA BES kampanyaları yayında
    // (ör. 2027'ye dek BES iade). Hub 140+ karışık banka kampanyası listeler —
    // titleMatch BES/emeklilik dışını kaynakta keser; kalan sınıflandırma ve
    // perakende eleme classify/LLM katmanına kalır. SSR — headless gerekmez.
    insurer: 'AgeSA Hayat ve Emeklilik',
    insurerSlug: 'agesa',
    label: 'AgeSA ← Akbank',
    defaultCategory: 'bes',
    url: 'https://www.akbank.com/kampanyalar',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.akbank.com',
        match: /^\/kampanyalar\/.+/i,
        indexPath: '/kampanyalar',
        def: 'bes',
        // bes'?te: hem "BES'te iade" başlığını hem 'beste-iade' slug'ını
        // yakalar (Akbank slug'larında kesme işareti düşüyor); olası "beste"
        // yanlış pozitifini classify/LLM katmanı eler.
        titleMatch: /\bbes\b|bes'?te|bireysel emeklilik|agesa|emeklilik/i,
      }),
  },
  {
    insurer: 'MetLife Emeklilik ve Hayat',
    insurerSlug: 'metlife',
    defaultCategory: 'bes',
    url: 'https://www.metlife.com.tr/',
    // Kampanya listesi JS ile gömülü; ana sayfada /kampanya-kosullari/ detay
    // linkleri mutlak URL olarak yer alır → headless + pathname eşlemesi.
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.metlife.com.tr',
        match: /^\/kampanya-kosullari\/.+/i,
        indexPath: '/kampanya-kosullari',
        def: 'bes',
      }),
  },

  // ————————————————————————————————————————————————————————————————
  // BANKA-PARTNER kanalları (genişletilmiş): banka kampanya hub'larında
  // yayınlanan BES/hayat kampanyaları. Her biri sigortacının TRACKED slug'ına
  // maplenir → kendi sayfasıyla normKey dedupe ile birleşir, kartta banka host'u
  // sourceName olarak görünür. titleMatch BES/hayat-dışı banka gürültüsünü
  // KAYNAKTA keser. NOT (devlet sigortacı konsolidasyonu, 2020): Vakıf Emeklilik,
  // Halk Hayat, Ziraat Hayat → "Türkiye Hayat ve Emeklilik"e birleşti; bu yüzden
  // VakıfBank/Ziraat/Halkbank BES kampanyaları turkiye-hayat'a maplenir.
  // ————————————————————————————————————————————————————————————————
  {
    // VakıfBank → Türkiye Hayat. Kampanya kartları JS-render (SPA) → headless.
    // "prim iadeli hayat sigortası" + "sigorta taksit" kampanyaları doğrulandı.
    insurer: 'Türkiye Hayat ve Emeklilik',
    insurerSlug: 'turkiye-hayat',
    label: 'Türkiye Hayat ← VakıfBank',
    defaultCategory: 'hayat',
    url: 'https://www.vakifbank.com.tr/tr/kampanyalar',
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.vakifbank.com.tr',
        match: /^\/tr\/kampanyalar\/.+/i,
        indexPath: '/tr/kampanyalar',
        def: 'hayat',
        titleMatch: /\bbes\b|bireysel emeklilik|hayat sigortas|prim iade|emeklilik/i,
      }),
  },
  {
    // TEB (BNP Paribas grubu) → BNP Paribas Cardif. SSR; hub 140+ karışık banka
    // kampanyası listeler, titleMatch BES/sigorta dışını keser. "BES ödemelerine
    // faizsiz taksit" kampanyası doğrulandı. Bu slug BNP'nin kendi kaynağıyla
    // hizalı (yukarıda düzeltildi) → düğüm yanar + dedupe birleşir.
    insurer: 'BNP Paribas Cardif Emeklilik',
    insurerSlug: 'bnp-paribas-cardif',
    label: 'BNP Paribas Cardif ← TEB',
    defaultCategory: 'bes',
    url: 'https://www.teb.com.tr/sizin-icin/kampanyalar/',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.teb.com.tr',
        match: /^\/sizin-icin\/.+/i,
        indexPath: '/sizin-icin/kampanyalar',
        def: 'bes',
        titleMatch: /\bbes\b|bireysel emeklilik|cardif|hayat sigortas|emeklilik/i,
      }),
  },
  {
    // Türkiye Finans (katılım) → Bereket Emeklilik. SSR. Kampanyalar kategori
    // sayfalarında; "Sigorta Kampanyaları" alt-sayfası doğrudan taranır (BES 650
    // TL bonus kampanyası doğrulandı). Kategori-nav linkleri (X Kampanyaları)
    // titleMatch'e takılmaz → elenir.
    insurer: 'Bereket Emeklilik ve Hayat',
    insurerSlug: 'bereket',
    label: 'Bereket ← Türkiye Finans',
    defaultCategory: 'bes',
    url: 'https://www.turkiyefinans.com.tr/tr-tr/kampanyalar/Sayfalar/sigorta-kampanyalari.aspx',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.turkiyefinans.com.tr',
        match: /^\/tr-tr\/kampanyalar\/sayfalar\/.+\.aspx/i,
        indexPath: '/tr-tr/kampanyalar/sayfalar/sigorta-kampanyalari.aspx',
        def: 'bes',
        titleMatch: /\bbes\b|bireysel emeklilik|prim iade|hayat sigortas|emeklilik plan|bereket/i,
      }),
  },

  // ————————————————————————————————————————————————————————————————
  // İZLEME kanalları — SSR hub'ı parse EDİLEBİLİR (linkler ham HTML'de) ama ŞU AN
  // BES/hayat kampanyası YOK. DAR titleMatch ile bugün temiz 0 dönerler (yanlış
  // pozitif yok); ileride bu bankalarda BES/hayat kampanyası çıkınca otomatik
  // yakalanırlar. (Bilerek EKLENMEYENLER: Ziraat & QNB — kampanyalar JS-API'den
  // render sonrası yüklenir, HTML'de yok; Halkbank — kampanyalar cross-host
  // paraf.com.tr'de; HSBC — kampanya hub'ı 404. Bunlar ileride kampanya olsa da
  // bu parser'la 0 döner; sayfa yapısı değişirse eklenir.)
  // ————————————————————————————————————————————————————————————————
  {
    // Yapı Kredi → Allianz. insurer adı mevcut Allianz kaynağıyla ('Allianz
    // Türkiye') aynı tutulur ki insurersOf'ta tek firmaya birleşsin (slug zaten
    // 'allianz' ile dedupe). Hub sayfalı; YENİ kampanyalar 1. sayfada çıkar → yakalanır.
    insurer: 'Allianz Türkiye',
    insurerSlug: 'allianz',
    label: 'Allianz ← Yapı Kredi',
    defaultCategory: 'bes',
    url: 'https://www.yapikredi.com.tr/kampanyalar/kategori/bireysel/',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.yapikredi.com.tr',
        match: /^\/kampanyalar\/detay\/.+/i,
        indexPath: '/kampanyalar/kategori/bireysel',
        def: 'bes',
        // Dar: "emekli maaş promosyonu" gibi perakendeyi DIŞLAR (bare "emeklilik" yok).
        titleMatch: /\bbes\b|bireysel emeklilik|allianz/i,
      }),
  },
  {
    insurer: 'Allianz Türkiye',
    insurerSlug: 'allianz',
    label: 'Allianz ← ING',
    defaultCategory: 'bes',
    url: 'https://www.ing.com.tr/tr/sizin-icin/kampanyalar',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.ing.com.tr',
        match: /^\/tr\/sizin-icin\/kampanyalar\/.+/i,
        indexPath: '/tr/sizin-icin/kampanyalar',
        def: 'bes',
        titleMatch: /\bbes\b|bireysel emeklilik/i,
      }),
  },
  {
    // Kuveyt Türk (katılım) → Katılım Emeklilik (kendi hub'ı olmayan sigortacı;
    // ilk kaynağı bu banka kanalı olur).
    insurer: 'Katılım Emeklilik ve Hayat',
    insurerSlug: 'katilim',
    label: 'Katılım ← Kuveyt Türk',
    defaultCategory: 'bes',
    url: 'https://www.kuveytturk.com.tr/kampanyalar',
    // Node fetch TLS el sıkışmasında ECONNRESET alıyor (2026-11-29; curl ve
    // Chromium 200) → headless render.
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.kuveytturk.com.tr',
        match: /^\/kampanyalar\/.+/i,
        indexPath: '/kampanyalar',
        def: 'bes',
        titleMatch: /\bbes\b|bireysel emeklilik|katılım emeklilik|emeklilik plan/i,
      }),
  },
  {
    // Fibabanka → HDI Fibaemeklilik. Sigorta-özel hub (perakende az) → görece
    // geniş titleMatch güvenli. Şu an süresi dolmuş; yeni sigorta kampanyası yakalanır.
    insurer: 'HDI Fibaemeklilik',
    insurerSlug: 'hdi-fibaemeklilik',
    label: 'HDI Fiba ← Fibabanka',
    defaultCategory: 'bes',
    url: 'https://www.fibabanka.com.tr/kampanyalar/guncel-ozel-kampanyalar/sigorta',
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.fibabanka.com.tr',
        match: /^\/kampanyalar\/guncel-ozel-kampanyalar\/sigorta\/.+/i,
        indexPath: '/kampanyalar/guncel-ozel-kampanyalar/sigorta',
        def: 'bes',
        titleMatch: /\bbes\b|bireysel emeklilik|hayat sigortas|ek katkı/i,
      }),
  },

  // ————————————————————————————————————————————————————————————————
  // JSON-API / headless kanalları — hub'ın HTML'inde kampanya YOK; veri ya bir
  // JSON endpoint'inden ya da JS-render sonrası gelir (ağ trafiği keşfiyle
  // bulundu). API kaynaklarında `accept:'application/json'` + parse JSON parser'dır.
  // ————————————————————————————————————————————————————————————————
  {
    // Halkbank → Türkiye Hayat (Paraf kart kanalı, cross-host). Kampanyalar
    // bankanın kendi sitesinde değil paraf.com.tr'de; listeleme JS-render ama AEM
    // filter API'si TÜM kampanyaları JSON döndürür → doğrudan çekilir. Filtre
    // yalnız bireysel-emeklilik/Türkiye Hayat (bare "bes" YOK — "beş taksit"
    // slug'larıyla çakışır). GERÇEK kampanya: "Halkbank Dialog'tan Türkiye Hayat
    // Emeklilik BES → 1500 TL ParafPara".
    insurer: 'Türkiye Hayat ve Emeklilik',
    insurerSlug: 'turkiye-hayat',
    label: 'Türkiye Hayat ← Halkbank (Paraf)',
    defaultCategory: 'bes',
    accept: 'application/json',
    url: 'https://www.paraf.com.tr/content/parafcard/tr/kampanyalar/_jcr_content/root/responsivegrid/filter.filtercampaigns.all.json',
    parse: (json) => {
      let items
      try {
        items = JSON.parse(json)
      } catch {
        return []
      }
      if (!Array.isArray(items)) return []
      const INS = /bireysel emeklilik|türkiye hayat|hayat sigortas|emeklilik sözleşme|prim iade/i
      const out = []
      const seen = new Set()
      for (const it of items) {
        const title = clean(it.title || it.teaserTitle || '')
        const path = (it.url || '').replace(/^\/content\/parafcard/, '')
        if (!title || !/^\/tr\/kampanyalar\//.test(path)) continue
        if (!INS.test(`${title} ${path}`)) continue
        const url = 'https://www.paraf.com.tr' + path
        if (seen.has(url)) continue
        seen.add(url)
        out.push({ title, sourceUrl: url, category: classify(title, lastSeg(url), 'bes') })
      }
      return out
    },
  },
  {
    // Ziraat → Türkiye Hayat (devlet sigortacı konsolidasyonu). Kampanya listesi
    // JS-render (birkaç kampanya) → needsBrowser. Şu an 0 BES; ileride yakalar.
    insurer: 'Türkiye Hayat ve Emeklilik',
    insurerSlug: 'turkiye-hayat',
    label: 'Türkiye Hayat ← Ziraat',
    defaultCategory: 'bes',
    url: 'https://www.ziraatbank.com.tr/tr/kampanyalar',
    needsBrowser: true,
    parse: (html) =>
      parseAnchorList(html, {
        base: 'https://www.ziraatbank.com.tr',
        match: /^\/tr\/kampanyalar\/.+/i,
        indexPath: '/tr/kampanyalar',
        def: 'bes',
        titleMatch: /\bbes\b|bireysel emeklilik|hayat sigortas|emeklilik plan|türkiye hayat/i,
      }),
  },
  {
    // QNB (Finansbank) → QNB Sağlık Hayat ve Emeklilik. Bank hub kampanyaları
    // /api/Campaigns JSON endpoint'inden gelir (Web API → accept:application/json,
    // text/html'e 406 dönebilir). Şu an 0 BES (hepsi perakende ParaPuan); ileride
    // QNB BES/emeklilik kampanyası yakalar.
    insurer: 'QNB Sağlık Hayat ve Emeklilik',
    insurerSlug: 'qnb-emeklilik',
    label: 'QNB Emeklilik ← QNB',
    defaultCategory: 'bes',
    accept: 'application/json',
    url: 'https://www.qnb.com.tr/api/Campaigns?isArchived=false',
    parse: (json) => {
      let data
      try {
        data = JSON.parse(json)
      } catch {
        return []
      }
      const items = data.Items || data.items || []
      const INS = /\bbes\b|bireysel emeklilik|emeklilik plan|hayat sigortas|otomatik katılım/i
      const out = []
      const seen = new Set()
      for (const it of items) {
        const title = clean(it.Title || '')
        const path = it.CampaignUrl || ''
        if (!title || !path) continue
        if (!INS.test(`${title} ${it.ShortDescription || ''} ${path}`)) continue
        const url = /^https?:/i.test(path)
          ? path
          : 'https://www.qnb.com.tr' + (path.startsWith('/') ? '' : '/') + path
        if (seen.has(url)) continue
        seen.add(url)
        out.push({ title, sourceUrl: url, category: classify(title, lastSeg(url), 'bes') })
      }
      return out
    },
  },
]

export default sources
