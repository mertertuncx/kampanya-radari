#!/usr/bin/env node
/**
 * Kampanya derleme betiği (build-time).
 *
 * 1) `scripts/sources.js` kaynaklarını yükler.
 * 2) Her kaynağın liste sayfasını çeker (bot korumalılar için headless render).
 * 3) `parse()` liste düzeyi adayları döndürür → zenginleştirilir, 'diger' elenir.
 * 4) Her kampanyanın DETAY sayfası/PDF'i çekilip tarih + özet + metrik eklenir
 *    ve kategori özetle yeniden sınıflandırılır.
 * 5) Sonuç `src/data/campaigns.generated.json` dosyasına yazılır.
 *
 * Bayraklar:  --force (önbelleği yok say)   --no-enrich (detay adımını atla)
 *             --no-llm (sezgisel mod)       --strict (sağlık kapısı tetiklenirse exit 1)
 *             --no-cache (classify disk önbelleğini atla; FETCH_NO_CACHE=1)
 * Önbellek: dosya 6 saatten yeniyse atlanır (prebuild'i hızlı tutmak için).
 * Sağlık kapısı: şüpheli koşu (0 kampanya / kaynakların çoğu taranamadı)
 * mevcut iyi veriyi ASLA ezmez; varsayılan exit 0 (build kırılmaz).
 *
 * Siteleri çekerken robots.txt ve kullanım koşullarına uyun (sıralı + beklemeli).
 */
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { parseDateRange, pickSummary, pickMetric, bodyText } from './extract.mjs'
import { classify, isLoyaltyProgram, refineBesHayat } from './classify.mjs'
import {
  slugify,
  dedupeCampaigns,
  dedupeKey,
  blockCandidates,
  applySemanticMerge,
} from './dedupe.mjs'
import { computeOverviewFacts } from './overview.mjs'
import {
  evaluateHealthGate,
  payloadIsEnriched,
  unregisteredSlugs,
  enrichmentWarnings,
} from './health.mjs'
import { sleep, readJsonOr } from './core.mjs'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import {
  loadEnv,
  disableLLM,
  disableCache,
  llmEnabled,
  llmModel,
  classifyBatch,
  analyzeCampaign,
  sameCampaignBatch,
  summarizeOverview,
} from './llm.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT = resolve(ROOT, 'src/data/campaigns.generated.json')
// Kalıcı ilk-görülme kaydı (COMMIT edilir): anahtar = dedupeKey (id/sourceUrl'in
// aksine LLM salınımından etkilenmez). "Yeni" rozeti buradan beslenir.
const FIRST_SEEN = resolve(ROOT, 'src/data/first-seen.json')
const FIRST_SEEN_PRUNE_DAYS = 90 // bu kadar gündür görünmeyen kayıt budanır
const ARCHIVE_KEEP_DAYS = 180 // arşivde tutulan süresi-dolmuş kampanya penceresi

// .env'i (OPENROUTER_API_KEY, OPENROUTER_MODEL) erken yükle.
loadEnv(ROOT)

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0 Safari/537.36 KampanyaRadari/0.1'
const TIMEOUT_MS = 20_000
const DELAY_MS = 700
const MAX_AGE_MS = 6 * 60 * 60 * 1000
const MAX_PDF_BYTES = 10 * 1024 * 1024 // hasar sınırı: dev/bozuk PDF indirmesi belleği şişirmesin
const MIN_SCANNED_RATIO = 0.6 // sağlık kapısı: taranabilen kaynak oranı eşiği

const argv = process.argv.slice(2)
const FORCE = argv.includes('--force') || process.env.FETCH_FORCE === '1'
const NO_ENRICH = argv.includes('--no-enrich') || process.env.FETCH_NO_ENRICH === '1'
const NO_LLM = argv.includes('--no-llm') || process.env.FETCH_NO_LLM === '1'
const NO_CACHE = argv.includes('--no-cache') || process.env.FETCH_NO_CACHE === '1'
const STRICT = argv.includes('--strict') || process.env.FETCH_STRICT === '1'
// Nitelik düşüşüne bilinçli izin: sezgisel koşunun AI-zengin veriyi ezmesine ONAY.
const ALLOW_DOWNGRADE =
  argv.includes('--allow-downgrade') || process.env.FETCH_ALLOW_DOWNGRADE === '1'
if (NO_LLM) disableLLM()
if (NO_CACHE) disableCache()


// Kısa, kararlı içerik hash'i — id çakışmasında sıra-bağımlı sayaç yerine kullanılır.
const shortHash = (s) => createHash('sha1').update(String(s)).digest('hex').slice(0, 6)

// — Paylaşılan tarayıcı (yalnızca gerekince başlatılır) —
let _browser = null
async function getBrowser() {
  if (!_browser) {
    const { chromium } = await import('@playwright/test')
    _browser = await chromium.launch()
  }
  return _browser
}
async function renderHtml(url) {
  const browser = await getBrowser()
  const page = await browser.newPage({ userAgent: UA, locale: 'tr-TR' })
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 })
    await page.waitForTimeout(2000)
    return await page.content()
  } finally {
    await page.close()
  }
}

// `accept` opsiyonel: JSON-API kaynakları (ör. Paraf/QNB kampanya endpoint'leri)
// için `application/json` geçilir; bazı .NET Web API'leri text/html'e 406 döner.
async function fetchHtml(url, accept = 'text/html,application/xhtml+xml') {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      headers: {
        'user-agent': UA,
        accept,
        'accept-language': 'tr-TR,tr;q=0.9',
      },
      signal: controller.signal,
      redirect: 'follow',
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}

async function pdfText(url) {
  try {
    const { PDFParse } = await import('pdf-parse')
    const res = await fetch(url, { headers: { 'user-agent': UA } })
    if (!res.ok) return null
    // Boyut tavanı: kötü yapılandırılmış/dev dosya belleği şişirmesin (önce
    // beyan edilen content-length, sonra gerçek gövde denetlenir).
    const declared = Number(res.headers.get('content-length') || 0)
    if (declared > MAX_PDF_BYTES) {
      console.warn(`\n   (pdf atlandı — ${Math.round(declared / 1e6)} MB > sınır: ${url})`)
      return null
    }
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.byteLength > MAX_PDF_BYTES) {
      console.warn(`\n   (pdf atlandı — boyut sınırı aşıldı: ${url})`)
      return null
    }
    const parser = new PDFParse({ data: buf })
    const out = await parser.getText()
    await parser.destroy?.()
    return (out?.text || '').replace(/\s+/g, ' ').trim() || null
  } catch (err) {
    console.warn(`\n   (pdf okunamadı: ${err?.message || err})`)
    return null
  }
}

async function loadSources() {
  const local = resolve(__dirname, 'sources.js')
  const example = resolve(__dirname, 'sources.example.js')
  const file = existsSync(local) ? local : example
  const mod = await import(pathToFileURL(file).href)
  const raw = mod.sources ?? mod.default ?? []
  // Örnek yapılandırmada bilerek parse yoktur; main() zaten erken döner —
  // shape uyarılarıyla çıktıyı kirletme.
  if (file === example) return { sources: raw, usingExample: true }
  // Uyar-ve-atla shape kontrolü: bozuk bir kaynak build'i KIRMAZ, atlanır
  // (pipeline'ın "hata olsa da build sürer" felsefesi).
  const sources = []
  for (const s of raw) {
    const ok =
      s &&
      typeof s.insurer === 'string' &&
      typeof s.insurerSlug === 'string' &&
      typeof s.url === 'string' &&
      typeof s.parse === 'function' &&
      (s.defaultCategory === undefined ||
        s.defaultCategory === 'bes' ||
        s.defaultCategory === 'hayat')
    if (ok) sources.push(s)
    else console.warn(`  ⚠ geçersiz kaynak atlandı: ${s?.insurer ?? '(adsız)'}`)
  }
  return { sources, usingExample: file === example }
}

function toFull(raw, source, usedIds) {
  let category = raw.category || source.defaultCategory || 'bes'
  // Sadakat/ayrıcalık kanalı (ör. QNB Ayrıcalıklar Kulübü): perakende ('diger')
  // çıkan perk'i ELEME — 'marka' kategorisinde kurtar. Bu perk'ler ürün-bağımsızdır
  // (bes/hayat ürünü gerekmez; mevcut müşteri/etkileşim yeterli), bu yüzden bes/hayat'a
  // değil 'marka' kovasına atanır. Yalnız loyaltyChannel kaynaklarına özel; başka
  // sigortacının 'diger' kampanyası normal şekilde elenir.
  let perk = false
  if (category === 'diger') {
    if (!source.loyaltyChannel) return null
    perk = true
    category = 'marka'
  }

  let host = source.insurerSlug
  try {
    host = new URL(raw.sourceUrl).hostname.replace(/^www\./, '')
  } catch {
    /* mutlak değilse şirket adı kalsın */
  }
  const base = `${source.insurerSlug}-${slugify(raw.title)}`
  // Çakışmada sıra-bağımlı "-2" sayacı yerine kaynak URL'den kararlı kısa hash:
  // aynı kayıt koşudan koşuya aynı id'yi alır (deterministik çıktı/diff).
  let id = base
  if (usedIds.has(id)) id = `${base}-${shortHash(raw.sourceUrl)}`
  let n = 2
  while (usedIds.has(id)) id = `${base}-${shortHash(raw.sourceUrl)}-${n++}`
  usedIds.add(id)

  return {
    id,
    insurer: source.insurer,
    insurerSlug: source.insurerSlug,
    category,
    title: raw.title,
    sourceUrl: raw.sourceUrl,
    sourceName: host,
    // Sadakat-kanalı kurtarma işareti — llmAnalyze type='sadakat' yapar ve
    // zenginleştirme-sonrası eleme bu kaydı atlamaz; çıktıya yazılmadan ayıklanır.
    __perk: perk || undefined,
    // (fetchedAt kayıt düzeyinden kaldırıldı — her koşuda tüm diff'i kirleten
    // gürültüydü; "son güncelleme" artık payload `generatedAt`'ından okunur.)
    // Liste sayfasından gelen zengin metin (ör. Garanti akordeon içeriği) —
    // ince PDF/detayda zenginleştirme için kullanılır, çıktıdan ayıklanır.
    detailText: raw.detailText,
  }
}

// LLM açıksa detay metnini tam analiz eder: ad/ürün/ödül/aksiyon/özet/metrik/tarih.
// AI'nın ürettiği zengin alanları (name/product/reward/action/summary) yazar;
// tarih/metrik için regex bulgusu önceliklidir, boşsa AI doldurur. Uydurmaz.
async function llmAnalyze(c, source, text) {
  if (llmEnabled() && text) {
    const ai = await analyzeCampaign({
      insurer: source.insurer,
      title: c.title,
      // Sadakat-kanalı kurtarmasında c.category='sadakat'tır; bunu ipucu olarak
      // GEÇME (LLM'i sadakata yanıltır) — perk'i detaydan TAZE sınıflasın.
      category: c.__perk ? '' : c.category,
      text,
    })
    if (ai.name) c.name = ai.name
    if (ai.product) c.product = ai.product
    if (ai.type) c.type = ai.type
    if (ai.reward) c.reward = ai.reward
    if (ai.action) c.action = ai.action
    if (ai.summary) c.summary = ai.summary
    if (!c.metric && ai.metric) c.metric = ai.metric
    if (!c.startDate && ai.startDate) c.startDate = ai.startDate
    if (!c.endDate && ai.endDate) c.endDate = ai.endDate
    // Kategori DETAYDAN otoriterdir: analyzeCampaign tüm metni gördüğünden
    // başlık-düzeyi classifyBatch'i EZER (belirsiz başlık → detaydaki gerçek ürün,
    // ör. "Arkadaşını Getir" başlığı altında "Akıllı Hayat Sigortası" → hayat).
    if (ai.category) c.category = ai.category
  }
  // bes↔hayat ince düzeltme (başlık+özetteki güçlü sinyal; detay kategorisini teyit eder)
  c.category = refineBesHayat(c.category, c.title, c.summary)
  // Açık "sadakat" anahtarı → tür sadakat (LLM'den BAĞIMSIZ, anahtar olmasa da
  // çalışır). Kademeli kulüp üyeliği bir TÜR'dür; kategoriyi DEĞİŞTİRMEZ — ürün-bağlıysa
  // (BES/poliçe şartı) kategori bes/hayat olarak KALIR (eksenler bağımsız).
  if (isLoyaltyProgram(c)) c.type = 'sadakat'
  // Sadakat/ayrıcalık-kanalı kurtarması (QNB Ayrıcalıklar Kulübü): detay da bunu
  // ürün-bağımsız perk olarak görüyorsa (LLM bes/hayat DEMEDİYSE) kategori 'marka'da
  // sabitlenir; türü gerçek mekaniğinde (indirim/hediye/çekiliş) kalır. Detay gerçek
  // bir ÜRÜN kampanyası dediyse (bes/hayat) ZORLAMA — gerçek kategorisinde kalır.
  if (c.__perk && c.category !== 'bes' && c.category !== 'hayat') c.category = 'marka'
}

// Detay sayfası/PDF'inden tarih + özet + metrik ekler, kategoriyi yeniler.
// Hata durumunda liste düzeyi veriyle kalır ama hatayı SESSİZCE yutmaz:
// `onError` koşu-sonu raporu için çağrılır.
async function enrichDetail(c, source, onError = () => {}) {
  try {
    const isPdf = /\.pdf(\?|$)/i.test(c.sourceUrl)
    if (isPdf) {
      // Liste akordeon metni (varsa) + PDF metni — ödül çoğu kez akordeonda yazılı.
      const pdf = await pdfText(c.sourceUrl)
      const text = [c.detailText, pdf].filter(Boolean).join('\n\n')
      // Ölü PDF + akordeon metni de yoksa: zenginleştirme fiilen başarısız —
      // sayaçta ve koşu sonu raporunda görünsün (pdfText kendi uyarısını basar).
      if (!text) onError(new Error('PDF metni alınamadı'))
      if (text) {
        const { startDate, endDate } = parseDateRange(text)
        if (startDate) c.startDate = startDate
        if (endDate) c.endDate = endDate
        c.metric ??= pickMetric(c.title, text.slice(0, 500))
        // Sezgisel özet (ham metin dilimi) yalnızca LLM kapalıyken; açıkken
        // LLM daha temiz bir özet üretsin diye boş bırakılır.
        if (!llmEnabled()) {
          const sum = text.replace(/^s[ıi]n[ıi]fland[ıi]rma:\s*\S+\s*/i, '').slice(0, 200)
          if (sum.length > 30) c.summary = sum
          const cat = classify(`${c.title} ${text.slice(0, 300)}`, c.id, c.category)
          if (cat && cat !== 'diger') c.category = cat
        }
        await llmAnalyze(c, source, text)
      }
      return c
    }
    const html = source.needsBrowser
      ? await renderHtml(c.sourceUrl)
      : await fetchHtml(c.sourceUrl)
    const text = bodyText(html)
    const summary = pickSummary(html)
    const { startDate, endDate } = parseDateRange(text)
    if (summary) c.summary = summary
    if (startDate) c.startDate = startDate
    if (endDate) c.endDate = endDate
    c.metric ??= pickMetric(c.title, summary)
    // Kategori: LLM açıkken liste düzeyindeki LLM kararı geçerli; kapalıyken
    // sezgisel sınıflandırıcı özetle yeniden değerlendirir.
    if (!llmEnabled()) {
      const cat = classify(`${c.title} ${summary ?? ''}`, c.id, c.category)
      if (cat && cat !== 'diger') c.category = cat
    }
    await llmAnalyze(c, source, text)
  } catch (err) {
    onError(err)
  }
  return c
}

// (computeOverviewFacts → scripts/overview.mjs'e taşındı: saf/yan-etkisiz +
// topReward ekli, özet-yenileme aracıyla paylaşılır, tests/'te pinli.)

// (Yinelenen kampanya birleştirme mantığı scripts/dedupe.mjs'e taşındı —
// saf, main() yan etkisiz, birim-test edilebilir modül.)

// Kararlı çıktı sıralaması — locale'den bağımsız; koşudan koşuya aynı sıra,
// computeOverviewFacts'teki eşitlik kırılımları da deterministik olur.
function byStableKey(a, b) {
  if (a.insurerSlug !== b.insurerSlug) return a.insurerSlug < b.insurerSlug ? -1 : 1
  if (a.id !== b.id) return a.id < b.id ? -1 : 1
  return 0
}

// Yayın sözleşmesi: kartın ve href'in asgari güvenlik/bütünlük şartları.
// sourceUrl http(s) zorunlu — ele geçirilmiş kaynak/LLM çıktısı üzerinden
// `javascript:` benzeri bir şema karta sızamasın.
function isPublishable(c) {
  return Boolean(
    c.id &&
      c.title &&
      typeof c.sourceUrl === 'string' &&
      /^https?:\/\//i.test(c.sourceUrl) &&
      (c.category === 'bes' || c.category === 'hayat' || c.category === 'marka'),
  )
}

// Bir önceki yayını okur (0-düşüş kıyası için). Yoksa/bozuksa null — kıyas atlanır.
const readPrevPayload = () => readJsonOr(OUT)

/**
 * Kalıcı firstSeen kaydını günceller ve kayıtları damgalar.
 * Kayıt biçimi: { "<dedupeKey>": { first: "YYYY-MM-DD", seen: "YYYY-MM-DD" } }
 * - İlk koşuda (dosya yok) tarihli kampanyalar startDate ile tohumlanır;
 *   tarihsizler null kalır ("bilinmiyor" — yanlış "Yeni" rozeti basılmaz).
 * - Kayıt warm'ken yeni görülen her kampanya first=bugün alır (radar-yenisi).
 * - Geçici kaybolan kayıt SİLİNMEZ (LLM salınımı); yalnız `seen`'i
 *   FIRST_SEEN_PRUNE_DAYS gündür güncellenmeyenler budanır.
 * @returns {{registry: object, isCold: boolean}}
 */
async function stampFirstSeen(list, today) {
  let registry = {}
  let isCold = false
  try {
    registry = JSON.parse(await readFile(FIRST_SEEN, 'utf8')) ?? {}
  } catch {
    isCold = true
  }
  for (const c of list) {
    const key = dedupeKey(c)
    const entry = registry[key]
    if (entry) {
      entry.seen = today
    } else {
      registry[key] = {
        first: isCold ? (c.startDate ?? null) : today,
        seen: today,
      }
    }
    const first = registry[key].first
    if (first) c.firstSeen = first
  }
  const cutoff = new Date(Date.parse(today) - FIRST_SEEN_PRUNE_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10)
  for (const [key, entry] of Object.entries(registry)) {
    if (!entry?.seen || entry.seen < cutoff) delete registry[key]
  }
  return { registry, isCold }
}

/**
 * Süresi dolan kampanyalar atılmak yerine arşivde birikir: önceki payload'ın
 * arşivi + bu koşuda yeni dolanlar, dedupeKey ile tekilleştirilir (yeni kayıt
 * ezer), ARCHIVE_KEEP_DAYS'ten eski bitişler budanır. İleride arşiv/trend
 * sayfasının ham maddesi.
 */
function buildArchive(prev, expiredNow, today) {
  const cutoff = new Date(Date.parse(today) - ARCHIVE_KEEP_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10)
  const map = new Map()
  for (const c of prev?.archived ?? []) map.set(dedupeKey(c), c)
  // eslint-disable-next-line no-unused-vars
  for (const { detailText, __perk, ...c } of expiredNow) map.set(dedupeKey(c), c)
  return [...map.values()]
    .filter((c) => c.endDate && c.endDate >= cutoff)
    .sort(byStableKey)
}

// Koşu sonu özeti: kaynak-başına sayaç tablosu, zenginleştirme hataları ve
// önceki yayına göre "şirket 0'a düştü" uyarısı (parser çürümesi sinyali).
function printRunSummary(sourceStats, enrichFailures, finalList, prev) {
  const w = Math.max(...sourceStats.map((s) => s.insurer.length), 6)
  console.log('\nKaynak özeti:')
  console.log(`  ${'ŞİRKET'.padEnd(w)}  LİSTE  ADAY  ALINAN  HATA`)
  for (const s of sourceStats) {
    console.log(
      `  ${s.insurer.padEnd(w)}  ${(s.listOk ? 'ok' : 'HATA').padEnd(5)}` +
        `  ${String(s.candidates).padStart(4)}  ${String(s.kept).padStart(6)}` +
        `  ${String(s.enrichFailures).padStart(4)}`,
    )
  }
  if (enrichFailures.length) {
    console.log(`  Zenginleştirme hataları (${enrichFailures.length}):`)
    for (const f of enrichFailures.slice(0, 3)) {
      console.log(`   - ${f.insurer}: ${f.reason} (${f.url})`)
    }
    if (enrichFailures.length > 3) {
      console.log(`   … ve ${enrichFailures.length - 3} hata daha`)
    }
  }
  const prevCounts = new Map()
  for (const c of prev?.campaigns ?? []) {
    prevCounts.set(c.insurer, (prevCounts.get(c.insurer) || 0) + 1)
  }
  const newCounts = new Map()
  for (const c of finalList) {
    newCounts.set(c.insurer, (newCounts.get(c.insurer) || 0) + 1)
  }
  for (const [insurer, n] of prevCounts) {
    if (!newCounts.has(insurer)) {
      console.warn(
        `  ⚠ ${insurer}: önceki yayında ${n} kampanya vardı, bu koşuda 0 — ` +
          'parser/sınıflandırma çürümesi olabilir.',
      )
    }
  }

  // Sözleşme: her insurerSlug kayıt defterinde (TRACKED_INSURERS) olmalı — yoksa
  // ön uçta hiçbir firmaya bağlanamaz (görünmez düğüm). Yeni bir kaynak yanlış
  // slug ürettiğinde yakalar.
  const orphans = unregisteredSlugs(
    finalList,
    TRACKED_INSURERS.map((i) => i.slug),
  )
  if (orphans.length) {
    console.warn(
      `  ⚠ kayıt defterinde OLMAYAN insurerSlug: ${orphans.join(', ')} — ` +
        'src/data/insurers.js TRACKED_INSURERS ile eşleştir (aksi halde ön uçta sönük düğüm).',
    )
  }

  // Kısmi çürüme: kampanya sayısı iyi olsa da AI alanları boşalmışsa uyar.
  for (const w of enrichmentWarnings(finalList, prev)) {
    console.warn(`  ⚠ ${w}`)
  }
}

async function main() {
  if (!FORCE && existsSync(OUT)) {
    const ageMs = Date.now() - statSync(OUT).mtimeMs
    if (ageMs < MAX_AGE_MS) {
      console.log(
        `Veri taze (${Math.round(ageMs / 60000)} dk). Atlandı — yenilemek için --force.`,
      )
      return
    }
  }

  const { sources, usingExample } = await loadSources()
  if (usingExample) {
    // Örnek yapılandırmada parse fonksiyonu yoktur; veri ÜRETİLMEZ ve mevcut
    // dosyanın üzerine asla yazılmaz (yanlışlıkla tek-örneklik veriyle ezme riski).
    console.log(
      '\n⚠  scripts/sources.js yok — örnek yapılandırma. Veri üretilmedi;\n' +
        '   scripts/sources.example.js dosyasını sources.js olarak kopyalayıp parser yazın.\n',
    )
    return
  }
  if (!sources.length) {
    console.log('Kaynak tanımlı değil. Çıkılıyor.')
    return
  }

  console.log(
    llmEnabled()
      ? `LLM zenginleştirme: açık (model: ${llmModel()})`
      : 'LLM zenginleştirme: kapalı (anahtar yok ya da --no-llm) — sezgisel mod',
  )

  const collected = []
  const usedIds = new Set()
  const seenUrls = new Set()
  const sourceStats = [] // koşu sonu özet tablosu — kaynak-başına sayaçlar
  const enrichFailures = [] // artık sessizce yutulmayan detay/PDF hataları
  let scanned = 0 // listesi başarıyla taranan şirket sayısı (kampanya bulunsa da bulunmasa da)

  for (const source of sources) {
    const stat = {
      // Banka-partner kanalları tabloda kendi etiketiyle görünür (ör.
      // "AgeSA ← Akbank") — aynı sigortacının iki satırı karışmasın.
      insurer: source.label ?? source.insurer,
      listOk: false,
      candidates: 0,
      kept: 0,
      dropped: 0,
      enrichFailures: 0,
    }
    sourceStats.push(stat)
    process.stdout.write(`→ ${source.label ?? source.insurer} ... `)
    let html
    try {
      html = source.needsBrowser
        ? await renderHtml(source.url)
        : await fetchHtml(source.url, source.accept)
    } catch (err) {
      console.log(`liste alınamadı: ${err.message}`)
      continue
    }
    stat.listOk = true
    scanned++ // sayfa yüklendi → bu şirket tarandı (parse sonucu 0 olsa bile)

    let raw
    try {
      raw = (await source.parse?.(html, source)) ?? []
    } catch (err) {
      console.log(`parse hatası: ${err.message}`)
      continue
    }
    stat.candidates = raw.length

    // #1 Sınıflandırma: LLM açıksa kategoriyi başlık+şirketten yeniden belirle
    // (sezgisel kategoriyi ezer; QNB/Allianz'da kaçan BES/hayat'ı yakalar).
    if (llmEnabled() && raw.length) {
      const cats = await classifyBatch(
        raw.map((r) => ({ title: r.title, insurer: source.insurer })),
      )
      raw = raw.map((r, i) => (cats[i] ? { ...r, category: cats[i] } : r))
    }

    const fulls = []
    let dropped = 0
    for (const item of raw) {
      if (!item?.title || !item?.sourceUrl || seenUrls.has(item.sourceUrl)) continue
      const full = toFull(item, source, usedIds)
      if (!full) {
        dropped++
        continue
      }
      seenUrls.add(item.sourceUrl)
      fulls.push(full)
    }
    stat.kept = fulls.length
    stat.dropped = dropped
    console.log(`${fulls.length} kampanya${dropped ? ` (${dropped} elendi)` : ''}`)

    if (!NO_ENRICH && fulls.length) {
      process.stdout.write('   zenginleştiriliyor: ')
      for (const c of fulls) {
        let failed = false
        await enrichDetail(c, source, (err) => {
          failed = true
          stat.enrichFailures++
          enrichFailures.push({
            insurer: source.insurer,
            url: c.sourceUrl,
            reason: err?.message || String(err),
          })
        })
        process.stdout.write(failed ? '×' : c.startDate || c.summary ? '•' : '·')
        await sleep(DELAY_MS)
      }
      process.stdout.write('\n')
    }
    collected.push(...fulls)
  }

  if (_browser) await _browser.close()

  if (!collected.length) {
    console.log('\nKampanya bulunamadı. Dosya yazılmadı (önceki veri korunur).\n')
    if (STRICT) process.exitCode = 1
    return
  }

  // Zenginleştirme SONRASI eleme: belirsiz başlık recall için tutulur, ama
  // detayında (ödül/özet/ürün) açıkça HAYAT-DIŞI (sağlık/kasko/konut…) veya
  // PERAKENDE çıkan kampanyalar 'diger' sayılıp elenir. Ör. "Babalar Günü
  // Kampanyası" başlığı belirsizdir ama ödülü "tamamlayıcı sağlık" ise kapsam dışı.
  const refined = collected.filter((c) => {
    // Marka/ayrıcalık kampanyaları (kanal perk'i, 'marka' kategorisi ya da açık
    // "sadakat" sinyali) bilerek dâhildir — perakende elemesine takılmaz
    // (ürün-bağımsızlar; hayat-dışı branş elemesi yalnız 'diger' içindir).
    if (c.__perk || c.category === 'marka' || c.type === 'sadakat') return true
    // Eleme kararı KAYNAK-TÜREVLİ metne dayanır (title/reward/summary/action);
    // AI'nın `product` alanı BİLEREK hariç tutulur — yanlış doldurulduğunda
    // ("Ferdi Kaza"/"sağlık" hediyesine "Hayat Sigortası" demek gibi) sahte bir
    // hayat sinyali açık hayat-dışı (NONLIFE) elemesini iptal ediyordu. Katılım
    // şartı (action) perakende/branş sinyalini taşır ("GAP'ten alışveriş").
    const text = `${c.title} ${c.reward || ''} ${c.summary || ''} ${c.action || ''}`
    return classify(text, c.id, c.category) !== 'diger'
  })
  const postDropped = collected.length - refined.length
  if (postDropped)
    console.log(`(${postDropped} kampanya zenginleştirme sonrası hayat-dışı/perakende elendi)`)

  // Aynı kampanyanın birden çok belgesini (koşullar/legal/ek-fayda) birleştir.
  const { list: titleDeduped, removed: dupes } = dedupeCampaigns(refined)
  if (dupes) console.log(`(${dupes} yinelenen kampanya birleştirildi)`)

  // Anlamsal ikinci geçiş — FARKLI sözcüklü AYNI kampanya (ör. VakıfBank "Bir
  // Taksit Bizden" = Türkiye Hayat "Bir Ay Bizden"); başlık-dedupe yakalayamaz.
  // Deterministik bloklama (aynı sigortacı+kategori+örtüşen tarih) → LLM tutucu
  // tahkim → mevcut merge mantığı. LLM yoksa atlanır (regresyon yok).
  let unique = titleDeduped
  if (llmEnabled()) {
    const clusters = blockCandidates(titleDeduped)
    if (clusters.length) {
      const sameGroups = await sameCampaignBatch(clusters)
      const sem = applySemanticMerge(titleDeduped, sameGroups)
      unique = sem.list
      if (sem.removed)
        console.log(`(${sem.removed} farklı-sözcüklü yinelenen kampanya LLM ile birleştirildi)`)
    }
  }

  // Bitiş tarihi GEÇMİŞ olanlar yayından çıkar ama ATILMAZ — arşive taşınır
  // (tarihsizler "devam ediyor" sayılır).
  const today = new Date().toISOString().slice(0, 10)
  const ongoing = unique.filter((c) => !c.endDate || c.endDate >= today)
  const expiredNow = unique.filter((c) => c.endDate && c.endDate < today)
  if (expiredNow.length)
    console.log(`(${expiredNow.length} süresi dolmuş kampanya arşive taşındı)`)

  // Yayın sözleşmesi denetimi (zorunlu alanlar + http(s) kaynak linki).
  const publishable = ongoing.filter((c) => {
    if (isPublishable(c)) return true
    console.warn(
      `  ⚠ geçersiz kayıt elendi: ${c.id || c.title || '?'} (${c.sourceUrl || 'url yok'})`,
    )
    return false
  })

  // Kararlı sıralama — overviewFacts'ten ÖNCE (topInsurer eşitlik kırılımı
  // dahil tüm türetimler deterministik olsun).
  const final = [...publishable].sort(byStableKey)

  // "Yeni" rozeti için kalıcı ilk-görülme damgası (kayıt yalnız yazım anında
  // diske gider — sağlık kapısı tetiklenirse dosyalar el değmeden kalır).
  const { registry: firstSeenRegistry, isCold: firstSeenCold } = await stampFirstSeen(
    final,
    today,
  )
  if (firstSeenCold)
    console.log('(firstSeen kaydı ilk kez oluşturuluyor — tarihliler startDate ile tohumlandı)')

  const enriched = final.filter((c) => c.startDate || c.summary).length

  // Yapısal bilgiler (JS — kesin) + AI ile tek paragraflık genel özet.
  const overviewFacts = computeOverviewFacts(final)
  // Taranan şirket sayısı (kampanyası olmayan/elenen dahil) ve toplam kaynak.
  overviewFacts.scannedCompanies = scanned
  overviewFacts.totalSources = sources.length

  const prev = await readPrevPayload()
  printRunSummary(sourceStats, enrichFailures, final, prev)

  // — Sağlık kapısı: şüpheli koşu VEYA nitelik düşüşü mevcut iyi veriyi EZMEZ —
  const { block, reason } = evaluateHealthGate({
    publishableCount: final.length,
    scanned,
    totalSources: sources.length,
    minScannedRatio: MIN_SCANNED_RATIO,
    llmOn: llmEnabled(),
    prevEnriched: payloadIsEnriched(prev),
    allowDowngrade: ALLOW_DOWNGRADE,
  })
  if (block) {
    console.warn(
      `\n⚠ Sağlık kapısı: ${reason} — dosya yazılmadı, önceki veri korunuyor.` +
        (STRICT ? '' : ' (CI/cron için --strict hata koduyla çıkar.)') +
        '\n',
    )
    if (STRICT) process.exitCode = 1
    return
  }

  let overview = null
  if (llmEnabled() && final.length) {
    process.stdout.write('→ Genel özet üretiliyor... ')
    overview = await summarizeOverview(final, overviewFacts)
    console.log(overview ? 'tamam' : 'atlandı')
  }

  const archived = buildArchive(prev, expiredNow, today)

  const payload = {
    generatedAt: new Date().toISOString(),
    count: final.length,
    enriched,
    overview,
    overviewFacts,
    // detailText/__perk iç kullanımlıktı (zenginleştirme/kurtarma) — çıktıdan ayıkla.
    // eslint-disable-next-line no-unused-vars
    campaigns: final.map(({ detailText, __perk, ...c }) => c),
    // Süresi dolanlar (son ARCHIVE_KEEP_DAYS gün) — ileride arşiv/trend sayfası.
    archived,
  }
  await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  await writeFile(FIRST_SEEN, JSON.stringify(firstSeenRegistry, null, 1) + '\n', 'utf8')
  console.log(
    `\n✓ ${final.length} kampanya (${enriched} zenginleştirildi, arşiv ${archived.length}) ` +
      '→ src/data/campaigns.generated.json\n',
  )
}

main()
  .catch((err) => {
    // prebuild'i kırmamak için: hata olsa da build sürsün (--strict hariç).
    console.error('Uyarı:', err?.message || err)
    if (STRICT) process.exitCode = 1
  })
  .finally(async () => {
    if (_browser) {
      try {
        await _browser.close()
      } catch {
        /* yok say */
      }
    }
  })
