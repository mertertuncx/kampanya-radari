#!/usr/bin/env node
/**
 * TEFAS emeklilik (EMK) fonu verisi derleme betiği (build-time). Faz 2.
 *
 * 1) fonGetiriBazliBilgiGetir (TOPLU): tüm EMK fonları + 1y/3y/5y getiri.
 * 2) fonBilgiGetir (FON-BAŞINA, concurrency havuzu): her fonun büyüklüğü
 *    (portBuyukluk), yatırımcı sayısı (yatirimciSayi), pazar payı (pazarPayi),
 *    kategori (fonKategori).
 * 3) `fonUnvan`'dan sigortacı eşleme (matchCompanyToSlug) → ŞİRKET-BAŞINA
 *    fon büyüklüğü + yatırımcı + pazar payı + getiri agregatı (byInsurer).
 *    → src/data/funds.generated.json (data-as-code).
 *
 * Not: fon büyüklüğü toplamı şirket-bazında DOĞRUDUR; yatırımcı sayısı fon-bazlı
 * toplamdır (bir kişi birden çok fonda olabilir → benzersiz katılımcının ÜSTÜnde).
 * Benzersiz katılımcı için EGM otoriterdir [[official-data-sources]].
 *
 * Bayraklar: --force  --strict (sağlık kapısında exit 1)
 * Resmî/kamusal veri; bilgilendirme amaçlıdır, yatırım tavsiyesi değildir.
 */
import { writeFile } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import {
  matchCompanyToSlug,
  groupFundsByInsurer,
  sortFundsByReturn,
} from '../src/lib/official.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT = resolve(ROOT, 'src/data/funds.generated.json')

const API = 'https://www.tefas.gov.tr/api/funds'
const RETURNS_URL = `${API}/fonGetiriBazliBilgiGetir`
const DETAIL_URL = `${API}/fonBilgiGetir`
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0 Safari/537.36 KampanyaRadari/0.1'
const MAX_AGE_MS = 12 * 60 * 60 * 1000
const MIN_FUNDS = 50
const TIMEOUT_MS = 30_000
const DETAIL_TIMEOUT_MS = 15_000
const CONCURRENCY = 8 // fonBilgiGetir paralel çağrı havuzu (kibar)

// donemGetiriXX bayrakları ZORUNLU — eksikse API "Sistem Hatası!!" + boş liste.
const RETURNS_BODY = {
  fonTipi: 'EMK',
  dil: 'TR',
  calismaTipi: 2,
  donemGetiri1a: '1',
  donemGetiri3a: '1',
  donemGetiri6a: '1',
  donemGetiriyb: '1',
  donemGetiri1y: '1',
  donemGetiri3y: '1',
  donemGetiri5y: '1',
}

const argv = process.argv.slice(2)
const FORCE = argv.includes('--force') || process.env.FETCH_FORCE === '1'
const STRICT = argv.includes('--strict') || process.env.FETCH_STRICT === '1'

const pct = (v) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null
const numOr = (v) =>
  typeof v === 'number' && Number.isFinite(v) ? v : null

async function postJson(url, body, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'user-agent': UA,
        referer: 'https://www.tefas.gov.tr/',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = await res.json()
    return Array.isArray(json?.resultList) ? json.resultList : []
  } finally {
    clearTimeout(timer)
  }
}

/** Sınırlı eşzamanlı havuz: items üzerinde fn'i en çok `limit` paralel çalıştırır. */
async function mapPool(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

/** Tek fonun büyüklük/yatırımcı/pazar-payı/kategori bilgisi (hata → null alanlar). */
async function fetchDetail(code) {
  try {
    const list = await postJson(DETAIL_URL, { fonKodu: code, dil: 'TR' }, DETAIL_TIMEOUT_MS)
    const r = list[0]
    if (!r) return null
    return {
      fundSize: numOr(r.portBuyukluk),
      investors: numOr(r.yatirimciSayi),
      category: r.fonKategori || null,
    }
  } catch {
    return null
  }
}

async function main() {
  if (!FORCE && existsSync(OUT)) {
    const ageMs = Date.now() - statSync(OUT).mtimeMs
    if (ageMs < MAX_AGE_MS) {
      console.log(
        `Fon verisi taze (${Math.round(ageMs / 60000)} dk). Atlandı — yenilemek için --force.`,
      )
      return
    }
  }

  // 1) Toplu getiri listesi
  process.stdout.write('→ TEFAS EMK fon listesi + getiriler ... ')
  let list
  try {
    list = await postJson(RETURNS_URL, RETURNS_BODY, TIMEOUT_MS)
  } catch (err) {
    console.log(`alınamadı: ${err?.message || err}`)
    console.warn('\n⚠ Sağlık kapısı: TEFAS yanıtı yok — dosya yazılmadı, önceki veri korunuyor.\n')
    if (STRICT) process.exitCode = 1
    return
  }
  if (list.length < MIN_FUNDS) {
    console.log(`yalnız ${list.length} fon döndü (eşik ${MIN_FUNDS})`)
    console.warn('\n⚠ Sağlık kapısı: şüpheli yanıt — dosya yazılmadı, önceki veri korunuyor.\n')
    if (STRICT) process.exitCode = 1
    return
  }
  console.log(`${list.length} fon`)

  const base = list
    .filter((f) => f?.fonKodu)
    .map((f) => ({
      code: f.fonKodu,
      name: f.fonUnvan || f.fonKodu,
      category: f.fonTurAciklama || null,
      risk: f.riskDegeri ?? null,
      slug: matchCompanyToSlug(f.fonUnvan || '', TRACKED_INSURERS),
      r1y: pct(f.getiri1y),
      r3y: pct(f.getiri3y),
      r5y: pct(f.getiri5y),
    }))

  // 2) Fon-başına büyüklük/yatırımcı (concurrency havuzu)
  process.stdout.write(`→ Fon büyüklüğü + yatırımcı (${base.length} fon) ... `)
  let done = 0
  const details = await mapPool(base, CONCURRENCY, async (f) => {
    const d = await fetchDetail(f.code)
    done++
    if (done % 80 === 0) process.stdout.write('·')
    return d
  })
  const funds = base.map((f, i) => ({
    ...f,
    category: details[i]?.category || f.category,
    fundSize: details[i]?.fundSize ?? null,
    investors: details[i]?.investors ?? null,
  }))
  const withSize = funds.filter((f) => typeof f.fundSize === 'number').length
  console.log(` ${withSize}/${funds.length} büyüklük alındı`)

  // Kararlı sıralama (deterministik diff)
  funds.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))

  // 3) Şirket-başına agregat (fon büyüklüğü/yatırımcı/pazar payı/getiri)
  const byInsurer = groupFundsByInsurer(funds)
  const matched = funds.filter((f) => f.slug).length
  // Sektör çapraz-kontrol toplamları (TEFAS) — EGM ile kıyas için.
  const totalFundSize = funds.reduce((s, f) => s + (f.fundSize || 0), 0)
  const totalInvestors = funds.reduce((s, f) => s + (f.investors || 0), 0)

  // İstemciye yalnız gösterilebilir üst dilim paketlenir: FundPerformance her
  // dönem için top-8; CompanyBreakdown byInsurer'dan beslenir (tam, küçük).
  const SHIP_TOP = 18
  const keep = new Set()
  for (const p of ['r1y', 'r3y', 'r5y']) {
    for (const f of sortFundsByReturn(funds, p).slice(0, SHIP_TOP)) keep.add(f.code)
  }
  const shipped = funds.filter((f) => keep.has(f.code))

  const payload = {
    generatedAt: new Date().toISOString(),
    asOf: new Date().toISOString().slice(0, 10),
    count: funds.length,
    shippedCount: shipped.length,
    matched,
    totals: { fundSize: totalFundSize, investors: totalInvestors },
    funds: shipped,
    byInsurer,
    source: { url: 'https://www.tefas.gov.tr', name: 'TEFAS — Takasbank' },
  }
  await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  console.log(
    `\n✓ ${funds.length} fon · ${Object.keys(byInsurer).length} firma · ` +
      `toplam büyüklük ₺${(totalFundSize / 1e12).toFixed(2)}T → src/data/funds.generated.json\n`,
  )
}

main().catch((err) => {
  console.error('Uyarı:', err?.message || err)
  if (STRICT) process.exitCode = 1
})
