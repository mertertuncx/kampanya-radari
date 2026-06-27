/**
 * Sosyal Nabız — gözetimsiz yenileme orkestrasyonu (yerel, ücretsiz, sağlam).
 *
 * Akış:  debug Chrome'u garanti et → fetch-social --cdp --strict (sağlık kapısı)
 *        → social.generated.json değiştiyse commit + push → vite build + wrangler
 *        deploy (production). Çekim başarısız / oturum kapalı / şüpheli veri →
 *        DEPLOY YOK, eski veri korunur, neden loglanır (kullanıcı tek-sefer IG
 *        login yapar: npm run social:chrome).
 *
 * Neden böyle: güvenilir çekme, kullanıcının yerel giriş-yapılmış Chrome
 * oturumuna (.social-chrome-profile, gitignore'lu) dayanır — CI'a taşınamaz; bu
 * yüzden konut IP + gerçek oturum + insansı pacing ile YEREL koşar (paralı servis
 * stabilitesine bu hacimde yakın). Windows Task Scheduler ile günde 1 çağrılır.
 *
 * Kullanım:
 *   node scripts/refresh-social.mjs           # rastgele 0-30dk gecikme + tam tur
 *   node scripts/refresh-social.mjs --now     # gecikmesiz (manuel test)
 *   node scripts/refresh-social.mjs --no-deploy  # çek + commit, deploy etme
 */
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const CDP = 'http://localhost:9222'
const PROJECT = 'kampanya-radari'

const args = process.argv.slice(2)
const NOW = args.includes('--now')
const NO_DEPLOY = args.includes('--no-deploy')

const log = (m) => console.error(`[refresh-social] ${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** CDP (debug Chrome) erişilebilir mi? */
async function cdpUp() {
  try {
    const r = await fetch(`${CDP}/json/version`, { signal: AbortSignal.timeout(2500) })
    return r.ok
  } catch {
    return false
  }
}

/** Debug Chrome'u garanti et (kapalıysa social-chrome.mjs ile başlat, hazır olana
 *  kadar bekle). Oturum profilde KALICI → açık oturum varsa fetch login'siz akar. */
async function ensureChrome() {
  if (await cdpUp()) {
    log('debug Chrome zaten açık')
    return true
  }
  log('debug Chrome kapalı → başlatılıyor (social-chrome.mjs)')
  const child = spawn(process.execPath, [join(__dirname, 'social-chrome.mjs')], {
    detached: true,
    stdio: 'ignore',
  })
  child.unref()
  for (let i = 0; i < 15; i++) {
    await sleep(2000)
    if (await cdpUp()) {
      log('debug Chrome hazır')
      return true
    }
  }
  log('HATA: debug Chrome CDP hazır olmadı (~30sn).')
  return false
}

/** node <script> — kabuk yok (yol/argüman güvenli). exit kodunu döndürür. */
function runNode(scriptPath, scriptArgs = []) {
  return spawnSync(process.execPath, [scriptPath, ...scriptArgs], {
    cwd: ROOT,
    stdio: 'inherit',
  }).status ?? 1
}

/** git <args> — kabuk yok (commit mesajındaki boşluk/parantez güvenli). */
function runGit(gitArgs) {
  return spawnSync('git', gitArgs, { cwd: ROOT, stdio: 'inherit' }).status ?? 1
}

/** Kabuk komutu (npx vb. .cmd shim'leri için Windows'ta shell şart). */
function runShell(cmd) {
  return spawnSync(cmd, { cwd: ROOT, stdio: 'inherit', shell: true }).status ?? 1
}

/** social.generated.json çalışma ağacında değişti mi? */
function dataChanged() {
  const r = spawnSync('git', ['status', '--porcelain', 'src/data/social.generated.json'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  return Boolean((r.stdout || '').trim())
}

async function main() {
  // Rastgele başlangıç gecikmesi: sabit dakikada çekmek bot sinyalidir (--now atlar).
  if (!NOW) {
    const delayMin = Math.floor(Math.random() * 31) // 0–30 dk
    log(`rastgele gecikme: ${delayMin} dk (atlamak için --now)`)
    await sleep(delayMin * 60_000)
  }

  if (!(await ensureChrome())) {
    log('Çekim atlandı (debug Chrome yok). DEPLOY YOK.')
    process.exit(1)
  }

  log('çekiliyor: fetch-social --cdp --strict')
  const fetchStatus = runNode(join(__dirname, 'fetch-social.mjs'), ['--cdp', CDP, '--strict'])
  if (fetchStatus !== 0) {
    log(
      `SAĞLIK KAPISI/oturum başarısız (exit ${fetchStatus}). Eski veri korundu, DEPLOY YOK. ` +
        '→ Gerekirse IG oturumunu yenile: npm run social:chrome (açılan pencerede giriş yap).',
    )
    process.exit(fetchStatus)
  }

  if (!dataChanged()) {
    log('social.generated.json değişmedi → commit/deploy YOK (no-op).')
    return
  }

  log('veri değişti → commit + push')
  if (runGit(['add', 'src/data/social.generated.json'])) {
    log('git add hatası — durduruldu.')
    process.exit(1)
  }
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ')
  if (runGit(['commit', '-m', `chore(sosyal): IG nabzı otomatik yenileme (${stamp})`])) {
    log('git commit hatası — durduruldu.')
    process.exit(1)
  }
  if (runGit(['push'])) log('git push hatası (deploy yine de denenecek).')

  if (NO_DEPLOY) {
    log('--no-deploy: build/deploy atlandı.')
    return
  }

  log('build + deploy (production)')
  if (runShell('npx vite build')) {
    log('build hatası — DEPLOY YOK.')
    process.exit(1)
  }
  if (runShell(`npx wrangler pages deploy dist --project-name ${PROJECT} --branch main --commit-dirty=true`)) {
    log('deploy hatası.')
    process.exit(1)
  }
  log("TAMAM: taze sosyal veri production'da.")
}

main().catch((e) => {
  log('beklenmeyen hata: ' + (e?.message || e))
  process.exit(1)
})
