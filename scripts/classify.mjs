/**
 * Sezgisel kategori sınıflandırıcı — başlık (+ slug) üzerinden bes/hayat/diger.
 *
 * sources.js'ten ayrı, VERSİYONLANAN bir modül: eval harness ve birim testleri
 * sınıflandırıcıyı kaynak konfigürasyonuna bağımlı olmadan, deterministik
 * olarak ölçebilsin. LLM katmanı açıkken LLM kararı bunu ezer; bu fonksiyon
 * fallback + zenginleştirme-sonrası perakende/hayat-dışı elemede kullanılır.
 */

// Marka adları başlıktan temizlenir — "Türkiye Hayat" şirket adındaki "hayat"
// kategori sinyali sayılmasın.
// Türkçe-farkında kelime sınırı: "garanti" → "Faiz garantisi"ndeki "garanti"yi,
// "hdi" → başka kelimelerin içindeki harf dizisini SİLMESİN (sinyal kaybı).
const BRANDS =
  /(?<![a-zçğıöşü0-9])(?:hdi|fiba\s?emeklilik|anadolu hayat emeklilik|anadolu hayat|garanti bbva emeklilik|garanti|qnb sigorta|qnb|türkiye sigorta|turkiye sigorta|türkiye hayat ve emeklilik|turkiye hayat ve emeklilik|türkiye hayat|agesa|metlife|bnp\s?paribas\s?cardif|cardif|allianz)(?![a-zçğıöşü0-9])/gi
const RETAIL =
  /carrefour|beko|arç?elik|arcelik|chippin|pegasus|bol\s?puan|bolpuan|vodafone|multinet|findeks|miles.?smiles|shop.?fly|çiçek|cicek|tahta\s?app|teknosa|\bgap\b|m&s|moneybo|galatasaray|s[oö]mestr|okula|meme kanseri|kap[ıi]c[ıi]lar|eczac[ıi]ba[şs][ıi]|kasa kirala|k[uü]lt[uü]r yay[ıi]nlar/i
// BES/hayat dışı sigorta branşları (elementer/sağlık) — kapsam dışı.
const NONLIFE =
  /kasko|trafik|konut|\bdask\b|seyahat|sa[ğg]l[ıi]k|tamamlay[ıi]c[ıi]|evim|i[şs]yeri|nakliyat|tekne|ferdi kaza|sa[ğg]l[ıi]kl[ıi] puan|meslek grup/i
const HAYAT = /hayat|ya[şs]am|vefat|prim iade/i
// "Birikimli Hayat Sigortası" gibi başlıklarda zayıf 'birik' BES sinyali güçlü
// hayat ifadesini ezmesin diye ayrıca test edilir (classify içinde).
const HAYAT_STRONG = /hayat sigorta|prim iade|vefat/i
const BES =
  /\bbes\b|bireysel emeklilik|ek katk[ıi]|katk[ıi] pay[ıi]|birik|gelecek net|emeklilik plan|[çc]ocuklara bes/i

/** @returns {'bes'|'hayat'|'marka'|'diger'} */
export function classify(title, slug, def = 'bes') {
  // "İ".toLowerCase() birleşik nokta (U+0307) üretir ("i̇") ve "prim iade" gibi
  // eşleşmeleri bozar; noktayı temizleyerek Türkçe başlıkları sağlamlaştır.
  const t = (title || '').toLowerCase().replace(/̇/g, '').replace(BRANDS, ' ')
  const ctx = `${t} ${slug || ''}`
  const hasBes = BES.test(t)
  const hasHayat = HAYAT.test(t)
  // Hayat-dışı branş (kasko/sağlık/konut…) → 'diger' (KAPSAM DIŞI, elenir).
  // Saf perakende/partner perk'i (çiçek/Findeks/market…) → 'marka' (ürün-bağımsız,
  // YAYIMLANIR). İkisi de bes/hayat sinyali yokken değerlendirilir.
  if (NONLIFE.test(ctx) && !hasBes && !hasHayat) return 'diger'
  if (RETAIL.test(ctx) && !hasBes && !hasHayat) return 'marka'
  if (hasHayat && !hasBes) return 'hayat'
  // İki sinyal birden: güçlü hayat ifadesi (hayat sigortası/prim iade/vefat)
  // zayıf BES sinyalini ('birik' gibi) yener — "Birikimli Hayat Sigortası" hayat'tır.
  if (hasHayat && hasBes && HAYAT_STRONG.test(t)) return 'hayat'
  if (hasBes) return 'bes'
  return def
}

// Zenginleştirme-SONRASI bes↔hayat düzeltmesi. Kategori liste düzeyinde yalnız
// BAŞLIK+şirketten (LLM classifyBatch) belirlenir; "Bir Ay Bizden" gibi belirsiz
// başlıklar yanlış sınıflanabilir ve sonraki adımlar düzeltmez. Kaynak metninde
// (başlık + özet) GÜÇLÜ, ürün-düzeyi bir sinyal varsa kategoriyi düzeltir. AI
// `product` alanı KULLANILMAZ (güvenilmez — yanlış "Hayat Sigortası" etiketleri
// görüldü). Yalnız bes↔hayat çevirir; sadakat/diger'e dokunmaz, asla elemez.
const HAYAT_PRODUCT = /hayat sigorta|ya[şs]am sigorta|prim iade|vefat|birikimli hayat/i
const BES_PRODUCT = /\bbes\b|bireysel emeklilik|emeklilik plan|ek katk[ıi]|katk[ıi] pay[ıi]/i
/**
 * @param {'bes'|'hayat'|'sadakat'|'diger'} category
 * @param {string} [title]
 * @param {string} [summary]
 * @returns {string} düzeltilmiş (ya da değişmemiş) kategori
 */
export function refineBesHayat(category, title, summary) {
  if (category !== 'bes' && category !== 'hayat') return category
  // "İ".toLowerCase() birleşik nokta üretir; "prim iade" eşleşmesini bozmasın.
  const t = `${title || ''} ${summary || ''}`.toLowerCase().replace(/̇/g, '')
  const h = HAYAT_PRODUCT.test(t)
  const b = BES_PRODUCT.test(t)
  if (h && !b) return 'hayat'
  if (b && !h) return 'bes'
  return category
}

// "Sadakat programı" sezgiseli — DETERMİNİSTİK, LLM'siz de çalışır. Koşul:
// müşteri yararlanmak için sigorta ürünüyle ilgili YENİ bir finansal işlem
// (ürün satın alma / yeni sözleşme başlatma / prim artırma) yapmak zorunda
// DEĞİL; mevcut müşteri olmak yeterli. Güvenli/keyword sinyal: metinde açıkça
// "sadakat" geçmesi (ör. "Sadakat Hediyesi"). Nüanslı vakaları LLM
// (analyzeCampaign — sadakat enum'u + prompt'taki koşul) karara bağlar; bu
// sezgisel yalnız net vakayı yakalar (yanlış etiketleme yok). True → type='sadakat'.
const LOYALTY = /sadakat/i
/** @param {{title?:string,name?:string,reward?:string,summary?:string,highlights?:string[]}} c */
export function isLoyaltyProgram(c) {
  if (!c) return false
  const hay = [c.title, c.name, c.reward, c.summary, ...(c.highlights || [])]
    .filter(Boolean)
    .join(' ')
  return LOYALTY.test(hay)
}
