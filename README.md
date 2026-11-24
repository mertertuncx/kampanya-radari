# Kampanya Radarı

**Türkiye'deki BES (Bireysel Emeklilik Sistemi), hayat sigortası ve sigortacılık
sadakat kampanyalarını şirket sayfalarından derleyen; bunu EGM, SEDDK ve TEFAS'ın
RESMÎ sektör verisi ve firmaların sosyal medya nabzıyla zenginleştirip tek bir
3D komuta panosunda gösteren statik web uygulaması.** Ödüller, katılım koşulları,
son tarihler ve her zaman resmî kaynağa doğrudan bağlantı — yanında şirket başına
katılımcı/fon büyüklüğü ve emeklilik fonu getirileri.

<p>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-087ea4?logo=react&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white" />
  <img alt="three.js" src="https://img.shields.io/badge/three.js-3D-000000?logo=threedotjs&logoColor=white" />
  <img alt="Cloudflare Pages" src="https://img.shields.io/badge/Cloudflare%20Pages-deploy-f38020?logo=cloudflare&logoColor=white" />
  <img alt="Lisans" src="https://img.shields.io/badge/Lisans-MIT-1f6f5c" />
</p>

🔗 **Canlı demo:** https://kampanya.mertertunc.com

![BES ve Hayat Sigortası Evreni — 3D konstelasyon](docs/screenshots/evren.png)

---

## İçindekiler

- [Ne işe yarar?](#ne-işe-yarar)
- [Öne çıkan özellikler](#öne-çıkan-özellikler)
- [Ekran görüntüleri](#ekran-görüntüleri)
- [Nasıl çalışır? (Mimari)](#nasıl-çalışır-mimari)
- [Veri boru hattı](#veri-boru-hattı)
- [Resmî veri kaynakları](#resmî-veri-kaynakları)
- [Yapay zekâ zenginleştirme](#yapay-zekâ-zenginleştirme)
- [Teknoloji](#teknoloji)
- [Kurulum ve çalıştırma](#kurulum-ve-çalıştırma)
- [Komutlar](#komutlar)
- [Dağıtım](#dağıtım)
- [Sorumlu veri çekme](#sorumlu-veri-çekme)
- [Yasal uyarı](#yasal-uyarı)
- [Lisans](#lisans)

---

## Ne işe yarar?

BES ve hayat sigortası kampanyaları çok sayıda şirketin sayfasına dağılmıştır;
ayrıca "hangi şirket ne kadar büyük, fonları ne kazandırıyor?" sorusunun cevabı
da resmî kurumların ayrı ayrı portallarında durur. **Kampanya Radarı** bunların
hepsini **derleme zamanında** toplar, doğrular ve tek panoda gösterir:

- Hangi şirket, hangi kategoride (**BES / Hayat / Marka & Ayrıcalık**) ne tür
  kampanya yapıyor — ödülü, katılım şartı, son tarihi ve **resmî kaynak linki** ile?
- **Resmî sektör nabzı:** EGM'nin yayımladığı toplam katılımcı / fon büyüklüğü,
  izlenen şirketlerin resmî evrendeki kapsamı, gönüllü BES — OKS kırılımı.
- **Şirket başına otoriter veri:** katılımcı sayısı, fon büyüklüğü, devlet katkısı,
  TEFAS emeklilik fonu getirileri (1y/3y/5y).
- **Sosyal nabız:** firmaların Instagram gönderilerinden derlenen, AI ile
  analiz edilmiş kampanya/ton/tema sinyalleri.

Uygulama gösterdiği hiçbir sayıyı **uydurmaz** — her kart ve her metrik gerçek bir
kaynaktan (şirket sayfası, EGM/SEDDK/TEFAS, Instagram) türetilir ve kaynağına atıf yapar.

## Öne çıkan özellikler

- **3D "BES ve Hayat Sigortası Evreni"** (three.js) — sayfanın tepesinde, gerçek
  bir konstelasyon: her **gezegen bir sigortacı** (sınırları belli daire; çapı =
  ½·katılımcı + ½·fon büyüklüğü, otoriter EGM/TEFAS verisi), her **uydu bir aktif
  kampanya** (üzerine gelince kampanya bilgisi). Sosyal nabız, ilgili penceredeki
  gönderi sayısı kadar **genişleyen ping halkalarıyla** görünür. Sürükle-yörünge +
  oto-dönüş; gezegene/uyduya tıkla → o firmanın kampanyalarına in.
- **Obsidian Aurora arayüzü** — sinematik koyu fintech: OKLCH obsidyen palet,
  irize lila→camgöbeği aksan, full-bleed bento düzen, View Transitions filtre
  koreografisi, maks mikro-etkileşim (magnetic/cursor-glow/ripple/scramble).
- **Resmî Sektör Verisi paneli** — EGM/SEDDK/TEFAS'tan:
  - **Kapsam göstergesi:** "resmî N emeklilik şirketinden M'sini izliyoruz" (SVG gauge).
  - **Sektör künyeleri:** toplam katılımcı, toplam fon büyüklüğü (EGM, as-of tarihli).
  - **Gönüllü BES — OKS karşılaştırması.**
  - **Şirket başına kırılım:** katılımcı / OKS çalışan / fon büyüklüğü / en iyi getiri (metrik toggle).
  - **Resmî emeklilik fonu getirileri:** TEFAS'tan 1y/3y/5y, sigortacı bazında.
  - **"Tüm resmî veri" tablosu** (lazy): Şirketler (16 kolon) · Fonlar (399 fon × 19 kolon, arama) ·
    Sektör — sıralanabilir, sticky başlık, **CSV indir**.
- **Sosyal Nabız** — izlenen firmaların Instagram akışı; AI analiziyle kampanya
  rozeti, ton ve tema dağılımı; firmalar-arası önem-sıralı kart akışı.
- **Yapay zekâ genel özeti** — kampanyaları tek paragrafta özetler; üstünde JS ile
  hesaplanmış **kesin** bilgi çipleri (uydurma yok).
- **Sinyal sayacı** (sağ üst) — radar'ın toplam aldığı sinyal: kampanya + sosyal gönderi.
- **Kart ızgarası + arama/filtre** — şirket/ürün/ödül araması, BES–Hayat–Ayrıcalık
  segmenti, şirket ve tür filtreleri, canlı sonuç sayacı; **paylaşılabilir filtre
  linkleri** (`?kat=&firma=&tur=&q=`); **PDF rapor** dışa aktarımı.
- **RSS + arşiv** — yeni kampanyalar `rss.xml`'de; süresi dolanlar 180 gün arşivde.
- **Erişilebilir & duyarlı** — semantik HTML, klavye, görünür odak, tüm hareket
  `prefers-reduced-motion` güvenli (RM'de 3D evren tek statik kare çizer, döngü yok;
  hero aurora WebGL'i RM'de ve ≤480 px ekranda hiç kurulmaz), 320–1920 px akıcı.
- **Sıfır arka uç** — tamamen statik SPA; tüm veri derleme zamanında üretilip
  repoya commit edilir ("data-as-code").

## Ekran görüntüleri

### Hero — Obsidian Aurora
İrize aurora hero, dev kinetik "aktif kampanya" sayacı ve yalnız gerçek sayılardan KPI şeridi.

![Hero](docs/screenshots/hero.png)

### Resmî Sektör Verisi
EGM kapsam gauge'i + sektör künyeleri, gönüllü/OKS karşılaştırması, şirket başına
kırılım ve TEFAS fon getirileri.

![Resmî Sektör Verisi](docs/screenshots/resmi-sektor.png)

### Tüm resmî veri tablosu
Şirket / fon / sektör sekmeleri; sıralanabilir, aranabilir, CSV indirilebilir.

![Veri tablosu](docs/screenshots/veri-tablosu.png)

## Nasıl çalışır? (Mimari)

Tarayıcılar üçüncü taraf siteleri **CORS** nedeniyle doğrudan çekemez; ayrıca site
canlı backend'siz statik bir SPA. Bu yüzden tüm çekme/ayrıştırma **derleme zamanında
Node.js** ile yapılır, sonuç **repoya commit edilen** JSON dosyalarına yazılır ve
SPA bunları `import.meta.glob` ile okur. Veri yoksa ilgili bölüm kendini gizler,
build kırılmaz.

```
Kampanya sayfaları   EGM · SEDDK · TEFAS        Instagram (resmî hesaplar)
       │                    │                            │
 fetch-campaigns.mjs  fetch-official.mjs +        (sosyal derleme + AI analiz)
 (çek→parse→AI→        fetch-funds.mjs                    │
  zenginleştir)        (resmî sektör + fon)               │
       ▼                    ▼                             ▼
campaigns.generated   official.generated         social.generated.json
      .json           funds(-table).generated
       └─────────────────────┴────────────── <App/> (React 19 + three.js)
```

- **Sağlık kapısı:** her çekme script'i "şüpheli koşu" (boş/banlı yanıt, eksik
  kaynak) durumunda mevcut iyi veriyi **asla ezmez**; build varsayılan olarak kırılmaz.
- **Üretilmiş JSON yoksa** kampanyalar örnek veriye düşer; resmî/sosyal bölümler gizlenir.

### Kampanya şeması

```
id, insurer, insurerSlug, category('bes'|'hayat'|'marka'), title,
name?, product?, type?, reward?, action?, summary?, metric?,
highlights[]?, startDate?, endDate?, firstSeen?, sourceUrl, sourceName
```

`marka` (Marka & Ayrıcalık) ürün-bağımsız üçüncü kategoridir: bir BES/hayat
ürününe bağlı olmayan, mevcut müşteriye sunulan avantajlar (ör. ayrıcalık kulüpleri).
`name`/`product`/`type`/`reward`/`action` alanları açıkken AI katmanınca üretilir.

> **`firstSeen` hakkında:** kampanyanın radar'a ilk düştüğü an (kalıcı kayıt,
> `src/data/first-seen.json`). **Yalnız RSS sıralamasını** besler. Karttaki
> **"Yeni" rozeti bundan bağımsızdır** — `startDate` son 7 takvim günü içindeyse
> gösterilir (tarihsiz/gelecek tarihli kampanya "yeni" sayılmaz).

## Veri boru hattı

| Dosya | Sorumluluk |
|---|---|
| `scripts/sources.js` | Kampanya kaynak tanımları + `parse(html, source)` kapanışları — **22 kaynak**: 10 sigortacının kendi sayfası + 12 banka-partner kanalı (aktif + izleme; hedef = EGM'nin 15 hayat+emeklilik şirketi). |
| `scripts/fetch-campaigns.mjs` | Orkestrasyon: çek (gerekirse headless render) → parse → AI sınıflandır → detay/PDF zenginleştir → dedupe → önceki yayından eksik alan taşı → süreyi ele → **sağlık kapısı** (0 kampanya / taranamayan kaynak / yarıdan fazla düşüş / AI-zengin verinin sezgisele düşmesi / ölü LLM anahtarı) → atomik JSON yazımı. |
| `scripts/enrich.mjs` · `net.mjs` · `registry.mjs` | Zenginleştirme (regex + LLM) · zaman aşımlı ağ G/Ç + akış boyut tavanlı PDF · sıra-bağımsız id, firstSeen kaydı, arşiv, taşıma. |
| `scripts/fetch-official.mjs` | **EGM** sektör istatistikleri (ana sayfa) + **SEDDK** lisanslı emeklilik şirketi listesi + **EGM Emakin RPC** şirket-bazlı (katılımcı/OKS/emekli/devlet katkısı/katkı payı). |
| `scripts/fetch-funds.mjs` · `funds-merge.mjs` | **TEFAS** EMK fonları: 399 fonun getiri (1a–5y) + fon büyüklüğü + yatırımcı + EGM'den segment/faiz/kurucu/gider oranı; sigortacıya eşler. TEFAS'ın "tümü 0" boşluğu eksik veri sayılır: önceki değer (≤30 gün, `carried` işaretli) taşınır, taşınamazsa `null` — asla sahte %0. |
| `scripts/egm-rpc.mjs` | EGM Emakin BPM RPC paylaşılan istemcisi (token + getReportData). |
| `scripts/official-parse.mjs` | Resmî kaynak parser'ları (EGM/SEDDK), saf + test edilir. |
| `scripts/classify · extract · dedupe · overview · reward · parse-helpers` | Sınıflandırma, tarih/özet/metrik çıkarımı, tekilleştirme, kesin özet-olguları, ödül-tutarı, liste-ayrıştırma çekirdeği. |
| `scripts/llm.mjs` · `llm-prompts.mjs` · `llm-validate.mjs` | İsteğe bağlı OpenRouter LLM katmanı (sınıflandırma + alan doldurma + özet). 401/402/403'te koşunun kalanı sezgisele düşer; önbellek istem-sürümlü + okumada TTL; kaynak metinde geçmeyen sayı taşıyan AI alanı düşürülür. |
| `scripts/rss.mjs` | `rss.xml` üretici (saf) — her `vite build`'de Vite eklentisiyle dist'e yazılır; `npm run rss:print` stdout'a basar. |
| `scripts/social-merge.mjs` | Sosyal Nabız birleştirme: çekilemeyen hesap silinmez (önceki hali taşınır), imzalı/süreli Instagram CDN URL'leri yayınlanmaz. |
| `src/lib/tr-date.js` · `reward-core.js` · `overview-facts.js` | Ön yüz + boru hattının ORTAK saf çekirdeği: İstanbul takvim günü, ₺ ödül tutarı, özet künyeleri (ön yüz bunları render anında canlı hesaplar). |
| `src/lib/official.js` | Saf yardımcılar: kapsam hesabı, şirket↔slug eşleme (Türkçe ı/i fold), tr-TR formatlayıcılar, fon agregatları. |

`prebuild`, `vite build`'den önce `fetch-campaigns → fetch-official → fetch-funds`
zincirini çalıştırır (her biri payload `generatedAt`'i taze ise atlar). RSS ayrı bir
adım değildir; `vite build` sırasında üretilir. Sosyal veri ayrı bir derleme adımıyla üretilip
`social.generated.json`'a commit edilir.

## Resmî veri kaynakları

- **EGM (Emeklilik Gözetim Merkezi):** ana sayfadan sektör agregatları; **Emakin
  BPM RPC**'sinden şirket-bazlı katılımcı / OKS / emekli / devlet katkısı / katkı payı
  ve gönüllü BES fon tutarı (otoriter, benzersiz sayılar).
- **SEDDK:** lisanslı emeklilik şirketi listesi (kapsam metriği).
- **TEFAS — Takasbank:** emeklilik (EMK) fonları — getiri, fon büyüklüğü, yatırımcı,
  segment, faiz, gider kesinti oranı.

Resmî kamu verisidir; **kaynak atıfı + bilgilendirme amaçlıdır, yatırım tavsiyesi
değildir** notu her panelde tutulur.

## Yapay zekâ zenginleştirme

Boru hattı **isteğe bağlı** bir LLM katmanı içerir (OpenRouter üzerinden düz `fetch`;
SDK yok), yalnız **derleme zamanında**: kategori sınıflandırma, kampanya alan analizi
(`name`/`product`/`type`/`reward`/`action`/`summary`), genel özet ve sosyal gönderi
analizi (konu/kampanya/ton/tema). İstem **uydurmayı yasaklar**.

```bash
cp .env.example .env
# OPENROUTER_API_KEY=...   (https://openrouter.ai/keys)
# OPENROUTER_MODEL=google/gemini-2.5-flash  (varsayılan)
```

> `.env` `.gitignore`'dadır. Anahtar yoksa / `--no-llm` ile boru hattı sezgisel
> (regex + anahtar kelime) modda tam çalışır; LLM hatası derlemeyi kırmaz.
>
> **Veri kaybı koruması:** anahtarsız (sezgisel) bir çekim, commit'li veri
> AI-zenginleştirilmişse onu ezmez — sağlık kapısı yazımı **bloklar** ve mevcut
> veriyi korur (bilinçli üzerine yazma için `--allow-downgrade`). Yani `.env`
> anahtarı olmayan bir ortamda `npm run build` çalışsa bile temiz adlar/ödüller/özet
> kaybolmaz.

## Teknoloji

- **React 19 + Vite 8** (JSX; TypeScript yok), **düz CSS** + OKLCH tasarım token'ları.
- Tipografi: **Bricolage Grotesque** (display) + **Inter** (gövde) + **JetBrains Mono**.
- Tasarım: **"Obsidian Aurora"** sinematik dark-fintech.
- **3D & hareket:** **three.js** (3D evren konstelasyonu + hero aurora; ayrı lazy
  chunk), **Lenis** (yumuşak kaydırma; dinamik import — dokunmatikte ve
  reduced-motion'da hiç inmez), saf **CSS scroll-driven animation** + keyframe/geçişler
  (hero çıkış scrub'ı, reveal'lar; desteklemeyen tarayıcıda olay-güdümlü JS geri
  düşüşü) — ayrı bir animasyon kütüphanesi yok; tümü `prefers-reduced-motion` güvenli.
  3B sahneler (evren + hero aurora) sürekli kare döngüsünü yalnız donanım GPU'da
  çalıştırır: reduced-motion'da ve yazılım WebGL'de (SwiftShader, WARP "Microsoft
  Basic Render Driver", llvmpipe/softpipe — `webgl-support.js` kademesi) ilk kareyi
  (yazılım yolunda evrenin ~2 s'lik intro'su dahil) çizip durur, yalnız
  etkileşim/boyut/odak değişiminde yeniden çizer; donanım GPU'da davranış aynı.
  E2E döngü yolunu init-script ile seçer (`tests/e2e/gl-tier.js`; ürün bayrağı yok).
- Derleme zamanı çekme: **cheerio**, **pdf-parse**, **curl**/`fetch` (resmî API'ler),
  isteğe bağlı **Playwright** (bot korumalı sayfaların headless render'ı).
- Test: **Vitest** (birim) + **Playwright** (E2E + axe). **ESLint** (düz yapılandırma).
- Dağıtım: **Cloudflare Pages**.

## Kurulum ve çalıştırma

Gereksinim: Node.js 20.19+ ya da 22.13+ (Vite 8 / ESLint 10 alt sınırı; CI Node 22 kullanır).

```bash
git clone https://github.com/mertertuncx/kampanya-radari.git
cd kampanya-radari
npm install
npm run dev      # http://localhost:5173
```

> Depo, üretilmiş tüm `*.generated.json` ile gelir — klonlandığında gerçek verilerle açılır.

## Komutlar

| Komut | Açıklama |
|---|---|
| `npm run dev` | Geliştirme sunucusu (Vite) |
| `npm run build` | Üretim derlemesi (prebuild çeker → `dist/`) |
| `npm run preview` | Derlemeyi yerelde önizle |
| `npm run lint` | ESLint |
| `npm run fetch:campaigns` | Kampanyaları çek (force + zenginleştirme) |
| `npm run fetch:official` | EGM + SEDDK + EGM-RPC resmî veriyi çek |
| `npm run fetch:funds` | TEFAS emeklilik fonu verisini çek |
| `npm test` | Birim testleri (Vitest) |
| `npm run test:e2e` | E2E + axe erişilebilirlik (Playwright) |
| `npm run eval:llm` | Sınıflandırıcıyı altın sete karşı ölç |

> **Dikkat:** `npm run build`/`deploy` prebuild'i tetikler (yeniden scrape).
> Mevcut commit'li veriyle deterministik derleme için **`npx vite build`** kullanın.

## Dağıtım

Statik çıktı; Cloudflare Pages için:

```bash
npx vite build
npx wrangler pages deploy dist --project-name kampanya-radari --branch main
```

## Sorumlu veri çekme

Boru hattı yalnız **kamuya açık** sayfaları hedefler, açıklayıcı bir User-Agent
kullanır, istekleri **sıralı + beklemeli** (rate-limit) yapar, sonuçları önbelleğe
alır ve **kaynağı her zaman link'ler**.

Şunları bilinçli olarak belirtmek gerekir:

- **Bot korumalı sayfalar** (ör. Allianz, ham istekte 403 döner) **headless
  tarayıcı** ile gerçek bir sayfa gibi render edilerek okunur (`needsBrowser`).
  Bu, herkese açık bir kampanya sayfasının içeriğine erişmek içindir; yine de her
  hedefin kullanım koşulları kullanıcının sorumluluğundadır.
- **Sosyal Nabız**, izlenen firmaların Instagram gönderilerini kullanıcının
  **giriş yapmış** oturumundan çeker (IG, gönderi listesini 2026-06'da yalnız
  oturumlu uca taşıdı). Otomatik erişim **Instagram Kullanım Koşullarına aykırı
  olabilir ve ilgili hesap için ban riski taşır** — bilinçli ve kişisel sorumlulukla
  kullanılmalıdır. Bu bölüm isteğe bağlıdır; olmadan uygulama tam çalışır.

Kısacası: aracın teknik yeteneği ile bir hedefin koşullarına uygunluk ayrı
şeylerdir; ikincisinden kullanıcı sorumludur.

## Yasal uyarı

Bu uygulama bağımsız bir derleme aracıdır; sigorta/emeklilik şirketleriyle veya
EGM/SEDDK/TEFAS ile resmî bir bağı yoktur. Gösterilen bilgiler **kamuya açık**
kaynaklardan otomatik derlenir, **bilgilendirme amaçlıdır ve bağlayıcı değildir;
yatırım tavsiyesi değildir**. Güncel ve bağlayıcı koşullar için karttaki **resmî
kaynak bağlantısını** izleyin. Marka isimleri ilgili sahiplerine aittir.

## Lisans

Kaynak kod **MIT** lisansı altındadır (bkz. [`LICENSE`](LICENSE)). Derlenen veriler
ve marka isimleri ilgili kurum/şirketlere aittir.
