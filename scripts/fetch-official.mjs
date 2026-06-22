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
 * EGM/SEDDK düz HTML döndürür (JS-render YOK) ama EGM, TLS/IPv6 nedeniyle
 * `--insecure -4` flag'leri gerektirir → curl ile çekilir (Node fetch değil).
 *
 * Bayraklar:  --force (tazelik atlamasını yok say)   --strict (sağlık kapısında exit 1)
 * Sağlık kapısı: şüpheli koşu (sektör boş VE şirket < eşik) mevcut iyi veriyi
 * ASLA ezmez; varsayılan exit 0 (prebuild kırılmaz).
 *
 * Resmî kamu verisidir; siteleri çekerken makul aralık + UA ile, ToS'a uyun.
 */
import { writeFile, readFile } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { parseEgmStats, parseSeddkCompanies } from './official-parse.mjs'
import { matchCompanyToSlug } from '../src/lib/official.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'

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

const argv = process.argv.slice(2)
const FORCE = argv.includes('--force') || process.env.FETCH_FORCE === '1'
const STRICT = argv.includes('--strict') || process.env.FETCH_STRICT === '1'

/** curl ile metin çek (Node fetch'in TLS/IPv6 takıldığı resmî siteler için). */
async function curlText(url, extraArgs = []) {
  const args = ['-s', '-L', '--max-time', '30', '-A', UA, ...extraArgs, url]
  const { stdout } = await execFileP('curl', args, { maxBuffer: 24 * 1024 * 1024 })
  return stdout
}

/** Önceki yayını okur (0-düşüş kıyası / sağlık kapısı için). Yoksa null. */
async function readPrevPayload() {
  try {
    return JSON.parse(await readFile(OUT, 'utf8'))
  } catch {
    return null
  }
}

/** Sektörde en az bir kritik metrik var mı? */
function sectorHasData(s) {
  return Boolean(
    s &&
      (typeof s.participants === 'number' || typeof s.totalAssets === 'number'),
  )
}

async function main() {
  if (!FORCE && existsSync(OUT)) {
    const ageMs = Date.now() - statSync(OUT).mtimeMs
    if (ageMs < MAX_AGE_MS) {
      console.log(
        `Resmî veri taze (${Math.round(ageMs / 60000)} dk). Atlandı — yenilemek için --force.`,
      )
      return
    }
  }

  // — EGM sektör agregatları —
  let sector = null
  let egmOk = false
  process.stdout.write('→ EGM sektör istatistikleri ... ')
  try {
    const html = await curlText(EGM_URL, ['--insecure', '-4'])
    const stats = parseEgmStats(html)
    if (sectorHasData(stats)) {
      sector = {
        ...stats,
        participantsLabel: 'BES + OKS',
        stateContribution: null, // ana sayfada ayrı verilmiyor (uydurma yok)
        monthlyGrowthPct: null,
        sourceUrl: EGM_URL,
        sourceName: 'Emeklilik Gözetim Merkezi (EGM)',
      }
      egmOk = true
      console.log(
        `tamam (${(stats.participants / 1e6).toFixed(1)}M katılımcı · as-of ${stats.asOf})`,
      )
    } else {
      console.log('veri çıkarılamadı (yapı değişmiş olabilir)')
    }
  } catch (err) {
    console.log(`alınamadı: ${err?.message || err}`)
  }

  // — SEDDK resmî emeklilik şirketi listesi —
  let licensedCompanies = []
  let seddkOk = false
  process.stdout.write('→ SEDDK emeklilik şirketi listesi ... ')
  try {
    const html = await curlText(SEDDK_URL)
    const companies = parseSeddkCompanies(html)
    if (companies.length >= MIN_COMPANIES) {
      licensedCompanies = companies.map((c) => ({
        name: c.name,
        slug: matchCompanyToSlug(c.name, TRACKED_INSURERS),
      }))
      seddkOk = true
      const matched = licensedCompanies.filter((c) => c.slug).length
      console.log(`${companies.length} şirket (${matched} izlenen ile eşleşti)`)
    } else {
      console.log(`yalnız ${companies.length} şirket bulundu (eşik ${MIN_COMPANIES})`)
    }
  } catch (err) {
    console.log(`alınamadı: ${err?.message || err}`)
  }

  // — Sağlık kapısı: ikisi de başarısızsa önceki iyi veri korunur —
  if (!egmOk && !seddkOk) {
    console.warn(
      '\n⚠ Sağlık kapısı: ne EGM ne SEDDK verisi alınabildi — dosya yazılmadı, ' +
        'önceki veri korunuyor.' +
        (STRICT ? '' : ' (CI/cron için --strict hata koduyla çıkar.)') +
        '\n',
    )
    if (STRICT) process.exitCode = 1
    return
  }

  // Kısmi başarıda önceki iyi parçayı koru (ör. EGM düştü ama SEDDK geldi).
  const prev = await readPrevPayload()
  if (!egmOk && prev?.sector) {
    sector = prev.sector
    console.log('  (EGM bu koşuda alınamadı — önceki sektör verisi korundu)')
  }
  if (!seddkOk && prev?.licensedCompanies?.length) {
    licensedCompanies = prev.licensedCompanies
    console.log('  (SEDDK bu koşuda alınamadı — önceki şirket listesi korundu)')
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    sector,
    licensedCompanies,
    companySourceUrl: SEDDK_URL,
    companySourceName: 'SEDDK',
    sources: [
      { kind: 'egm-stats', url: EGM_URL, ok: egmOk },
      { kind: 'seddk-companies', url: SEDDK_URL, ok: seddkOk },
    ],
  }
  await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  console.log(
    `\n✓ Resmî veri (${sector ? 'sektör + ' : ''}${licensedCompanies.length} şirket) ` +
      '→ src/data/official.generated.json\n',
  )
}

main().catch((err) => {
  // prebuild'i kırmamak için: hata olsa da build sürsün (--strict hariç).
  console.error('Uyarı:', err?.message || err)
  if (STRICT) process.exitCode = 1
})
