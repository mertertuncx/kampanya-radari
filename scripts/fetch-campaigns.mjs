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
 * Önbellek: dosya 6 saatten yeniyse atlanır (prebuild'i hızlı tutmak için).
 *
 * Siteleri çekerken robots.txt ve kullanım koşullarına uyun (sıralı + beklemeli).
 */
import { writeFile } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { parseDateRange, pickSummary, pickMetric, bodyText } from './extract.mjs'
import {
  loadEnv,
  disableLLM,
  llmEnabled,
  llmModel,
  classifyBatch,
  analyzeCampaign,
  summarizeOverview,
} from './llm.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT = resolve(ROOT, 'src/data/campaigns.generated.json')

// .env'i (OPENROUTER_API_KEY, OPENROUTER_MODEL) erken yükle.
loadEnv(ROOT)

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0 Safari/537.36 KampanyaRadari/0.1'
const TIMEOUT_MS = 20_000
const DELAY_MS = 700
const MAX_AGE_MS = 6 * 60 * 60 * 1000

const argv = process.argv.slice(2)
const FORCE = argv.includes('--force') || process.env.FETCH_FORCE === '1'
const NO_ENRICH = argv.includes('--no-enrich') || process.env.FETCH_NO_ENRICH === '1'
const NO_LLM = argv.includes('--no-llm') || process.env.FETCH_NO_LLM === '1'
if (NO_LLM) disableLLM()

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const slugify = (s) =>
  (s || '')
    .toLowerCase()
    .replace(/[çÇ]/g, 'c').replace(/[ğĞ]/g, 'g').replace(/[ıİ]/g, 'i')
    .replace(/[öÖ]/g, 'o').replace(/[şŞ]/g, 's').replace(/[üÜ]/g, 'u')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 60)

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

async function fetchHtml(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      headers: {
        'user-agent': UA,
        accept: 'text/html,application/xhtml+xml',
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
    const buf = Buffer.from(await res.arrayBuffer())
    const parser = new PDFParse({ data: buf })
    const out = await parser.getText()
    await parser.destroy?.()
    return (out?.text || '').replace(/\s+/g, ' ').trim() || null
  } catch {
    return null
  }
}

async function loadSources() {
  const local = resolve(__dirname, 'sources.js')
  const example = resolve(__dirname, 'sources.example.js')
  const file = existsSync(local) ? local : example
  const mod = await import(pathToFileURL(file).href)
  return {
    sources: mod.sources ?? mod.default ?? [],
    classify: mod.classify ?? (() => undefined),
    usingExample: file === example,
  }
}

function toFull(raw, source, usedIds) {
  const category = raw.category || source.defaultCategory || 'bes'
  if (category === 'diger') return null

  let host = source.insurerSlug
  try {
    host = new URL(raw.sourceUrl).hostname.replace(/^www\./, '')
  } catch {
    /* mutlak değilse şirket adı kalsın */
  }
  const base = `${source.insurerSlug}-${slugify(raw.title)}`
  let id = base
  let n = 2
  while (usedIds.has(id)) id = `${base}-${n++}`
  usedIds.add(id)

  return {
    id,
    insurer: source.insurer,
    insurerSlug: source.insurerSlug,
    category,
    title: raw.title,
    sourceUrl: raw.sourceUrl,
    sourceName: host,
    fetchedAt: new Date().toISOString(),
    // Liste sayfasından gelen zengin metin (ör. Garanti akordeon içeriği) —
    // ince PDF/detayda zenginleştirme için kullanılır, çıktıdan ayıklanır.
    detailText: raw.detailText,
  }
}

// LLM açıksa detay metnini tam analiz eder: ad/ürün/ödül/aksiyon/özet/metrik/tarih.
// AI'nın ürettiği zengin alanları (name/product/reward/action/summary) yazar;
// tarih/metrik için regex bulgusu önceliklidir, boşsa AI doldurur. Uydurmaz.
async function llmAnalyze(c, source, text) {
  if (!llmEnabled() || !text) return
  const ai = await analyzeCampaign({
    insurer: source.insurer,
    title: c.title,
    category: c.category,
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
}

// Detay sayfası/PDF'inden tarih + özet + metrik ekler, kategoriyi yeniler.
async function enrichDetail(c, source, classify) {
  try {
    const isPdf = /\.pdf(\?|$)/i.test(c.sourceUrl)
    if (isPdf) {
      // Liste akordeon metni (varsa) + PDF metni — ödül çoğu kez akordeonda yazılı.
      const pdf = await pdfText(c.sourceUrl)
      const text = [c.detailText, pdf].filter(Boolean).join('\n\n')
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
  } catch {
    /* detay alınamazsa liste düzeyi veriyle kal */
  }
  return c
}

// Genel özet için kesin (JS) sayıları hesaplar: firma/tür dağılımı, en çok
// kampanyalı firma, son 1 haftada başlayan ve önümüzdeki 1 haftada bitecek.
function computeOverviewFacts(list) {
  const today = new Date().toISOString().slice(0, 10)
  const shift = (days) => {
    const d = new Date(today + 'T00:00:00Z')
    d.setUTCDate(d.getUTCDate() + days)
    return d.toISOString().slice(0, 10)
  }
  const weekAgo = shift(-7)
  const weekAhead = shift(7)
  const counts = new Map()
  const typeCounts = {}
  for (const c of list) {
    counts.set(c.insurer, (counts.get(c.insurer) || 0) + 1)
    const t = c.type || 'diger'
    typeCounts[t] = (typeCounts[t] || 0) + 1
  }
  let topInsurer = null
  for (const [insurer, count] of counts) {
    if (!topInsurer || count > topInsurer.count) topInsurer = { insurer, count }
  }
  const startedThisWeek = list.filter(
    (c) => c.startDate && c.startDate >= weekAgo && c.startDate <= today,
  ).length
  const endingThisWeek = list.filter(
    (c) => c.endDate && c.endDate >= today && c.endDate <= weekAhead,
  ).length
  return {
    companies: counts.size,
    companyNames: [...counts.keys()],
    topInsurer,
    startedThisWeek,
    endingThisWeek,
    typeCounts,
  }
}

// — Yinelenen kampanyaların birleştirilmesi —
// Aynı kampanya bazen birden çok belge olarak yayımlanır (kampanya + "koşulları"
// + "legal metin" + "ek fayda metni" PDF'leri). URL'leri farklı olduğu için
// seenUrls bunları yakalayamaz; başlıktan türetilen normalleştirilmiş anahtarla
// (aynı şirket içinde) birleştiririz.
const KEY_STOP = new Set([
  'kampanya', 'kampanyasi', 'kampanyalari', 'kampanyalar', 'kampanyanin',
  'kosullari', 'kosul', 'kosullar', 'kosullarinin', 'kosulları',
  'cekilis', 'cekilisi', 'legal', 'metin', 'metni', 'metinleri',
  'ek', 'fayda', 'taahhutname', 'aydinlatma', 'sart', 'sartlar', 'sartlari',
  've', 'ile', 'tl',
  'ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz',
  'agustos', 'eylul', 'ekim', 'kasim', 'aralik',
])

// Başlığı, belge-türü/ay/sayı gürültüsünden arındırılmış bir anahtara indirger.
function normalizeTitleKey(title) {
  const tokens = slugify(title)
    .split('-')
    .filter((t) => t && !KEY_STOP.has(t) && !/^\d+$/.test(t))
  const key = tokens.join(' ').trim()
  // Tüm kelimeler elendiyse (anlamsız anahtar) tam slug'a düş — yanlış birleşmeyi önler.
  return key.length >= 3 ? key : slugify(title)
}

// Aynı platformu paylaşan ayrı tüzel şirketlerde BİREBİR aynı adlı kampanyalar
// tek kayıtta toplanır ve KANONİK (asıl ürün sahibi) şirkete atfedilir.
// Türkiye Sigorta (hayat-dışı), BES kampanyalarını Türkiye Hayat ve Emeklilik ile
// aynen yayımlıyor → kanonik: turkiye-hayat (TS kopyaları onunla birleşir).
const INSURER_FAMILY = { 'turkiye-sigorta': 'turkiye-hayat' }
const familyOf = (slug) => INSURER_FAMILY[slug] || slug
const isCanonicalInsurer = (slug) => !(slug in INSURER_FAMILY)

// Veri eksiksizliği skoru — yinelenenler arasında "en dolu" kaydı seçmek için.
function completenessScore(c) {
  let s = 0
  if (c.endDate) s += 3
  if (c.startDate) s += 1
  if (c.reward) s += Math.min(c.reward.length, 240) / 40
  if (c.summary) s += 1
  if (c.metric) s += 1
  if (c.product) s += 0.5
  if (c.action) s += 0.5
  if (c.name) s += 0.25
  return s
}

// Eksik alanları yedek kayıttan doldurur (çakışan içeriği EZMEZ); ödül ikisinde
// de varsa daha zengin (uzun) olanı, highlights'ı birleştirir.
function mergeInto(keep, drop) {
  for (const f of [
    'startDate', 'endDate', 'reward', 'summary',
    'metric', 'product', 'action', 'name', 'type',
  ]) {
    if (!keep[f] && drop[f]) keep[f] = drop[f]
  }
  if (keep.reward && drop.reward && drop.reward.length > keep.reward.length) {
    keep.reward = drop.reward
  }
  if (drop.highlights?.length) {
    keep.highlights = [...new Set([...(keep.highlights || []), ...drop.highlights])]
  }
  return keep
}

// Aynı şirket + normalleştirilmiş başlık anahtarına sahip kayıtları birleştirir.
function dedupeCampaigns(list) {
  const groups = new Map()
  for (const c of list) {
    // Aynı aile (kanonik şirket) + normalleştirilmiş başlık → tek grup.
    const key = `${familyOf(c.insurerSlug)}|${normalizeTitleKey(c.title)}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(c)
  }
  const out = []
  let removed = 0
  for (const group of groups.values()) {
    if (group.length === 1) {
      out.push(group[0])
      continue
    }
    group.sort((a, b) => {
      // Kanonik şirket önce gelsin — birleşmiş kayıt asıl ürün sahibine atfedilir.
      const ac = isCanonicalInsurer(a.insurerSlug) ? 1 : 0
      const bc = isCanonicalInsurer(b.insurerSlug) ? 1 : 0
      if (ac !== bc) return bc - ac
      return completenessScore(b) - completenessScore(a)
    })
    const [keep, ...rest] = group
    for (const d of rest) mergeInto(keep, d)
    removed += rest.length
    out.push(keep)
  }
  return { list: out, removed }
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

  const { sources, classify, usingExample } = await loadSources()
  if (usingExample) {
    console.log('\n⚠  scripts/sources.js yok — örnek yapılandırma kullanılıyor.\n')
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
  let scanned = 0 // listesi başarıyla taranan şirket sayısı (kampanya bulunsa da bulunmasa da)

  for (const source of sources) {
    process.stdout.write(`→ ${source.insurer} ... `)
    let html
    try {
      html = source.needsBrowser
        ? await renderHtml(source.url)
        : await fetchHtml(source.url)
    } catch (err) {
      console.log(`liste alınamadı: ${err.message}`)
      continue
    }
    scanned++ // sayfa yüklendi → bu şirket tarandı (parse sonucu 0 olsa bile)

    let raw
    try {
      raw = (await source.parse?.(html, source)) ?? []
    } catch (err) {
      console.log(`parse hatası: ${err.message}`)
      continue
    }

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
    console.log(`${fulls.length} kampanya${dropped ? ` (${dropped} elendi)` : ''}`)

    if (!NO_ENRICH && fulls.length) {
      process.stdout.write('   zenginleştiriliyor: ')
      for (const c of fulls) {
        await enrichDetail(c, source, classify)
        process.stdout.write(c.startDate || c.summary ? '•' : '·')
        await sleep(DELAY_MS)
      }
      process.stdout.write('\n')
    }
    collected.push(...fulls)
  }

  if (_browser) await _browser.close()

  if (!collected.length) {
    console.log('\nKampanya bulunamadı. Dosya yazılmadı.\n')
    return
  }

  // Zenginleştirme SONRASI eleme: belirsiz başlık recall için tutulur, ama
  // detayında (ödül/özet/ürün) açıkça HAYAT-DIŞI (sağlık/kasko/konut…) veya
  // PERAKENDE çıkan kampanyalar 'diger' sayılıp elenir. Ör. "Babalar Günü
  // Kampanyası" başlığı belirsizdir ama ödülü "tamamlayıcı sağlık" ise kapsam dışı.
  const refined = collected.filter((c) => {
    const text = `${c.title} ${c.reward || ''} ${c.summary || ''} ${c.product || ''}`
    return classify(text, c.id, c.category) !== 'diger'
  })
  const postDropped = collected.length - refined.length
  if (postDropped)
    console.log(`(${postDropped} kampanya zenginleştirme sonrası hayat-dışı/perakende elendi)`)

  // Aynı kampanyanın birden çok belgesini (koşullar/legal/ek-fayda) birleştir.
  const { list: unique, removed: dupes } = dedupeCampaigns(refined)
  if (dupes) console.log(`(${dupes} yinelenen kampanya birleştirildi)`)

  // Bitiş tarihi GEÇMİŞ olanları ele (tarihsizler "devam ediyor" sayılır).
  const today = new Date().toISOString().slice(0, 10)
  const ongoing = unique.filter((c) => !c.endDate || c.endDate >= today)
  const expired = unique.length - ongoing.length
  if (expired) console.log(`(${expired} süresi dolmuş kampanya elendi)`)

  const enriched = ongoing.filter((c) => c.startDate || c.summary).length

  // Yapısal bilgiler (JS — kesin) + AI ile tek paragraflık genel özet.
  const overviewFacts = computeOverviewFacts(ongoing)
  // Taranan şirket sayısı (kampanyası olmayan/elenen dahil) ve toplam kaynak.
  overviewFacts.scannedCompanies = scanned
  overviewFacts.totalSources = sources.length
  let overview = null
  if (llmEnabled() && ongoing.length) {
    process.stdout.write('→ Genel özet üretiliyor... ')
    overview = await summarizeOverview(ongoing, overviewFacts)
    console.log(overview ? 'tamam' : 'atlandı')
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    count: ongoing.length,
    enriched,
    overview,
    overviewFacts,
    // detailText iç kullanımlıktı (zenginleştirme) — çıktıdan ayıkla (omit).
    // eslint-disable-next-line no-unused-vars
    campaigns: ongoing.map(({ detailText, ...c }) => c),
  }
  await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  console.log(
    `\n✓ ${ongoing.length} kampanya (${enriched} zenginleştirildi) → src/data/campaigns.generated.json\n`,
  )
}

main()
  .catch((err) => {
    // prebuild'i kırmamak için: hata olsa da build sürsün.
    console.error('Uyarı:', err?.message || err)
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
