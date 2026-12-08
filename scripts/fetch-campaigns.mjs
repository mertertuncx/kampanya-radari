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
 * Bayraklar:  --force (tazelik atlamasını yok say)
 *             --no-enrich (detay adımını atla; bilinen kampanyaların alanları önceki yayından taşınır)
 *             --no-llm (sezgisel mod)       --strict (sağlık kapısı tetiklenirse exit 1)
 *             --no-cache (classify disk önbelleğini atla; FETCH_NO_CACHE=1)
 *             --allow-downgrade (AI-zengin veriyi sezgisel çıktıyla ezmeye izin)
 *             --allow-drop (yayın sayısının yarıdan fazla düşmesine izin)
 * Tazelik: payload `generatedAt` 6 saatten yeniyse atlanır (prebuild'i hızlı tutar).
 * Sağlık kapısı: şüpheli koşu (0 kampanya / kaynakların çoğu taranamadı / yayın
 * yarıya indi / AI-zengin veri sezgisele düşecek) mevcut iyi veriyi ASLA ezmez;
 * varsayılan exit 0 (build kırılmaz).
 *
 * Siteleri çekerken robots.txt ve kullanım koşullarına uyun (sıralı + beklemeli).
 */
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { basename, dirname, resolve } from 'node:path'
import { classify } from './classify.mjs'
import { dedupeCampaigns, blockCandidates, applySemanticMerge, canonicalizeFamily } from './dedupe.mjs'
import { computeOverviewFacts } from './overview.mjs'
import {
  evaluateHealthGate,
  liveCountOf,
  payloadIsEnriched,
  unregisteredSlugs,
  enrichmentWarnings,
} from './health.mjs'
import { readJsonOr, writeJsonAtomic, isEntryModule } from './core.mjs'
import { fetchHtml, renderHtml, closeBrowser } from './net.mjs'
import { toFull, classifyCandidates, enrichAll } from './enrich.mjs'
import { campaignIssues, payloadIssues } from './payload-contract.mjs'
import { sourceUrlKey } from './url-key.mjs'
import { staleSources, updateSourceHealth } from './source-health.mjs'
import { sanitizeRecord } from './sanitize.mjs'
import {
  assignIds,
  loadFirstSeen,
  loadPrevPayload,
  stampFirstSeen,
  buildArchive,
  carryForward,
  dropRepeatedSummaries,
  toPublic,
} from './registry.mjs'
import { trDateString } from '../src/lib/tr-date.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import {
  loadEnv,
  disableLLM,
  disableCache,
  llmEnabled,
  llmHealthy,
  llmStats,
  ungroundedCount,
  llmModel,
  sameCampaignBatch,
  summarizeOverview,
} from './llm.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT = resolve(ROOT, 'src/data/campaigns.generated.json')
// Kalıcı ilk-görülme kaydı (COMMIT edilir): anahtar = dedupeKey (id/sourceUrl'in
// aksine LLM salınımından etkilenmez). RSS sıralamasını besler.
const FIRST_SEEN = resolve(ROOT, 'src/data/first-seen.json')
const FIRST_SEEN_PRUNE_DAYS = 90 // bu kadar gündür görünmeyen kayıt budanır
const ARCHIVE_KEEP_DAYS = 180 // arşivde tutulan süresi-dolmuş kampanya penceresi

// .env'i (OPENROUTER_API_KEY, OPENROUTER_MODEL) erken yükle.
loadEnv(ROOT)

const MAX_AGE_MS = 6 * 60 * 60 * 1000
const MIN_SCANNED_RATIO = 0.6 // sağlık kapısı: taranabilen kaynak oranı eşiği

const argv = process.argv.slice(2)
const flag = (name, env) => argv.includes(name) || process.env[env] === '1'
const FORCE = flag('--force', 'FETCH_FORCE')
const NO_ENRICH = flag('--no-enrich', 'FETCH_NO_ENRICH')
const NO_LLM = flag('--no-llm', 'FETCH_NO_LLM')
const NO_CACHE = flag('--no-cache', 'FETCH_NO_CACHE')
const STRICT = flag('--strict', 'FETCH_STRICT')
// Nitelik düşüşüne bilinçli izin: sezgisel koşunun AI-zengin veriyi ezmesine ONAY.
const ALLOW_DOWNGRADE = flag('--allow-downgrade', 'FETCH_ALLOW_DOWNGRADE')
// Sayı düşüşüne bilinçli izin (ör. sigortacı kampanya sayfasını gerçekten boşalttı).
const ALLOW_DROP = flag('--allow-drop', 'FETCH_ALLOW_DROP')
if (NO_LLM) disableLLM()
if (NO_CACHE) disableCache()

const errMsg = (err) => err?.message || String(err)

async function loadSources() {
  const local = resolve(__dirname, 'sources.js')
  const example = resolve(__dirname, 'sources.example.js')
  const file = existsSync(local) ? local : example
  const mod = await import(pathToFileURL(file).href)
  const raw = mod.sources ?? mod.default ?? []
  // Örnek yapılandırmada bilerek parse yoktur; main() zaten erken döner.
  if (file === example) return { sources: raw, usingExample: true }
  // Uyar-ve-atla shape kontrolü: bozuk bir kaynak build'i KIRMAZ, atlanır.
  const sources = raw.filter((s) => {
    const ok =
      s &&
      typeof s.insurer === 'string' &&
      typeof s.insurerSlug === 'string' &&
      typeof s.url === 'string' &&
      typeof s.parse === 'function' &&
      (s.defaultCategory === undefined ||
        s.defaultCategory === 'bes' ||
        s.defaultCategory === 'hayat')
    if (!ok) console.warn(`  ⚠ geçersiz kaynak atlandı: ${s?.insurer ?? '(adsız)'}`)
    return ok
  })
  return { sources, usingExample: false }
}

/**
 * Tek kaynağı tarar. `scanned` yalnız liste alınıp parse GEÇERLİ bir dizi
 * döndürdüyse true (parse hatası/dizi-dışı çıktı "tarandı" sayılmaz).
 */
async function scrapeSource(source, seenUrls, enrichFailures) {
  const stat = {
    // Banka-partner kanalları tabloda kendi etiketiyle görünür (ör. "AgeSA ← Akbank").
    insurer: source.label ?? source.insurer,
    url: source.url,
    listOk: false,
    candidates: 0,
    kept: 0,
    dropped: 0,
    enrichFailures: 0,
  }
  const fail = (msg) => {
    console.log(msg)
    return { stat: { ...stat, error: msg }, fulls: [], scanned: false }
  }
  process.stdout.write(`→ ${stat.insurer} ... `)
  let html
  try {
    html = source.needsBrowser
      ? await renderHtml(source.url)
      : await fetchHtml(source.url, source.accept)
  } catch (err) {
    return fail(`liste alınamadı: ${errMsg(err)}`)
  }
  stat.listOk = true
  let raw
  try {
    raw = (await source.parse(html, source)) ?? []
  } catch (err) {
    return fail(`parse hatası: ${errMsg(err)}`)
  }
  if (!Array.isArray(raw)) return fail('parse dizi döndürmedi — kaynak atlandı')
  stat.candidates = raw.length
  const fulls = toFullRecords(await classifyCandidates(raw, source), source, seenUrls, stat)
  console.log(`${fulls.length} kampanya${stat.dropped ? ` (${stat.dropped} elendi)` : ''}`)
  if (NO_ENRICH) return { stat, fulls: markEnrichSkipped(fulls), scanned: true }
  const enriched = fulls.length ? await enrichAll(fulls, source, stat, enrichFailures) : fulls
  return { stat, fulls: enriched, scanned: true }
}

// Sınıflandırılmış adaylar → tam kayıt (URL tekilleme + 'diger' elemesi; sayaçlar `stat`ta).
function toFullRecords(classified, source, seenUrls, stat) {
  const fulls = []
  for (const item of classified) {
    if (!item?.title || !item?.sourceUrl) continue
    const key = sourceUrlKey(item.sourceUrl)
    if (seenUrls.has(key)) continue
    const full = toFull(item, source)
    if (!full) {
      stat.dropped++
      continue
    }
    seenUrls.add(key)
    fulls.push(full)
  }
  stat.kept = fulls.length
  return fulls
}

/**
 * --no-enrich: detay adımı bilerek atlanan kayıtlar işaretlenir → carryForward
 * önceki yayındaki aynı kampanyanın alanlarını taşır. Eskiden işaret yoktu;
 * hiçbir kayıt fayda bilgisi taşımadığından isPublishable hepsini eliyor ve
 * `fetch:campaigns:fast` HİÇBİR koşuda yazamıyordu. Önceki yayında karşılığı
 * olmayan YENİ kampanya yine yayınlanmaz (ham başlık kartı yok) — tam koşu gerekir.
 * Saf: yeni kayıtlar döndürür.
 */
export const markEnrichSkipped = (list) => list.map((c) => ({ ...c, __enrichSkipped: true }))

async function scrapeAll(sources) {
  const collected = []
  const seenUrls = new Set()
  const sourceStats = [] // koşu sonu özet tablosu — kaynak-başına sayaçlar
  const enrichFailures = [] // sessizce yutulmayan detay/PDF hataları
  let scanned = 0
  for (const source of sources) {
    const r = await scrapeSource(source, seenUrls, enrichFailures)
    sourceStats.push(r.stat)
    if (r.scanned) scanned++
    collected.push(...r.fulls)
  }
  return { collected, sourceStats, enrichFailures, scanned }
}

// Zenginleştirme SONRASI eleme: detayı (ödül/özet/aksiyon) açıkça HAYAT-DIŞI
// (sağlık/kasko…) ya da PERAKENDE olan kampanya 'diger' sayılıp elenir. Marka/
// ayrıcalık kampanyaları bilerek dâhildir. AI'nın `product` alanı BİLEREK hariç:
// yanlış doldurulduğunda sahte bir hayat sinyali açık hayat-dışı elemesini
// iptal ediyordu.
export function keepAfterEnrich(c) {
  if (c.__perk || c.category === 'marka' || c.type === 'sadakat') return true
  const text = `${c.title} ${c.reward || ''} ${c.summary || ''} ${c.action || ''}`
  return classify(text, c.id, c.category) !== 'diger'
}

// Anlamsal ikinci geçiş — FARKLI sözcüklü AYNI kampanya. LLM yoksa ya da hata
// verirse atlanır (regresyon yok, koşu düşmez).
async function semanticDedupe(list) {
  if (!llmEnabled()) return list
  const clusters = blockCandidates(list)
  if (!clusters.length) return list
  try {
    const sem = applySemanticMerge(list, await sameCampaignBatch(clusters))
    if (sem.removed)
      console.log(`(${sem.removed} farklı-sözcüklü yinelenen kampanya LLM ile birleştirildi)`)
    return sem.list
  } catch (err) {
    console.warn(`  ⚠ anlamsal dedupe atlandı: ${errMsg(err)}`)
    return list
  }
}

// Kararlı çıktı sıralaması — locale'den bağımsız; koşudan koşuya aynı sıra.
function byStableKey(a, b) {
  if (a.insurerSlug !== b.insurerSlug) return a.insurerSlug < b.insurerSlug ? -1 : 1
  if (a.id !== b.id) return a.id < b.id ? -1 : 1
  return 0
}

// Yayın sözleşmesi: sourceUrl http(s) zorunlu — ele geçirilmiş kaynak/LLM çıktısı
// üzerinden `javascript:` benzeri bir şema karta sızamasın.
// Fayda bilgisi (ödül/özet/metrik/bitiş) HİÇ olmayan kart da yayınlanmaz —
// başlıktan başka bir şey söylemeyen, süresiz "Güncel" kart gürültüdür.
export function isPublishable(c) {
  return Boolean(
    c.id &&
      c.title &&
      (c.reward || c.summary || c.metric || c.endDate) &&
      typeof c.sourceUrl === 'string' &&
      /^https?:\/\//i.test(c.sourceUrl) &&
      (c.category === 'bes' || c.category === 'hayat' || c.category === 'marka'),
  )
}

/** Eleme → dedupe → taşıma → id → süre ayrımı → yayın denetimi. */
export async function postProcess(collected, prev, today) {
  const refined = collected.map(sanitizeRecord).filter(keepAfterEnrich)
  const postDropped = collected.length - refined.length
  if (postDropped)
    console.log(`(${postDropped} kampanya zenginleştirme sonrası hayat-dışı/perakende elendi)`)

  const { list: titleDeduped, removed } = dedupeCampaigns(refined)
  if (removed) console.log(`(${removed} yinelenen kampanya birleştirildi)`)
  const unique = canonicalizeFamily(
    await semanticDedupe(titleDeduped),
    Object.fromEntries(TRACKED_INSURERS.map((i) => [i.slug, i.name])),
  )
  const { list: carried, carried: carriedCount } = carryForward(unique, prev, today)
  if (carriedCount)
    console.log(`(${carriedCount} kampanyanın eksik alanı önceki yayından taşındı)`)
  const withIds = assignIds(dropRepeatedSummaries(carried))

  // Bitiş tarihi GEÇMİŞ olanlar yayından çıkar ama ATILMAZ — arşive taşınır.
  const ongoing = withIds.filter((c) => !c.endDate || c.endDate >= today)
  const expiredNow = withIds.filter((c) => c.endDate && c.endDate < today)
  if (expiredNow.length)
    console.log(`(${expiredNow.length} süresi dolmuş kampanya arşive taşındı)`)
  const publishable = ongoing.filter((c) => {
    if (isPublishable(c)) return true
    console.warn(`  ⚠ geçersiz kayıt elendi: ${c.id || c.title || '?'} (${c.sourceUrl || 'url yok'})`)
    return false
  })
  const valid = publishable.filter((c) => {
    const issues = campaignIssues(c)
    if (!issues.length) return true
    console.warn(`⚠ sözleşme ihlali elendi: ${c.id} (${issues.join(', ')})`)
    return false
  })
  return { final: [...valid].sort(byStableKey), expiredNow }
}

function countBy(list, key) {
  const m = new Map()
  for (const c of list ?? []) m.set(c[key], (m.get(c[key]) || 0) + 1)
  return m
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
    for (const f of enrichFailures.slice(0, 3)) console.log(`   - ${f.insurer}: ${f.reason} (${f.url})`)
    if (enrichFailures.length > 3) console.log(`   … ve ${enrichFailures.length - 3} hata daha`)
  }
  const newCounts = countBy(finalList, 'insurer')
  for (const [insurer, n] of countBy(prev?.campaigns, 'insurer')) {
    if (!newCounts.has(insurer)) {
      console.warn(
        `  ⚠ ${insurer}: önceki yayında ${n} kampanya vardı, bu koşuda 0 — ` +
          'parser/sınıflandırma çürümesi olabilir.',
      )
    }
  }
  // Sözleşme: her insurerSlug kayıt defterinde (TRACKED_INSURERS) olmalı.
  const orphans = unregisteredSlugs(finalList, TRACKED_INSURERS.map((i) => i.slug))
  if (orphans.length) {
    console.warn(
      `  ⚠ kayıt defterinde OLMAYAN insurerSlug: ${orphans.join(', ')} — ` +
        'src/data/insurers.js TRACKED_INSURERS ile eşleştir.',
    )
  }
  // Kısmi çürüme: kampanya sayısı iyi olsa da AI alanları boşalmışsa uyar.
  for (const msg of enrichmentWarnings(finalList, prev)) console.warn(`  ⚠ ${msg}`)
}

function printLlmSummary() {
  const st = llmStats()
  if (!st.calls) return
  const dead = st.dead ? ' · ANAHTAR REDDEDİLDİ (kalan kayıtlar sezgisel)' : ''
  const n = ungroundedCount()
  const ungrounded = n ? ` · kaynakta geçmeyen sayı taşıyan ${n} AI alanı düşürüldü` : ''
  console.log(`  LLM: ${st.calls} çağrı · ${st.ok} başarılı · ${st.failed} başarısız${dead}${ungrounded}`)
}

async function safeOverview(list, facts) {
  if (!llmEnabled() || !list.length) return null
  process.stdout.write('→ Genel özet üretiliyor... ')
  try {
    const overview = await summarizeOverview(list, facts)
    console.log(overview ? 'tamam' : 'atlandı')
    return overview || null
  } catch (err) {
    console.log(`atlandı (${errMsg(err)})`)
    return null
  }
}

// Tazelik: dosya mtime'ı değil (git checkout onu sıfırlar) payload generatedAt'i.
function isFresh(prev) {
  const t = Date.parse(prev?.generatedAt ?? '')
  return !Number.isNaN(t) && Date.now() - t < MAX_AGE_MS
}

// Çalıştırılabilir kaynaklar; örnek yapılandırma / boş liste → null (veri üretilmez).
async function runnableSources() {
  const { sources, usingExample } = await loadSources()
  if (usingExample) {
    // Örnek yapılandırmada parse yoktur; veri ÜRETİLMEZ, mevcut dosya ezilmez.
    console.log(
      '\n⚠  scripts/sources.js yok — örnek yapılandırma. Veri üretilmedi;\n' +
        '   scripts/sources.example.js dosyasını sources.js olarak kopyalayıp parser yazın.\n',
    )
    return null
  }
  if (!sources.length) {
    console.log('Kaynak tanımlı değil. Çıkılıyor.')
    return null
  }
  console.log(
    llmEnabled()
      ? `LLM zenginleştirme: açık (model: ${llmModel()})`
      : 'LLM zenginleştirme: kapalı (anahtar yok ya da --no-llm) — sezgisel mod',
  )
  if (NO_ENRICH) {
    console.log('--no-enrich: yalnız önceki yayında karşılığı olan kampanyalar (alanları taşınarak) yayınlanır')
  }
  return sources
}

// Eleme/dedupe/taşıma → firstSeen damgası → yapısal özet + koşu özeti tablosu.
async function assembleRun(scan, prev, today, firstSeen, totalSources) {
  const { final, expiredNow } = await postProcess(scan.collected, prev, today)
  const { registry, list: stamped } = stampFirstSeen(firstSeen.registry, final, today, {
    isCold: firstSeen.isCold,
    pruneDays: FIRST_SEEN_PRUNE_DAYS,
  })
  if (firstSeen.isCold)
    console.log('(firstSeen kaydı ilk kez oluşturuluyor — tarihliler startDate ile tohumlandı)')
  // Yapısal bilgiler (JS — kesin); taranan şirket sayısı ve toplam kaynak dahil.
  const overviewFacts = {
    ...computeOverviewFacts(stamped, today),
    scannedCompanies: scan.scanned,
    totalSources,
  }
  printRunSummary(scan.sourceStats, scan.enrichFailures, stamped, prev)
  printLlmSummary()
  return { stamped, expiredNow, registry, overviewFacts }
}

// Sağlık kapısı: şüpheli koşu VEYA nitelik/sayı düşüşü mevcut iyi veriyi EZMEZ.
// @returns {boolean} true → yazma
function healthGateBlocks({ publishableCount, scanned, totalSources, prev, today }) {
  const { block, reason } = evaluateHealthGate({
    publishableCount,
    scanned,
    totalSources,
    minScannedRatio: MIN_SCANNED_RATIO,
    // Anahtarın VARLIĞI değil, çağrıların gerçekten başarılı olması ölçülür
    // (ölü/kredisi bitmiş anahtar "LLM açık" sayılıp boş veri yayınlamasın).
    llmOn: llmHealthy(),
    prevEnriched: payloadIsEnriched(prev),
    allowDowngrade: ALLOW_DOWNGRADE,
    prevLiveCount: liveCountOf(prev, today),
    allowDrop: ALLOW_DROP,
  })
  if (!block) return false
  console.warn(
    `\n⚠ Sağlık kapısı: ${reason} — dosya yazılmadı, önceki veri korunuyor.` +
      (STRICT ? '' : ' (CI/cron için --strict hata koduyla çıkar.)') +
      '\n',
  )
  if (STRICT) process.exitCode = 1
  return true
}

/** Yayın payload'ı (saf). `pendingArchive`: bitişi gelmeden kaybolan kayıtlar —
 *  ön uç kullanmaz; bitişleri geçince bir sonraki koşuda `archived`e taşınır. */
export function buildPayload({ stamped, expiredNow, prev, today, overview, overviewFacts }) {
  const { archived, pending } = buildArchive({
    prev,
    expiredNow,
    live: stamped,
    today,
    keepDays: ARCHIVE_KEEP_DAYS,
  })
  const campaigns = toPublic(stamped)
  return {
    generatedAt: new Date().toISOString(),
    count: campaigns.length,
    enriched: campaigns.filter((c) => c.startDate || c.summary).length,
    overview,
    overviewFacts,
    campaigns,
    // Süresi dolanlar (son ARCHIVE_KEEP_DAYS gün) — arşiv defteri.
    archived: [...archived].sort(byStableKey),
    pendingArchive: [...pending].sort(byStableKey),
  }
}

/**
 * Çıktıları yazar: ÖNCE firstSeen kaydı, SONRA payload. İkinci yazım düşerse
 * (Ctrl+C, Windows EBUSY) kayıt payload'ın ÖNÜNDE kalır — zararsız; tersinde
 * payload'daki firstSeen kayıtta olmadığından ertesi koşu tarihi kaydırıyordu.
 */
export async function writeRunFiles(
  { payload, registry },
  { write = writeJsonAtomic, out = OUT, firstSeenPath = FIRST_SEEN } = {},
) {
  await write(firstSeenPath, registry, { indent: 1 })
  await write(out, payload, { indent: 2 })
}

async function recordSourceHealth(stats, healthPath, write) {
  const previous = await readJsonOr(healthPath, null).catch((err) => {
    console.warn(`  ⚠ kaynak sağlık kaydı okunamadı: ${errMsg(err)}`)
    return null
  })
  const ledger = updateSourceHealth(previous, stats, new Date().toISOString())
  try {
    await write(healthPath, ledger, { indent: 2 })
  } catch (err) {
    console.warn(`  ⚠ kaynak sağlık kaydı yazılamadı: ${errMsg(err)}`)
  }
  for (const { name, consecutiveFailures, lastOkAt, lastError } of staleSources(ledger)) {
    console.warn(`  ⚠ ${name}: ${consecutiveFailures} koşudur başarısız (son başarı: ${lastOkAt ?? 'hiç'}) — ${lastError}`)
  }
}

/**
 * Koşunun ana akışı. Varsayılanlar gerçek yollar/G/Ç'dir; testler `out`,
 * `firstSeenPath`, `healthPath`, `scan` ve `write`'ı enjekte eder.
 */
export async function main({
  out = OUT,
  firstSeenPath = FIRST_SEEN,
  healthPath = resolve(ROOT, 'src/data/source-health.json'),
  scan: scanSources = scrapeAll,
  write = writeJsonAtomic,
} = {}) {
  // Bozuk/geçersiz önceki yayın burada FIRLATIR → hiçbir şey taranmadan/yazılmadan
  // biter (soğuk başlangıç sanılıp kapılar, taşıma ve arşiv sessizce sıfırlanmasın).
  const prev = await loadPrevPayload(out)
  if (!FORCE && isFresh(prev)) {
    const mins = Math.round((Date.now() - Date.parse(prev.generatedAt)) / 60000)
    console.log(`Veri taze (${mins} dk). Atlandı — yenilemek için --force.`)
    return
  }
  const sources = await runnableSources()
  if (!sources) return
  // "Bugün" TÜRKİYE takvim günüdür (UTC değil).
  const today = trDateString()
  // Bozuk firstSeen kaydı burada fırlatır → koşu hiçbir şey yazmadan biter.
  const firstSeen = await loadFirstSeen(firstSeenPath)
  const scan = await scanSources(sources)
  await recordSourceHealth(scan.sourceStats, healthPath, write)
  await closeBrowser()
  if (!scan.collected.length) {
    console.log('\nKampanya bulunamadı. Dosya yazılmadı (önceki veri korunur).\n')
    if (STRICT) process.exitCode = 1
    return
  }
  const run = await assembleRun(scan, prev, today, firstSeen, sources.length)
  const gate = { publishableCount: run.stamped.length, scanned: scan.scanned, totalSources: sources.length }
  if (healthGateBlocks({ ...gate, prev, today })) return
  const overview = await safeOverview(run.stamped, run.overviewFacts)
  const payload = buildPayload({ ...run, prev, today, overview })
  const { fatal } = payloadIssues(payload)
  if (fatal.length) {
    for (const issue of fatal) console.warn(`⚠ sözleşme ihlali: ${issue}`)
    if (STRICT) process.exitCode = 1
    return
  }
  await writeRunFiles({ payload, registry: run.registry }, { write, out, firstSeenPath })
  console.log(
    `\n✓ ${payload.count} kampanya (${payload.enriched} zenginleştirildi, arşiv ${payload.archived.length}` +
      `, bekleyen ${payload.pendingArchive.length}) → src/data/campaigns.generated.json\n`,
  )
}

// Yalnız doğrudan çalıştırıldığında koş — testler modülü yan etkisiz import eder.
// Gerçek yollar (realpath) kıyaslanır: junction/symlink üzerinden çağrı ana akışı
// SESSİZCE atlamasın. Aynı adlı betik tanınmazsa bunu YÜKSEK SESLE söyle.
const SELF = fileURLToPath(import.meta.url)
if (isEntryModule(process.argv[1], import.meta.url)) {
  main()
    .catch((err) => {
      // prebuild'i kırmamak için: hata olsa da build sürsün (--strict hariç).
      console.error('Uyarı:', errMsg(err))
      if (STRICT) process.exitCode = 1
    })
    .finally(async () => {
      try {
        await closeBrowser()
      } catch (err) {
        console.warn(`  (tarayıcı kapatılamadı: ${errMsg(err)})`)
      }
    })
} else if (process.argv[1] && basename(process.argv[1]) === basename(SELF)) {
  console.warn(
    `⚠ ${basename(SELF)} giriş noktası olarak tanınamadı (argv: ${process.argv[1]} ≠ ${SELF}) — ` +
      'main() ÇALIŞTIRILMADI, veri yenilenmedi.',
  )
  if (STRICT) process.exitCode = 1
}
