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
 *            --allow-partial (detay çağrılarının çoğu başarısızken ya da fonların
 *            %30'undan fazlası önceki yayından taşınacakken yine de yaz)
 * Resmî/kamusal veri; bilgilendirme amaçlıdır, yatırım tavsiyesi değildir.
 */
import { rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { matchCompanyToSlug } from '../src/lib/official.js'
import { trDateString } from '../src/lib/tr-date.js'
import { buildRows, buildFundPayloads, fundsPublishBlock } from './funds-merge.mjs'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import { getEgmToken, getEgmReport } from './egm-rpc.mjs'
import { parseEgmFundMeta, parseEgmFundFigk } from './official-parse.mjs'
import { mapPool, readJsonOr } from './core.mjs'

// EGM fon-bazlı rapor GUID'leri (kurucu/portföy/faiz/segment + gider oranı).
const EGM_FUND_META = '0f1e5d35-f589-496c-86e3-0f1f4166db43' // EGM-05-012
const EGM_FUND_FIGK = '72c64022-cfcd-40ac-af45-b417dbe0293e' // EGM-05-001

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT = resolve(ROOT, 'src/data/funds.generated.json')
// Tam fon tablosu (399 fon, tüm alanlar) — yalnız lazy "Tüm veri tablosu"
// bileşeni okur (ana bundle'a girmez).
const OUT_TABLE = resolve(ROOT, 'src/data/funds-table.generated.json')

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
// Detay çağrılarının bu oranından fazlası başarısızsa yayın şüphelidir.
const MAX_DETAIL_FAIL_RATIO = 0.3
const SOURCE = { url: 'https://www.tefas.gov.tr', name: 'TEFAS — Takasbank' }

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
const ALLOW_PARTIAL = argv.includes('--allow-partial') || process.env.FETCH_ALLOW_PARTIAL === '1'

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


/**
 * Tek fonun büyüklük/yatırımcı/kategori bilgisi. Hata YUTULMAZ: `{ error }`
 * döner, çağıran oranı sayar (sağlık kapısı) — eskiden sessiz null'dı.
 */
async function fetchDetail(code) {
  try {
    const list = await postJson(DETAIL_URL, { fonKodu: code, dil: 'TR' }, DETAIL_TIMEOUT_MS)
    const r = list[0]
    if (!r) return { error: 'boş yanıt' }
    return {
      fundSize: numOr(r.portBuyukluk),
      investors: numOr(r.yatirimciSayi),
      category: r.fonKategori || null,
    }
  } catch (err) {
    return { error: err?.message || String(err) }
  }
}

const toBase = (f) => ({
  code: f.fonKodu,
  name: f.fonUnvan || f.fonKodu,
  category: f.fonTurAciklama || null,
  risk: f.riskDegeri ?? null,
  slug: matchCompanyToSlug(f.fonUnvan || '', TRACKED_INSURERS),
  r1a: pct(f.getiri1a),
  r3a: pct(f.getiri3a),
  r6a: pct(f.getiri6a),
  ytd: pct(f.getiriyb),
  r1y: pct(f.getiri1y),
  r3y: pct(f.getiri3y),
  r5y: pct(f.getiri5y),
})

async function fetchReturnsList() {
  process.stdout.write('→ TEFAS EMK fon listesi + getiriler ... ')
  try {
    const list = await postJson(RETURNS_URL, RETURNS_BODY, TIMEOUT_MS)
    console.log(`${list.length} fon`)
    return list.length < MIN_FUNDS ? { error: `yalnız ${list.length} fon döndü (eşik ${MIN_FUNDS})` } : { list }
  } catch (err) {
    console.log('alınamadı')
    return { error: `TEFAS yanıtı yok: ${err?.message || err}` }
  }
}

/** Tek bir EGM fon raporu → Map; hata ya da BOŞ rapor → null (önceki değerler korunur). */
async function fetchFundReport(token, id, parse, label) {
  try {
    const map = parse(await getEgmReport(token, id))
    if (map.size === 0) throw new Error('rapor boş döndü')
    return map
  } catch (err) {
    console.log(`\n   ⚠ EGM ${label} alınamadı: ${err?.message || err} (önceki değerler korunur)`)
    return null
  }
}

/** EGM kurucu/portföy/faiz/segment + gider oranı. Her rapor ayrı değerlendirilir:
 *  başarısız/boş rapor null → applyMeta o alanları önceki satırdan taşır. */
async function fetchEgmMeta() {
  process.stdout.write('→ EGM fon meta + gider oranı (Emakin RPC) ... ')
  try {
    const token = await getEgmToken()
    if (!token) throw new Error('token alınamadı')
    const meta = await fetchFundReport(token, EGM_FUND_META, parseEgmFundMeta, 'fon meta (05-012)')
    const figk = await fetchFundReport(token, EGM_FUND_FIGK, parseEgmFundFigk, 'gider oranı (05-001)')
    console.log(`${meta?.size ?? 0} fon meta · ${figk?.size ?? 0} gider oranı`)
    return { meta, figk }
  } catch (err) {
    console.log(`alınamadı: ${err?.message || err} (önceki kurucu eşlemesi korunur)`)
    return null
  }
}

const gateFail = (reason) => {
  console.warn(`\n⚠ Sağlık kapısı: ${reason} — dosya yazılmadı, önceki veri korunuyor.\n`)
  if (STRICT) process.exitCode = 1
}

async function writeJsonAtomic(path, data) {
  const tmp = `${path}.tmp`
  await writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8')
  await rename(tmp, path)
}

async function main() {
  const prevTable = await readJsonOr(OUT_TABLE, null)
  const prevAt = Date.parse(prevTable?.generatedAt ?? '')
  if (!FORCE && !Number.isNaN(prevAt) && Date.now() - prevAt < MAX_AGE_MS) {
    console.log(`Fon verisi taze (${Math.round((Date.now() - prevAt) / 60000)} dk). Atlandı — yenilemek için --force.`)
    return
  }
  const returns = await fetchReturnsList()
  if (returns.error) return gateFail(returns.error)
  const base = returns.list.filter((f) => f?.fonKodu).map(toBase)

  process.stdout.write(`→ Fon büyüklüğü + yatırımcı (${base.length} fon) ... `)
  const details = await mapPool(base, CONCURRENCY, (f) => fetchDetail(f.code))
  const failed = details.filter((d) => d?.error).length
  console.log(`${base.length - failed}/${base.length} detay`)
  if (!ALLOW_PARTIAL && failed / base.length > MAX_DETAIL_FAIL_RATIO) {
    return gateFail(`fon detaylarının ${failed}/${base.length}'i alınamadı (--allow-partial ile zorla)`)
  }

  const today = trDateString()
  const rows = buildRows(base, details, await fetchEgmMeta(), prevTable, today)
  const { payload, tablePayload } = buildFundPayloads(rows, {
    generatedAt: new Date().toISOString(),
    asOf: today,
    source: SOURCE,
  })
  if (tablePayload.carriedCount) {
    console.log(`  (${tablePayload.carriedCount} fonda eksik TEFAS alanı önceki yayından taşındı — en eskisi ${tablePayload.oldestCarriedAsOf})`)
  }
  // TEFAS sıfırları "başarılı" yanıt olarak gelir → detay kapısı görmez; taşıma oranı görür.
  const carriedReason = fundsPublishBlock(tablePayload, { allowPartial: ALLOW_PARTIAL })
  if (carriedReason) return gateFail(carriedReason)

  await writeJsonAtomic(OUT, payload)
  await writeJsonAtomic(OUT_TABLE, tablePayload)
  console.log(
    `\n✓ ${payload.count} fon · ${Object.keys(payload.byInsurer).length} firma · ` +
      `toplam büyüklük ₺${(payload.totals.fundSize / 1e12).toFixed(2)}T ` +
      '→ funds.generated.json + funds-table.generated.json\n',
  )
}

main().catch((err) => {
  console.error('Uyarı:', err?.message || err)
  if (STRICT) process.exitCode = 1
})
