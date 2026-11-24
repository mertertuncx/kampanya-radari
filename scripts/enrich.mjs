/**
 * Kampanya zenginleştirme — liste adayını tam kayda çevirme, detay sayfası/PDF
 * metninden tarih/özet/metrik (regex) + LLM analizi. fetch-campaigns.mjs'ten
 * ayrıldı (orkestratör sınırları). Girdi kayıtları DEĞİŞTİRİLMEZ; her adım yeni
 * kayıt döndürür.
 */
import { parseDateRange, pickSummary, pickMetric, bodyText } from './extract.mjs'
import { classify, isLoyaltyProgram, refineBesHayat } from './classify.mjs'
import { sleep } from './core.mjs'
import { fetchHtml, renderHtml, pdfText } from './net.mjs'
import { baseId } from './registry.mjs'
import { llmEnabled, classifyBatch, analyzeCampaign } from './llm.mjs'

export const DELAY_MS = 700 // detay istekleri arası kibar bekleme
const errMsg = (err) => err?.message || String(err)

function hostOf(url, fallback) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return fallback // mutlak değilse şirket adı kalsın
  }
}

export function toFull(raw, source) {
  let category = raw.category || source.defaultCategory || 'bes'
  // Sadakat/ayrıcalık kanalı (ör. QNB Ayrıcalıklar Kulübü): perakende ('diger')
  // çıkan perk'i ELEME — 'marka' kategorisinde kurtar (ürün-bağımsız). Yalnız
  // loyaltyChannel kaynaklarına özel; başka sigortacının 'diger'i elenir.
  let perk = false
  if (category === 'diger') {
    if (!source.loyaltyChannel) return null
    perk = true
    category = 'marka'
  }
  return {
    // Taban id; çakışmalar tüm kayıtlar toplandıktan sonra assignIds ile
    // sıra-bağımsız çözülür (classify bu tabanı slug ipucu olarak kullanır).
    id: baseId(source.insurerSlug, raw.title),
    insurer: source.insurer,
    insurerSlug: source.insurerSlug,
    category,
    title: raw.title,
    sourceUrl: raw.sourceUrl,
    sourceName: hostOf(raw.sourceUrl, source.insurerSlug),
    // Sadakat-kanalı kurtarma işareti — çıktıya yazılmadan ayıklanır.
    __perk: perk || undefined,
    // Liste sayfasından gelen zengin metin (ör. Garanti akordeon içeriği) —
    // ince PDF/detayda zenginleştirme için kullanılır, çıktıdan ayıklanır.
    detailText: raw.detailText,
  }
}

// analyzeCampaign'in döndürdüğü ve kayda yazılması ZORUNLU zengin alanlar —
// eksik bir atama o alanı sessizce düşürür (bu bir kez `type`'ı ısırdı).
const AI_FIELDS = ['name', 'product', 'type', 'reward', 'action', 'summary']
const PRODUCT_CATEGORIES = new Set(['bes', 'hayat'])
// Kayıt-düzeyi LLM hatası (5xx/429/zaman aşımı/kesik JSON) — koşu tablosunda görünür.
const AI_FAILED = 'LLM analizi başarısız — önceki yayındaki AI alanları taşınır, kategori sezgisel'

// Sezgisel kategori (başlık + PDF başı / sayfa özeti). 'diger' ELEMEZ: mevcut kalır.
function heuristicCategory(c, text, { summary, isPdf }) {
  const basis = isPdf ? text.slice(0, 300) : (summary ?? '')
  const cat = classify(`${c.title} ${basis}`, c.id, c.category)
  return cat && cat !== 'diger' ? cat : c.category
}

/**
 * Sözleşme: tavsiye (arkadaşını getir) ASLA 'marka' değildir — getirilen kişi YENİ
 * ürün alır (ürün bağı VAR). `preCategory` bes/hayat ise o, yoksa RECALL varsayılanı
 * 'bes' (refineBesHayat güçlü hayat sinyalinde çevirir). Sadakat kanalı perk'i
 * (__perk) kapsam dışı: kulüp daveti ürün satışı değildir. SAF (girdi değişmez).
 * carryForward SONRASI da uygulanmalıdır: LLM'i düşen kayıt sezgisel 'marka'yla
 * kalıp dünkü type:'tavsiye'yi taşıyınca kural hiç çalışmıyordu.
 * @template T
 * @param {T & {type?:string, category?:string, __perk?:boolean, title?:string, summary?:string}} c
 * @param {string} [preCategory]
 * @returns {T}
 */
export function enforceReferralNexus(c, preCategory) {
  if (c.type !== 'tavsiye' || c.category !== 'marka' || c.__perk) return c
  const base = PRODUCT_CATEGORIES.has(preCategory) ? preCategory : 'bes'
  return { ...c, category: refineBesHayat(base, c.title, c.summary) }
}

// AI alanlarını kayda yazar (girdi DEĞİŞMEZ). Metrik: AI'nın (kaynakta geçtiği
// doğrulanmış) manşet değeri, sayfadaki İLK tutarı yakalayan regex'ten isabetlidir
// ("faizsiz 3 taksit" kartında "1.000 TL" gibi ilgisiz rakamlar çıkıyordu).
// Tarihlerde regex önceliklidir. Kategori DETAYDAN otoriterdir.
function applyAi(c, ai) {
  const next = { ...c }
  for (const f of AI_FIELDS) if (ai[f]) next[f] = ai[f]
  if (ai.metric) next.metric = ai.metric
  for (const f of ['startDate', 'endDate']) if (!next[f] && ai[f]) next[f] = ai[f]
  if (ai.category) next.category = ai.category
  return enforceReferralNexus(next, c.category)
}

// LLM'li/LLM'siz ortak son kurallar. Girdi DEĞİŞMEZ.
function finalizeCategory(c) {
  const next = { ...c }
  // bes↔hayat ince düzeltme (başlık+özetteki güçlü sinyal).
  next.category = refineBesHayat(next.category, next.title, next.summary)
  // Açık "sadakat" anahtarı → tür sadakat (kategoriyi DEĞİŞTİRMEZ; eksenler bağımsız).
  if (isLoyaltyProgram(next)) next.type = 'sadakat'
  // Perk kurtarması: detay gerçek bir ÜRÜN kampanyası demediyse 'marka'da sabitle.
  if (next.__perk && !PRODUCT_CATEGORIES.has(next.category)) next.category = 'marka'
  return next
}

// LLM açıksa detay metnini tam analiz eder; uydurmaz. Kayıt-düzeyi LLM HATASI
// (analyzeCampaign → null) "veri yok"tan ayrılır: kayıt `__enrichFailed` ile
// işaretlenir (carryForward dünkü AI alanlarını taşır) — eskiden kayıt sessizce
// AI'sız yayınlanıyordu. Detaydan GEÇERLİ kategori gelmediğinde (hata, model null
// döndü ya da metin analiz için çok kısa → {}) kategori LLM-kapalı yoldaki gibi
// sezgisele düşer; yalnız başlıktan verilmiş classifyBatch tahmini kalmaz.
// Saf değil (ağ) ama girdiyi DEĞİŞTİRMEZ.
async function llmAnalyze(c, source, text, ctx) {
  if (!llmEnabled() || !text) return { record: finalizeCategory(c), aiFailed: false }
  const ai = await analyzeCampaign({
    insurer: source.insurer,
    title: c.title,
    // Kurtarılan perk'in 'marka' kategorisini ipucu olarak GEÇME (LLM'i yanıltır).
    category: c.__perk ? '' : c.category,
    text,
  })
  const base = ai?.category ? c : { ...c, category: heuristicCategory(c, text, ctx) }
  if (ai === null) return { record: finalizeCategory({ ...base, __enrichFailed: true }), aiFailed: true }
  return { record: finalizeCategory(applyAi(base, ai)), aiFailed: false }
}

// Regex bulguları (tarih/metrik) + LLM kapalıyken sezgisel özet/kategori.
function applyHeuristics(c, text, ctx) {
  const { summary, isPdf } = ctx
  const next = { ...c }
  const { startDate, endDate } = parseDateRange(text)
  if (summary) next.summary = summary
  if (startDate) next.startDate = startDate
  if (endDate) next.endDate = endDate
  next.metric ??= pickMetric(c.title, isPdf ? text.slice(0, 500) : summary)
  // Sezgisel PDF özeti HER ZAMAN yedek olarak yazılır; LLM başarılı olursa
  // llmAnalyze daha temiz özetle ezer (eskiden yalnız LLM kapalıyken yazılıyordu
  // → ölü anahtarla ne AI ne sezgisel özet kalıyordu).
  if (isPdf) {
    const sum = text.replace(/^s[ıi]n[ıi]fland[ıi]rma:\s*\S+\s*/i, '').slice(0, 200)
    if (sum.length > 30) next.summary = sum
  }
  if (!llmEnabled()) next.category = heuristicCategory(c, text, ctx)
  return next
}

// Detay sayfası/PDF'inden zenginleştirir. Hata kaydı DÖNDÜRÜR (sessiz yutma yok)
// ve kaydı `__enrichFailed` ile işaretler — carryForward dünkü alanları taşır.
// Kayıt-düzeyi LLM hatası da (detay sağlam olsa bile) böyle raporlanır.
async function enrichDetail(c, source) {
  const warnings = []
  try {
    const isPdf = /\.pdf(\?|$)/i.test(c.sourceUrl)
    let text
    let summary
    if (isPdf) {
      const pdf = await pdfText(c.sourceUrl, (w) => warnings.push(w))
      // Liste akordeon metni (varsa) + PDF metni — ödül çoğu kez akordeonda yazılı.
      text = [c.detailText, pdf].filter(Boolean).join('\n\n')
    } else {
      const html = source.needsBrowser
        ? await renderHtml(c.sourceUrl)
        : await fetchHtml(c.sourceUrl)
      text = bodyText(html)
      summary = pickSummary(html)
    }
    if (!text) {
      const why = warnings[0] ?? (isPdf ? 'PDF metni alınamadı' : 'detay metni boş')
      return { record: { ...c, ...(summary ? { summary } : {}), __enrichFailed: true }, error: why }
    }
    const ctx = { summary, isPdf }
    const { record, aiFailed } = await llmAnalyze(applyHeuristics(c, text, ctx), source, text, ctx)
    return { record, error: aiFailed ? AI_FAILED : null }
  } catch (err) {
    return { record: { ...c, __enrichFailed: true }, error: errMsg(err) }
  }
}

// #1 Sınıflandırma: LLM açıksa kategoriyi başlık+şirketten yeniden belirle
// (sezgisel kategoriyi ezer). LLM hatası koşuyu düşürmez — sezgisele kalır.
export async function classifyCandidates(raw, source) {
  if (!llmEnabled() || !raw.length) return raw
  try {
    const cats = await classifyBatch(raw.map((r) => ({ title: r.title, insurer: source.insurer })))
    return raw.map((r, i) => (cats[i] ? { ...r, category: cats[i] } : r))
  } catch (err) {
    console.warn(`  ⚠ classifyBatch başarısız (${errMsg(err)}) — sezgisel kategori`)
    return raw
  }
}

export async function enrichAll(fulls, source, stat, enrichFailures) {
  process.stdout.write('   zenginleştiriliyor: ')
  const out = []
  for (const c of fulls) {
    const { record, error } = await enrichDetail(c, source)
    if (error) {
      stat.enrichFailures++
      enrichFailures.push({ insurer: source.insurer, url: c.sourceUrl, reason: error })
    }
    process.stdout.write(error ? '×' : record.startDate || record.summary ? '•' : '·')
    out.push(record)
    await sleep(DELAY_MS)
  }
  process.stdout.write('\n')
  return out
}
