# Kampanya Radarı

**Türkiye'de devam eden BES (Bireysel Emeklilik Sistemi), hayat sigortası ve
sigortacılık sadakat programı kampanyalarını, ilgili şirketlerin kendi
sayfalarından derleyip tek ekranda karşılaştıran statik web uygulaması.**
Ödüller, katılım koşulları, son tarihler ve doğrudan kaynak bağlantısı bir arada.

<p>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-087ea4?logo=react&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white" />
  <img alt="Cloudflare Pages" src="https://img.shields.io/badge/Cloudflare%20Pages-deploy-f38020?logo=cloudflare&logoColor=white" />
  <img alt="Lisans" src="https://img.shields.io/badge/Lisans-MIT-1f6f5c" />
</p>

🔗 **Canlı demo:** https://kampanya-radari.pages.dev

![Kampanya Radarı — radar kadranı ve KPI şeridi](docs/screenshots/hero.jpg)

---

## İçindekiler

- [Ne işe yarar?](#ne-işe-yarar)
- [Öne çıkan özellikler](#öne-çıkan-özellikler)
- [Ekran görüntüleri](#ekran-görüntüleri)
- [Nasıl çalışır? (Mimari)](#nasıl-çalışır-mimari)
- [Veri boru hattı](#veri-boru-hattı)
- [Yapay zekâ zenginleştirme (isteğe bağlı)](#yapay-zekâ-zenginleştirme-isteğe-bağlı)
- [Teknoloji](#teknoloji)
- [Kurulum ve çalıştırma](#kurulum-ve-çalıştırma)
- [Komutlar](#komutlar)
- [Kaynak ekleme](#kaynak-ekleme)
- [Dağıtım](#dağıtım)
- [Sorumlu veri çekme](#sorumlu-veri-çekme)
- [Yasal uyarı](#yasal-uyarı)
- [Lisans](#lisans)

---

## Ne işe yarar?

BES ve hayat sigortası kampanyaları çok sayıda şirketin sayfasına dağılmış
durumdadır; her birini tek tek takip etmek zordur. **Kampanya Radarı** bu
sayfaları derleme zamanında toplar, normalleştirir ve tek bir panoda gösterir:

- Hangi şirket, hangi kategoride (BES / hayat / sadakat programı) ne tür bir
  kampanya yapıyor?
- Müşteriye sunulan **ödül/avantaj** nedir?
- Katılmak için **ne yapmak** gerekir, kampanya **ne zaman** bitiyor?
- Ve her zaman: **resmî kaynağa doğrudan bağlantı.**

Uygulama, gösterdiği hiçbir sayıyı veya avantajı uydurmaz — her kart, gerçek bir
kaynak sayfadan türetilir ve o sayfaya link verir.

## Öne çıkan özellikler

- **Karanlık radar / komuta-merkezi arayüzü** — radar kadranının merkezinde
  kinetik "aktif kampanya" sayacı; izlenen tüm şirketler kadranın çevresine
  dizilir ve dönen sweep yalnızca aktif kampanyası olan firmaları geçerken
  parlatır. Aynı kadran mobilde de aynen korunur.
- **KPI readout şeridi** — yalnız gerçek sayılardan: **bu ay başlayan** kampanya,
  **aktif firma** (kaç şirketin izlendiğiyle birlikte), **en yüksek ödül**
  (kampanyaların gerçek TL ödüllerinden; teminat ve prim tutarları hariç),
  BES/Hayat dağılımı, en çok kampanyası olan firma ve öne çıkan tür.
- **Sadakat programları — üçüncü kategori** — yararlanmak için yeni bir
  finansal işlem (satın alma / yeni sözleşme / prim artırma) gerektirmeyen,
  mevcut müşteriye sunulan ürün-bağımsız avantajlar (ör. QNB Ayrıcalıklar
  Kulübü) BES ve Hayat'ın yanında **mor vurgulu kendi sekmesinde** listelenir.
- **İstihbarat panelleri** — kampanya türü dağılımı ve şirket başına "Kampanya
  sayısı" ligi, gerçek verilerle çizilen veri barlarında.
- **Tek ekranda karşılaştırma** — tüm aktif kampanyalar sinyal kartı
  ızgarasında; öne çıkan kampanya geniş kart olarak büyütülür.
- **Yapay zekâ genel özeti** — kampanyaları bir paragrafta özetler; üstünde
  JS ile hesaplanmış **kesin** bilgi çipleri: aktif kampanyalı firma sayısı, en
  çok kampanyası olan firma, son 1 haftada başlayan ve önümüzdeki 1 haftada
  bitecek kampanya sayısı.
- **Kampanya türü etiketi** — sadakat programı · çekiliş · ek katkı · indirim ·
  bonus · hediye.
- **Anında arama ve filtre** — şirket/ürün/ödül araması, BES–Hayat–Sadakat
  kategori segmenti, şirket ve kampanya türü filtreleri; canlı "N sonuç"
  sayacı. (Sıralama her zaman aciliyete göre.)
- **Paylaşılabilir filtre linkleri** — filtre durumu URL'de yaşar
  (`?kat=&firma=&tur=&q=`); filtre geçişleri View Transitions API ile
  koreografilidir (desteksiz tarayıcıda anlık güncelleme).
- **RSS beslemesi ve arşiv defteri** — yeni kampanyalar `rss.xml` ile takip
  edilebilir; süresi dolanlar 180 gün boyunca katlanabilir arşiv defterinde
  kalır.
- **Aciliyet dili** — yakında biten kampanyalar görsel olarak öne çıkar
  ("Son N gün"), hero'da "yakında bitiyor" mikro-istatistiği.
- **Şirket logoları** — self-hosted resmî marka logoları (açık "logo tile"
  içinde, koyu temada okunur); logosu bulunamayan firmalar `insurerSlug`'tan
  türetilen deterministik renk + monogram rozetine düşer.
- **Erişilebilir ve duyarlı** — semantik HTML, klavye ile gezinme, görünür
  odak halkaları, `prefers-reduced-motion` desteği, 320–1920 px arası akıcı
  yerleşim, `aria-live` ile filtre duyuruları.
- **Sıfır arka uç** — tamamen statik SPA; veri derleme zamanında üretilir.

## Ekran görüntüleri

### Sadakat kategorisi
Ürün-bağımsız sadakat programları (yeni finansal işlem gerektirmeyen
avantajlar) mor vurgulu üçüncü sekmede; istihbarat panellerinde tür dağılımı ve
firma ligi.

![Sadakat kategorisi](docs/screenshots/sadakat.jpg)

### Yapay zekâ genel özeti
Kampanyaların bir paragraflık AI özeti ve üstünde kesin (JS ile sayılmış) bilgi
çipleri.

![Yapay zekâ genel özeti](docs/screenshots/overview.png)

### Kampanya kartı
Her kart: şirket logosu (veya monogram rozeti), kategori ve tür etiketi, öne
çıkarılmış **ödül**, ürün, **nasıl katılınır** ve katılım tarihleri — gerçek
süre çubuğu ve son tarih sayacıyla; altında resmî kaynak bağlantısı.

![Kampanya kartı](docs/screenshots/card.png)

### Arama, filtre ve sıralama
Yapışkan komut satırı: anlık arama, kategori segmenti, şirket ve tür
seçicileri, canlı sonuç sayısı ve PDF dışa aktarma.

![Araç çubuğu](docs/screenshots/toolbar.png)

### Kart ızgarası
Öne çıkan kampanya büyütülmüş, diğerleri akıcı bir ızgarada.

![Kart ızgarası](docs/screenshots/grid.jpg)

### Boş durum
Eşleşme olmadığında markaya uygun boş durum ve tek tıkla "Filtreleri sıfırla".

![Boş durum](docs/screenshots/empty.jpg)

### Mobil
Aynı tasarım — radar kadranı, çevresindeki firma isimleri ve KPI şeridi dahil —
dar ekranlara uyarlanmış.

<img alt="Mobil görünüm" src="docs/screenshots/mobile.jpg" width="360" />

## Nasıl çalışır? (Mimari)

Tarayıcılar üçüncü taraf sigorta sitelerini **CORS** nedeniyle doğrudan
çekemez. Bu yüzden çekme ve ayrıştırma işi tarayıcıda değil, **derleme zamanında
Node.js** ile yapılır; sonuç yerel bir JSON dosyasına yazılır ve SPA onu okur.

```
Sigorta şirketlerinin
kampanya / duyuru sayfaları
        │
        │  scripts/fetch-campaigns.mjs   (derleme zamanı, Node.js)
        │  çek → parse → (AI) sınıflandır → detay sayfası/PDF ile zenginleştir
        │  → süresi dolmuşları ele → JSON yaz
        ▼
src/data/campaigns.generated.json
        │
        │  src/data/campaigns.js  (dosya yoksa örnek veriye düşer)
        ▼
     <App/>   →   kart ızgarası + yapay zekâ genel özeti
```

- **Neden derleme zamanı?** İstemci tarafı üçüncü taraf `fetch`'i CORS ile
  engellenir; ayrıca derleme zamanı çekme, son kullanıcıya hız ve kararlılık
  sağlar.
- **Üretilen JSON yoksa** uygulama otomatik olarak açıkça "örnek" işaretli
  yedek veriye (`src/data/sample-campaigns.js`) düşer — yani depo, gizli
  yapılandırma olmadan da derlenir ve çalışır.

### Kampanya şeması

```
id, insurer, insurerSlug, category('bes'|'hayat'|'sadakat'), title,
name?, product?, type?, reward?, action?, summary?, metric?,
highlights[]?, startDate?, endDate?, firstSeen?, sourceUrl, sourceName
```

`sadakat` kategorisi ürün-bağımsızdır: kampanyadan yararlanmak belirli bir
BES/hayat ürünü satın almayı değil, yalnızca mevcut müşteri olmayı gerektirir
(`type === 'sadakat'` ⟹ `category === 'sadakat'`).

`name` / `product` / `type` / `reward` / `action` alanları, açıkken AI katmanı
tarafından üretilir; kapalıyken kart ham `title` ve sezgisel alanlarla çalışır.

## Veri boru hattı

| Dosya | Sorumluluk |
|---|---|
| `scripts/sources.js` | Kaynak tanımları + ince `parse(html, source)` kapanışları — 10 şirket sayfası + 2 banka-partner kanalı (yalnızca kamuya açık kampanya URL'leri). |
| `scripts/parse-helpers.mjs` | Paylaşılan liste-ayrıştırma çekirdeği (`parseAnchorList`, `parseCampaignBoxes`). |
| `scripts/classify.mjs` | Sezgisel kategori sınıflandırıcısı + sadakat programı tespiti; `npm run eval:llm` ile altın sete karşı ölçülür. |
| `scripts/extract.mjs` | Regex tabanlı tarih / özet / metrik çıkarımı. |
| `scripts/dedupe.mjs` | İçerik düzeyinde tekilleştirme — aynı kampanyanın birden çok belgesini en eksiksiz kayda birleştirir. |
| `scripts/llm.mjs` | İsteğe bağlı OpenRouter LLM katmanı (sınıflandırma + alan doldurma + genel özet). |
| `scripts/fetch-campaigns.mjs` | Orkestrasyon: çek (gerekirse headless render) → parse → sınıflandır → detay/PDF zenginleştir → süreyi ele → doğrula → **sağlık kapısı** → JSON yaz. Şüpheli bir çalışma iyi veriyi asla ezmez. |
| `scripts/build-rss.mjs` | `rss.xml` üretimi (en yeni kampanyalar önce). |

Sezgisel mod (anahtarsız) bile tam çalışır: kategori sınıflandırması anahtar
kelimelerle, tarih/özet/metrik ise regex ile çıkarılır.

## Yapay zekâ zenginleştirme (isteğe bağlı)

Boru hattı, **isteğe bağlı** bir LLM katmanı içerir (OpenRouter üzerinden, düz
`fetch` ile; SDK yok). Yalnızca **derleme zamanında** çalışır ve üç işi yapar:

1. **Sınıflandırma** — başlık + şirketten kategoriyi (`bes` / `hayat` / `diger`)
   yeniden belirler; sezgisel sınıflandırmanın kaçırdığı yanlış etiketleri
   düzeltir.
2. **Alan analizi** — her kampanyanın detay metnini okuyup `name` / `product` /
   `type` / `reward` / `action` / `summary` alanlarını üretir; eksik
   tarih/metrik boşluklarını doldurur. İstem, **uydurmayı yasaklar** (kaynakta
   geçmeyen rakam null bırakılır).
3. **Genel özet** — tüm kampanyaları tek paragrafta özetler; JS ile hesaplanmış
   kesin sayıları kullanır.

Yapılandırma için `.env.example` dosyasını `.env` olarak kopyalayın:

```bash
cp .env.example .env
# OPENROUTER_API_KEY=...   (https://openrouter.ai/keys)
# OPENROUTER_MODEL=google/gemini-2.5-flash  (varsayılan)
```

> `.env` `.gitignore`'dadır ve depoya **asla** dahil edilmez. **Anahtar yoksa**
> ya da `--no-llm` ile çalıştırıldığında boru hattı sezgisel (regex + anahtar
> kelime) modda tam olarak çalışır; LLM hatası derlemeyi hiçbir zaman kırmaz.

## Teknoloji

- **React 19 + Vite 8** (JSX; TypeScript yok)
- **Düz CSS** + OKLCH tasarım token'ları (`src/styles/tokens.css`) — CSS
  çerçevesi yok
- Tipografi: **Bricolage Grotesque** (display) + **Inter** (gövde) + **JetBrains Mono** (veri/etiket)
- Tasarım: **"Obsidian Aurora"** sinematik dark-fintech — OKLCH obsidyen palet + irize
  lila→camgöbeği aksan, full-bleed bento düzen, View Transitions filtre koreografisi
- **3D & hareket:** **three.js** (hero parçacık nebula + 3D "BES ve Hayat Sigortası
  Evreni" konstelasyonu), **GSAP** + @gsap/react + **Lenis** (scroll/scrub/açılış),
  **Motion** (gesture/state), **ogl** (yedek shader), **d3** — tümü `prefers-reduced-motion`
  güvenli; ağır 3D lazy yüklenir
- **ESLint** (düz yapılandırma); `src/` içinde `console.*` yok
- Test: **Vitest** (birim) + **Playwright** (E2E + axe erişilebilirlik taraması)
- Derleme zamanı çekme: **cheerio**, **pdf-parse**, isteğe bağlı
  **Playwright** (bot korumalı sayfaların headless render'ı için)
- Dağıtım: **Cloudflare Pages**

## Kurulum ve çalıştırma

Gereksinim: Node.js 18+.

```bash
git clone https://github.com/<kullanıcı>/<repo>.git
cd <repo>
npm install
npm run dev      # http://localhost:5173
```

> Depo, üretilmiş `src/data/campaigns.generated.json` ile birlikte gelir —
> klonladığınız anda gerçek kampanya verileriyle açılır. JSON silinir veya
> bulunamazsa uygulama **açıkça "örnek" işaretli** yedek veriye düşer.

## Komutlar

| Komut | Açıklama |
|---|---|
| `npm run dev` | Geliştirme sunucusu (Vite) |
| `npm run build` | Üretim derlemesi (`dist/`) |
| `npm run preview` | Derlemeyi yerelde önizle |
| `npm run lint` | ESLint |
| `npm run fetch:campaigns` | Kaynakları çekip `campaigns.generated.json` üret (force + zenginleştirme) |
| `npm run fetch:campaigns:fast` | Detay zenginleştirme adımını atla |
| `npm run fetch:campaigns:nollm` | LLM katmanını kapatıp yalnızca sezgisel modda çek |
| `npm test` | Birim testleri (Vitest) |
| `npm run test:e2e` | Uçtan uca testler + axe erişilebilirlik taraması (Playwright) |
| `npm run eval:llm` | Sınıflandırıcıyı etiketli altın sete karşı ölç |

> `prebuild`, `vite build`'den önce çekme ve RSS üretimini çalıştırır; JSON 6
> saatten yeniyse çekmeyi atlar (derlemeleri hızlı tutmak için).

## Kaynak ekleme

Kaynak tanımları `scripts/sources.js` içinde depodadır (yalnızca kamuya açık
kampanya sayfası URL'leri içerir). Hâlihazırda **10 sigorta şirketi sayfası +
2 banka-partner kanalı** (Akbank → AgeSA, İş Bankası → Anadolu Hayat) bağlıdır.

Yeni bir kaynak eklemek için bu dosyaya `insurer`, `insurerSlug`, `category`,
`url` ve HTML'den aday listesi üreten bir `parse(html, source)` içeren kayıt
ekleyin; başlangıç şablonu ve açıklamalar için `scripts/sources.example.js`
dosyasına bakın.

## Dağıtım

Statik çıktı; herhangi bir statik barındırıcıda yayınlanabilir. Cloudflare
Pages için:

```bash
npm run build
npx wrangler pages deploy dist --project-name kampanya-radari --branch main
```

## Sorumlu veri çekme

Üçüncü taraf sayfaları çekerken boru hattı:

- her sitenin `robots.txt` ve kullanım koşullarına **uyar**,
- açıklayıcı bir **User-Agent** kullanır,
- istekleri **sıralı + beklemeli** (rate-limit) yapar,
- sonuçları önbelleğe alır ve **kaynağı her zaman link'ler**.

## Yasal uyarı

Bu uygulama bağımsız bir derleme aracıdır; sigorta/emeklilik şirketleriyle bir
bağı yoktur. Gösterilen bilgiler ilgili şirketlerin **kamuya açık** kampanya
sayfalarından otomatik olarak derlenir, **bilgilendirme amaçlıdır ve bağlayıcı
değildir**. Güncel ve bağlayıcı koşullar için her zaman karttaki **resmî kaynak
bağlantısını** izleyin. Kampanya adları ve marka isimleri ilgili sahiplerine
aittir.

## Lisans

Kaynak kod **MIT** lisansı altındadır (bkz. [`LICENSE`](LICENSE)). Derlenen
kampanya verileri ve marka isimleri ilgili sigorta/emeklilik şirketlerine aittir.
