#!/usr/bin/env node
/**
 * Resmî BES sektör verisi derleme betiği (build-time).
 *
 * 1) EGM ana sayfasından (egm.org.tr) gömülü BES sektör agregatlarını çeker
 *    (katılımcı/fon büyüklüğü; gönüllü + OKS + toplam).
 * 2) SEDDK kuruluşlar sayfasından resmî emeklilik şirketi listesini çeker ve
 *    TRACKED_INSURERS slug'larıyla eşler (kapsam metriği için).
 * 3) Sonucu `src/data/official.generated.json` dosyasına yazar (data-as-code).
 *
 * EGM/SEDDK düz HTML döndürür (JS-render YOK); EGM'nin IPv6/TLS yığını Node fetch
 * ile takıldığından curl ile çekilir (-4). TLS DOĞRULAMALIDIR; yalnız zincir
 * doğrulanamazsa uyarıyla doğrulamasız denenir ve sonuç önceki yayına göre
 * makullük kapısından geçer (implausibleSectorChange).
 *
 * Bayraklar:  --force (tazelik atlamasını yok say)   --strict (sağlık kapısında exit 1)
 * Sağlık kapısı: üç kaynak da (EGM sektör, SEDDK listesi, EGM şirket RPC) başarısızsa
 * dosya yazılmaz; kısmi başarıda başarısız parça (şirket RPC'sinde RAPOR ve ALAN BAŞINA)
 * önceki yayından taşınır — şüpheli koşu mevcut iyi veriyi ASLA ezmez; varsayılan
 * exit 0 (prebuild kırılmaz).
 *
 * Resmî kamu verisidir; siteleri çekerken makul aralık + UA ile, ToS'a uyun.
 */
import { rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import {
  parseEgmStats,
  parseSeddkCompanies,
  parseEgmCompanyReport,
  parseEgmOksReport,
  parseEgmKeyValue,
  parseEgmContributions,
  implausibleSectorChange,
  egmCompanyPatches,
  buildCompanyStats,
  officialGateBlocks,
  withPrevFallbacks,
} from './official-parse.mjs'
import { getEgmToken, getEgmReport, EGM_RPC } from './egm-rpc.mjs'
import { matchCompanyToSlug } from '../src/lib/official.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import { readJsonOr } from './core.mjs'

const execFileP = promisify(execFile)
const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT = resolve(ROOT, 'src/data/official.generated.json')

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0 Safari/537.36 KampanyaRadari/0.1'
const MAX_AGE_MS = 12 * 60 * 60 * 1000 // EGM/SEDDK günde en çok 1 değişir
const MIN_COMPANIES = 10 // sağlık kapısı: şirket listesi en az bu kadar olmalı

const EGM_URL = 'https://www.egm.org.tr/'
const SEDDK_URL =
  'https://www.seddk.gov.tr/tr/kuruluslar/sigorta-reasurans-ve-bes-sirketleri'

// EGM Emakin BPM RPC şirket-bazlı rapor GUID'leri (istemci: ./egm-rpc.mjs).
const EGM_BES_REPORT = '3313c65d-b235-476d-b57a-cb20d1714124' // EGM-01-002 BES (katılımcı/emekli/devlet katkısı)
const EGM_OKS_REPORT = '489fd21d-d5df-4927-bb28-0f7d805f0fce' // EGM-02-002 OKS (çalışan/sertifika/fon)
const EGM_VOLFUND_REPORT = '8cde9935-c9a9-49c6-8a71-503ee2d454b1' // EGM-01-004 gönüllü BES fon tutarı
const EGM_CONTRIB_REPORT = 'ea9c2fa8-49a0-439c-9743-11521685fd02' // EGM-01-005 BES katkı payı

const argv = process.argv.slice(2)
const FORCE = argv.includes('--force') || process.env.FETCH_FORCE === '1'
const STRICT = argv.includes('--strict') || process.env.FETCH_STRICT === '1'

const CURL_TLS_VERIFY_FAILED = 60
// Yalnız HTTPS; yönlendirme de HTTPS'te kalmalı; HTTP hata kodu = başarısızlık.
const CURL_SAFE = ['-s', '-S', '--fail', '-L', '--proto', '=https', '--proto-redir', '=https']

/**
 * curl ile metin çek (Node fetch'in TLS/IPv6 takıldığı resmî siteler için).
 * TLS DOĞRULAMALI çalışır. EGM'nin sertifika zinciri bazı ortamlarda (OpenSSL,
 * ara sertifika eksik) doğrulanamıyorsa (curl 60) — ve yalnız `allowInsecure`
 * verilen çağrıda — yüksek sesle uyarıp doğrulamasız tekrar dener; çağıran bu
 * durumda makullük kontrolü uygular (`insecure: true` döner).
 */
async function curlText(url, { extraArgs = [], allowInsecure = false } = {}) {
  const run = (args) =>
    execFileP('curl', [...CURL_SAFE, '--max-time', '30', '-A', UA, ...args, ...extraArgs, url], {
      maxBuffer: 24 * 1024 * 1024,
    })
  try {
    return { text: (await run([])).stdout, insecure: false }
  } catch (err) {
    if (!allowInsecure || err?.code !== CURL_TLS_VERIFY_FAILED) throw err
    console.warn(`\n   ⚠ TLS doğrulanamadı (${url}) — doğrulamasız deneniyor; değerler makullük kontrolünden geçecek`)
    return { text: (await run(['--insecure'])).stdout, insecure: true }
  }
}

/** Önceki yayını okur (0-düşüş kıyası / sağlık kapısı için). Yoksa null. */
const readPrevPayload = () => readJsonOr(OUT)

/** Sektörde en az bir kritik metrik var mı? */
function sectorHasData(s) {
  return Boolean(
    s &&
      (typeof s.participants === 'number' || typeof s.totalAssets === 'number'),
  )
}

/** Bir EGM raporu → ayrıştırılmış Map; HTTP/ağ hatası BOŞ Map olur (rapor başarısız
 *  sayılır, alanları önceki yayından taşınır — diğer raporlar etkilenmez). */
async function safeReport(token, id, parse, label) {
  try {
    return parse(await getEgmReport(token, id))
  } catch (err) {
    console.log(`\n   ⚠ EGM ${label} raporu alınamadı: ${err?.message || err}`)
    return new Map()
  }
}

/**
 * EGM şirket-bazlı raporları çeker, RAPOR BAŞINA sağlık denetimiyle slug'a göre
 * birleştirir (buildCompanyStats). Otoriter benzersiz veriler: gönüllü katılımcı/
 * emekli/devlet katkısı (BES), OKS çalışan/sertifika/fon, gönüllü BES fon tutarı
 * (EGM-01-004), katkı payı (EGM-01-005).
 * @returns {Promise<{companyStats: Array|null, reports: object}>}
 */
async function fetchEgmCompanies(prevStats) {
  const token = await getEgmToken()
  if (!token) throw new Error('token alınamadı')
  const parsed = {
    bes: await safeReport(token, EGM_BES_REPORT, parseEgmCompanyReport, 'BES (01-002)'),
    oks: await safeReport(token, EGM_OKS_REPORT, parseEgmOksReport, 'OKS (02-002)'),
    volFund: await safeReport(token, EGM_VOLFUND_REPORT, parseEgmKeyValue, 'gönüllü fon (01-004)'),
    contrib: await safeReport(token, EGM_CONTRIB_REPORT, parseEgmContributions, 'katkı payı (01-005)'),
  }
  return buildCompanyStats(egmCompanyPatches(parsed), {
    matchSlug: (name) => matchCompanyToSlug(name, TRACKED_INSURERS),
    prevStats,
    minCompanies: MIN_COMPANIES,
  })
}

/** EGM ana sayfası sektör agregatları. Başarısızsa `{ sector: null, ok: false }`. */
async function fetchSector(prevSector) {
  process.stdout.write('→ EGM sektör istatistikleri ... ')
  try {
    const { text: html, insecure } = await curlText(EGM_URL, { extraArgs: ['-4'], allowInsecure: true })
    const stats = parseEgmStats(html)
    const implausible = insecure ? implausibleSectorChange(stats, prevSector) : null
    if (implausible) {
      console.log(`reddedildi — doğrulamasız TLS + makul olmayan değişim: ${implausible}`)
      return { sector: null, ok: false }
    }
    if (!sectorHasData(stats)) {
      console.log('veri çıkarılamadı (yapı değişmiş olabilir)')
      return { sector: null, ok: false }
    }
    console.log(`tamam (${(stats.participants / 1e6).toFixed(1)}M katılımcı · as-of ${stats.asOf})`)
    const sector = {
      ...stats,
      participantsLabel: 'BES + OKS',
      stateContribution: null, // ana sayfada ayrı verilmiyor (uydurma yok)
      monthlyGrowthPct: null,
      sourceUrl: EGM_URL,
      sourceName: 'Emeklilik Gözetim Merkezi (EGM)',
    }
    return { sector, ok: true }
  } catch (err) {
    console.log(`alınamadı: ${err?.message || err}`)
    return { sector: null, ok: false }
  }
}

/** SEDDK resmî emeklilik şirketi listesi. Başarısızsa `{ companies: [], ok: false }`. */
async function fetchSeddk() {
  process.stdout.write('→ SEDDK emeklilik şirketi listesi ... ')
  try {
    const { text: html } = await curlText(SEDDK_URL)
    const companies = parseSeddkCompanies(html)
    if (companies.length < MIN_COMPANIES) {
      console.log(`yalnız ${companies.length} şirket bulundu (eşik ${MIN_COMPANIES})`)
      return { companies: [], ok: false }
    }
    const licensed = companies.map((c) => ({ name: c.name, slug: matchCompanyToSlug(c.name, TRACKED_INSURERS) }))
    console.log(`${companies.length} şirket (${licensed.filter((c) => c.slug).length} izlenen ile eşleşti)`)
    return { companies: licensed, ok: true }
  } catch (err) {
    console.log(`alınamadı: ${err?.message || err}`)
    return { companies: [], ok: false }
  }
}

/** EGM şirket-bazlı (Emakin RPC). Başarısızsa `{ stats: [], ok: false, reports: null }`. */
async function fetchCompanyStats(prevStats) {
  process.stdout.write('→ EGM şirket-bazlı katılımcı/OKS (Emakin RPC) ... ')
  try {
    const { companyStats, reports } = await fetchEgmCompanies(prevStats)
    // Rapor başarısızsa tüm alanları; sağlam raporda değer etiketi değişen alanlar.
    const failed = Object.entries(reports)
      .filter(([, r]) => r.failedFields.length)
      .map(([k, r]) => (r.ok ? `${k}: ${r.failedFields.join('/')}` : k))
    if (!companyStats) {
      console.log(`hiçbir rapor sağlam değil (eşik ${MIN_COMPANIES} firma)`)
      return { stats: [], ok: false, reports }
    }
    const partT = companyStats.reduce((s, r) => s + (r.participants || 0), 0)
    console.log(
      `${companyStats.length} firma · ${(partT / 1e6).toFixed(1)}M gönüllü katılımcı` +
        (failed.length ? ` (başarısız: ${failed.join(', ')} → önceki yayından taşındı)` : ''),
    )
    return { stats: companyStats, ok: true, reports }
  } catch (err) {
    console.log(`alınamadı: ${err?.message || err}`)
    return { stats: [], ok: false, reports: null }
  }
}

async function main() {
  const prev = await readPrevPayload()
  // Tazelik: dosya mtime'ı değil (git checkout onu sıfırlar) payload generatedAt'i.
  const prevAt = Date.parse(prev?.generatedAt ?? '')
  if (!FORCE && !Number.isNaN(prevAt) && Date.now() - prevAt < MAX_AGE_MS) {
    console.log(
      `Resmî veri taze (${Math.round((Date.now() - prevAt) / 60000)} dk). Atlandı — yenilemek için --force.`,
    )
    return
  }
  const sector = await fetchSector(prev?.sector)
  const seddk = await fetchSeddk()
  const rpc = await fetchCompanyStats(prev?.companyStats ?? [])

  // — Sağlık kapısı: ÜÇ kaynak da başarısızsa önceki iyi veri korunur.
  if (officialGateBlocks({ sectorOk: sector.ok, seddkOk: seddk.ok, rpcOk: rpc.ok })) {
    console.warn(
      '\n⚠ Sağlık kapısı: ne EGM ne SEDDK ne EGM şirket RPC verisi alınabildi — dosya yazılmadı, ' +
        'önceki veri korunuyor.' +
        (STRICT ? '' : ' (CI/cron için --strict hata koduyla çıkar.)') +
        '\n',
    )
    if (STRICT) process.exitCode = 1
    return
  }
  const { sector: sectorOut, licensedCompanies, companyStats, notes } = withPrevFallbacks({ sector, seddk, rpc }, prev)
  for (const note of notes) console.log(`  (${note})`)
  const payload = {
    generatedAt: new Date().toISOString(),
    sector: sectorOut,
    licensedCompanies,
    companyStats,
    companySourceUrl: SEDDK_URL,
    companySourceName: 'SEDDK',
    sources: [
      { kind: 'egm-stats', url: EGM_URL, ok: sector.ok },
      { kind: 'seddk-companies', url: SEDDK_URL, ok: seddk.ok },
      { kind: 'egm-company-rpc', url: EGM_RPC, ok: rpc.ok, reports: rpc.reports },
    ],
  }
  // Atomik yazım: yarım dosya bırakma.
  await writeFile(`${OUT}.tmp`, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  await rename(`${OUT}.tmp`, OUT)
  console.log(
    `\n✓ Resmî veri (${sectorOut ? 'sektör + ' : ''}${licensedCompanies.length} şirket) ` +
      '→ src/data/official.generated.json\n',
  )
}

main().catch((err) => {
  // prebuild'i kırmamak için: hata olsa da build sürsün (--strict hariç).
  console.error('Uyarı:', err?.message || err)
  if (STRICT) process.exitCode = 1
})
