# Kampanya Radarı

**Türkiye'de devam eden BES (Bireysel Emeklilik Sistemi) ve hayat sigortası ürün
kampanyalarını, ilgili şirketlerin kendi sayfalarından derleyip tek ekranda
karşılaştıran statik web uygulaması.** Ödüller, katılım koşulları, son tarihler
ve doğrudan kaynak bağlantısı bir arada.

<p>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-087ea4?logo=react&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white" />
  <img alt="Cloudflare Pages" src="https://img.shields.io/badge/Cloudflare%20Pages-deploy-f38020?logo=cloudflare&logoColor=white" />
  <img alt="Lisans" src="https://img.shields.io/badge/Lisans-MIT-1f6f5c" />
</p>

🔗 **Canlı demo:** https://kampanya-radari.pages.dev

![Kampanya Radarı — ana görünüm](docs/screenshots/hero.jpg)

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

- Hangi şirket, hangi üründe (BES / hayat) ne tür bir kampanya yapıyor?
- Müşteriye sunulan **ödül/avantaj** nedir?
- Katılmak için **ne yapmak** gerekir, kampanya **ne zaman** bitiyor?
- Ve her zaman: **resmî kaynağa doğrudan bağlantı.**

Uygulama, gösterdiği hiçbir sayıyı veya avantajı uydurmaz — her kart, gerçek bir
kaynak sayfadan türetilir ve o sayfaya link verir.

## Öne çıkan özellikler

- **Karanlık radar / komuta-merkezi arayüzü** — dönen radar görselleştirmesi,
  kinetik "aktif kampanya" sayacı ve istihbarat panelleri (kampanya türü
  dağılımı + firma ligi) ile veri-odaklı bir pano.
- **Tek ekranda karşılaştırma** — tüm aktif kampanyalar sinyal kartı
  ızgarasında; öne çıkan kampanya geniş kart olarak büyütülür.
- **Yapay zekâ genel özeti** — kampanyaları bir paragrafta özetler; üstünde
  JS ile hesaplanmış **kesin** bilgi çipleri: aktif kampanyalı firma sayısı, en
  çok kampanyası olan firma, son 1 haftada başlayan ve önümüzdeki 1 haftada
  bitecek kampanya sayısı.
- **Kampanya türü etiketi** — çekiliş · ek katkı · indirim · bonus · hediye.
- **Anında arama ve filtre** — şirket/ürün/ödül araması, BES–Hayat kategori
  segmenti, şirket ve kampanya türü filtreleri; canlı "N sonuç" sayacı.
  (Sıralama her zaman aciliyete göre.)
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
Aynı tasarım, dar ekranlara uyarlanmış.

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
id, insurer, insurerSlug, category('bes'|'hayat'), title,
name?, product?, type?, reward?, action?, summary?, metric?,
highlights[]?, startDate?, endDate?, firstSeen?, sourceUrl, sourceName
```

`name` / `product` / `type` / `reward` / `action` alanları, açıkken AI katmanı
tarafından üretilir; kapalıyken kart ham `title` ve sezgisel alanlarla çalışır.

## Veri boru hattı

| Dosya | Sorumluluk |
|---|---|
| `scripts/sources.js` | Her şirket için kaynak tanımı + `parse(html, source)` ayrıştırıcısı ve sezgisel `classify()` (gizli; örneği aşağıda). |
| `scripts/extract.mjs` | Regex tabanlı tarih / özet / metrik çıkarımı. |
| `scripts/llm.mjs` | İsteğe bağlı OpenRouter LLM katmanı (sınıflandırma + alan doldurma + genel özet). |
| `scripts/fetch-campaigns.mjs` | Orkestrasyon: çek (gerekirse headless render) → parse → sınıflandır → detay/PDF zenginleştir → süreyi ele → JSON yaz. |

Sezgisel mod (anahtarsız) bile tam çalışır: kategori sınıflandırması anahtar
kelimelerle, tarih/özet/metrik ise regex ile çıkarılır.

## Yapay zekâ zenginleştirme (isteğe bağlı)

Boru hattı, **isteğe bağlı** bir LLM katmanı içerir (OpenRouter üzerinden, düz
`fetch` ile; SDK yok). Yalnızca **derleme zamanında** çalışır ve iki işi yapar:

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
- Tipografi: **Space Grotesk** (başlık/arayüz) + **JetBrains Mono** (veri/etiket)
- Tasarım: koyu "radar / komuta merkezi" yönü — OKLCH neon paleti, SVG radar,
  `@property` ile çizilen veri barları, View Transitions filtre koreografisi
- **ESLint** (düz yapılandırma); `src/` içinde `console.*` yok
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

> İlk çalıştırmada gizli `scripts/sources.js` ve üretilmiş JSON bulunmadığından
> uygulama **örnek (örnek işaretli) veriyle** açılır. Gerçek veri için aşağıdaki
> "Kaynak ekleme" adımına bakın.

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

> `prebuild`, `vite build`'den önce çekmeyi çalıştırır; JSON 6 saatten yeniyse
> atlar (derlemeleri hızlı tutmak için).

## Kaynak ekleme

Gerçek kaynaklar, gizli (gitignore'lu) bir yapılandırmada tutulur. Örneği
kopyalayın ve her kaynak için bir `parse()` yazın:

```bash
cp scripts/sources.example.js scripts/sources.js
```

Her kaynak nesnesi `insurer`, `insurerSlug`, `category`, `url` ve HTML'den
`Campaign[]` üreten bir `parse(html, source)` içerir. Ayrıntılar için
`scripts/sources.example.js` dosyasındaki açıklamalara bakın.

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
