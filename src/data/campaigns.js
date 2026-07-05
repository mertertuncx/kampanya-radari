/**
 * Aktif kampanya veri kaynağı.
 *
 * `scripts/fetch-campaigns.mjs` çalıştığında üretilen
 * `src/data/campaigns.generated.json` varsa onu kullanır; yoksa örnek veriye
 * (`sample-campaigns.js`) düşer. Üretilen dosya repoda VERSİYONLANIR
 * (data-as-code): her yenileme diff'lenebilir, CI/cron commit'le yayınlar.
 *
 * Kampanya şeması:
 * @typedef {Object} Campaign
 * @property {string}            id          Benzersiz kimlik
 * @property {string}            insurer     Sigorta/emeklilik şirketi adı
 * @property {string}            insurerSlug URL-dostu şirket kısaltması
 * @property {'bes'|'hayat'|'marka'} category Ürün kategorisi (marka = ürün-bağımsız)
 * @property {string}            title       Kampanya başlığı (ham)
 * @property {string}            [name]      AI ile temizlenmiş kampanya adı (varsa)
 * @property {string}            [product]   Kampanyaya konu olan ürün (BES/hayat alt ürünü)
 * @property {string}            [type]      Kampanya türü (ek-katki|cekilis|hediye|indirim|tavsiye|hosgeldin|taksit|sadakat|diger)
 * @property {string}            [reward]    Müşteriye sunulan ödül/avantaj (varsa)
 * @property {string}            [action]    Katılım için gereken aksiyon (varsa)
 * @property {string}            [summary]   Kısa özet (varsa)
 * @property {string}            [metric]    Öne çıkan rakam (varsa)
 * @property {string[]}          [highlights] Madde madde avantajlar (varsa)
 * @property {string}            [startDate] ISO 8601 (varsa)
 * @property {string}            [endDate]   ISO 8601 (varsa)
 * @property {string}            [firstSeen] Radarın kampanyayı ilk gördüğü gün
 *   (build'de first-seen.json kaydından damgalanır; RSS sıralamasını besler.
 *   NOT: "Yeni" rozeti ARTIK bundan türemez — rozet startDate-son-7-gün ölçütüdür)
 * @property {string}            sourceUrl   Kampanyanın yayınlandığı sayfa (http/https)
 * @property {string}            sourceName  Kaynak sayfanın okunabilir adı
 * @property {string}            [fetchedAt] Yalnız ÖRNEK veride: derlenme anı.
 *   Gerçek veride kayıt-düzeyi zaman damgası yoktur (deterministik diff);
 *   "son güncelleme" payload `generatedAt` alanından okunur.
 */
import { sampleCampaigns } from './sample-campaigns.js'

// Üretilen dosya yoksa glob boş döner — bu yüzden build kırılmaz.
const generatedModules = import.meta.glob('./campaigns.generated.json', {
  eager: true,
})
const generated = Object.values(generatedModules)[0]?.default ?? null

const real = generated?.campaigns ?? []

/** Gösterilecek kampanyalar (gerçek veri varsa o, yoksa örnek). */
export const campaigns = real.length > 0 ? real : sampleCampaigns

/** Şu an örnek veri mi gösteriliyor? */
export const isSampleData = real.length === 0

/** Gerçek verinin derlenme anı (ISO) — örnek veride null. */
export const generatedAt = generated?.generatedAt ?? null

/** AI ile üretilen genel özet paragrafı (yalnızca gerçek veride; yoksa null). */
export const overview = generated?.overview ?? null

/** Genel özet için JS'te hesaplanan kesin sayılar (firma/tür/haftalık; yoksa null). */
export const overviewFacts = generated?.overviewFacts ?? null

/** Süresi dolmuş kampanya arşivi (son ~180 gün; ileride arşiv/trend sayfası). */
export const archivedCampaigns = generated?.archived ?? []

export default campaigns
