#!/usr/bin/env node
/**
 * TEFAS emeklilik (EMK) fonu getirileri derleme betiği (build-time). Faz 2.
 *
 * Tek POST çağrısı tüm EMK fonlarını (kod + unvan + 1y/3y/5y getiri) döndürür:
 *   POST https://www.tefas.gov.tr/api/funds/fonGetiriBazliBilgiGetir
 * `fonUnvan` kurucu/sigortacı adını içerir (ör. "AGESA EMEKLİLİK VE HAYAT A.Ş. …")
 * → matchCompanyToSlug ile TRACKED_INSURERS slug'ına eşlenir (eşleşmeyen slug:null,
 * şeffaf). Getiriler hazır yüzde — hesap yok.
 *   → src/data/funds.generated.json (data-as-code, repoda versiyonlanır)
 *
 * Bayraklar: --force (tazelik atlamasını yok say)  --strict (sağlık kapısında exit 1)
 * Sağlık kapısı: boş/şüpheli yanıt mevcut iyi veriyi ezmez (varsayılan exit 0).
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

const TEFAS_URL = 'https://www.tefas.gov.tr/api/funds/fonGetiriBazliBilgiGetir'
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0 Safari/537.36 KampanyaRadari/0.1'
const MAX_AGE_MS = 12 * 60 * 60 * 1000
const MIN_FUNDS = 50 // sağlık kapısı: EMK fonu sayısı en az bu kadar olmalı
const TIMEOUT_MS = 30_000

// donemGetiriXX bayrakları ZORUNLU — eksikse API "Sistem Hatası!!" + boş liste döner.
const REQUEST_BODY = {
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

/** Getiri yüzdesini 2 ondalığa yuvarlar; sayı değilse null. */
const pct = (v) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null

async function fetchTefas() {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(TEFAS_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'user-agent': UA,
        referer: 'https://www.tefas.gov.tr/',
      },
      body: JSON.stringify(REQUEST_BODY),
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = await res.json()
    return Array.isArray(json?.resultList) ? json.resultList : []
  } finally {
    clearTimeout(timer)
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

  process.stdout.write('→ TEFAS emeklilik fonu getirileri ... ')
  let list
  try {
    list = await fetchTefas()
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

  const funds = list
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
    // Kararlı çıktı sırası (koşudan koşuya aynı diff).
    .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))

  // byInsurer agregatı TÜM fonlardan (399) hesaplanır — tam ve doğru.
  const byInsurer = groupFundsByInsurer(funds)
  const matched = funds.filter((f) => f.slug).length

  // İstemciye yalnız gösterilebilir üst dilim paketlenir: FundPerformance her
  // dönem için top-8 gösterir → her dönemin (1y/3y/5y) ilk SHIP_TOP'unun birleşimi
  // yeterli. 399 fonun tamamını bundle'a gömmek israf (perf bütçesi).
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
    funds: shipped,
    byInsurer,
    source: { url: 'https://www.tefas.gov.tr', name: 'TEFAS — Takasbank' },
  }
  await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  console.log(
    `${funds.length} fon (${matched} sigortacıya eşleşti, ${Object.keys(byInsurer).length} firma) ` +
      '→ src/data/funds.generated.json',
  )
}

main().catch((err) => {
  console.error('Uyarı:', err?.message || err)
  if (STRICT) process.exitCode = 1
})
