/**
 * Sosyal Nabız — gözetimsiz yenileme orkestrasyonu (yerel, ücretsiz, sağlam).
 *
 * Akış:  ön koşul (dal + temiz ağaç + origin ile senkron) → debug Chrome'u garanti
 *        et → fetch-social --cdp --strict (sağlık kapısı) → social.generated.json
 *        değiştiyse YALNIZ onu commit + push (push başarısızsa DEPLOY YOK) → ağaç
 *        hâlâ temiz mi → vite build → ağaç/HEAD build boyunca değişmedi mi →
 *        wrangler deploy (production). Çekim başarısız / oturum kapalı / şüpheli
 *        veri → DEPLOY YOK, eski veri korunur, neden loglanır (kullanıcı tek-sefer
 *        IG login yapar: npm run social:chrome).
 *
 * Neden böyle: güvenilir çekme, kullanıcının yerel giriş-yapılmış Chrome
 * oturumuna (.social-chrome-profile, gitignore'lu) dayanır — CI'a taşınamaz; bu
 * yüzden konut IP + gerçek oturum + insansı pacing ile YEREL koşar (paralı servis
 * stabilitesine bu hacimde yakın). Windows Task Scheduler ile günde 1 çağrılır.
 *
 * Kullanım:
 *   node scripts/refresh-social.mjs           # rastgele 0-30dk gecikme + tam tur
 *   node scripts/refresh-social.mjs --now     # gecikmesiz (manuel test)
 *   node scripts/refresh-social.mjs --no-deploy  # yalnız çek (commit/push/deploy YOK)
 */
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { basename, dirname, join } from 'node:path'
import { sleep, isEntryModule } from './core.mjs'
import { EXIT_ANALYSIS_GATE } from './social-merge.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const CDP = 'http://localhost:9222'
const PROJECT = 'kampanya-radari'
const DATA_FILE = 'src/data/social.generated.json'
const RELEASE_BRANCH = 'main'
const REMOTE = 'origin'
// Sabit sürüm (tedarik zinciri): `npx wrangler` her koşuda EN YENİ sürümü indirirdi.
// .github/workflows/refresh.yml ile aynı sürüm tutulur.
const WRANGLER = 'wrangler@4.154.0'

const args = process.argv.slice(2)
const NOW = args.includes('--now')
const NO_DEPLOY = args.includes('--no-deploy')

const log = (m) => console.error(`[refresh-social] ${m}`)

/**
 * `git status --porcelain=v1 -z` çıktısını girdilere ayırır. Saf.
 * -z: yollar ham (tırnaksız/kaçışsız), kayıtlar NUL ile ayrılır; yeniden
 * adlandırma/kopyada (R/C) ARDINDAN gelen kayıt kaynak yoldur. Çıktı KIRPILMAZ:
 * eskiden `.trim()` ilk satırın baştaki boşluğunu (" M yol") yiyip yolu
 * "rc/data/…" yapıyor, veri dosyası istisnası tam tek kirli dosyayken bozuluyordu.
 * @returns {Array<{xy:string, path:string, orig?:string}>}
 */
export function parsePorcelainZ(out) {
  const parts = String(out ?? '').split('\0')
  const entries = []
  for (let i = 0; i < parts.length; i++) {
    const rec = parts[i]
    if (rec.length < 4) continue
    const entry = { xy: rec.slice(0, 2), path: rec.slice(3) }
    if (/[RC]/.test(entry.xy)) entry.orig = parts[++i] ?? ''
    entries.push(entry)
  }
  return entries
}

// Veri dosyası istisnası YALNIZ "değiştirilmiş" durumlar içindir. Birleştirilmemiş
// (UU/AA/DU… çakışma işaretli) dosya, silme ya da yeniden adlandırma istisna
// DEĞİLDİR: çakışmalı JSON fetch-social'ın okuyamadığı "önceki yayın" olup ezilirdi.
const MODIFIED_ONLY = new Set([' M', 'M ', 'MM'])

/** `allowed` (veri dosyası; null = hiçbiri) dışındaki ya da onun değiştirilmiş-dışı kirli girdileri. Saf. */
export function foreignDirty(entries, allowed) {
  return entries.filter((e) => e.path !== allowed || e.orig !== undefined || !MODIFIED_ONLY.has(e.xy))
}

/**
 * Yerel dalın origin ile ilişkisi → eylem. Saf.
 * - Yerelde origin'e itilmemiş KOD commit'i varsa → dur (push onu yayınlar,
 *   build onu production'a koyardı). Yalnız veri dosyasına dokunan (önceki
 *   koşudan kalmış) commit'ler serbesttir.
 * - Geride ve ileride değilse → hızlı-ileri (CI'ın yeni veri commit'i alınır;
 *   aksi halde eski yerel ağaç build edilip prod GERİ alınırdı).
 * - Hem geride hem ileride, ileri commit'ler YALNIZ veri dosyasına dokunuyorsa →
 *   origin üzerine rebase (dosya bu betiğe aittir). Tipik sıra: push ağ yüzünden
 *   düştü, sonra origin'e CI veri commit'i geldi — eskiden bundan sonra her koşu
 *   "elle birleştir" ile kalıcı olarak duruyordu.
 * @param {{ahead:number, behind:number, aheadFiles:string[], allowed:string}} s
 * @returns {{action:'none'|'ff'|'rebase'} | {action:'block', reason:string}}
 */
export function planOriginSync({ ahead, behind, aheadFiles, allowed }) {
  const foreign = aheadFiles.filter((f) => f && f !== allowed)
  if (ahead > 0 && foreign.length) {
    return {
      action: 'block',
      reason: `yerelde origin'e itilmemiş kod commit'i var (${foreign.slice(0, 3).join(', ')}) — önce incele/push et`,
    }
  }
  if (behind === 0) return { action: 'none' }
  return ahead > 0 ? { action: 'rebase' } : { action: 'ff' }
}

/** fetch-social çıkış kodu → kullanıcıya doğru ipucu (LLM analiz kapısı ≠ IG oturumu). Saf. */
export function fetchFailureHint(status) {
  if (status === EXIT_ANALYSIS_GATE) {
    return (
      '→ LLM analizi başarısız: OPENROUTER_API_KEY / OpenRouter kredisini kontrol et ' +
      '(bilinçli analizsiz yayın: node scripts/fetch-social.mjs --cdp ... --allow-downgrade).'
    )
  }
  return '→ Gerekirse IG oturumunu yenile: npm run social:chrome (açılan pencerede giriş yap).'
}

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
function runGit(gitArgs, stdio = 'inherit') {
  return spawnSync('git', gitArgs, { cwd: ROOT, stdio }).status ?? 1
}

/** Kabuk komutu (npx vb. .cmd shim'leri için Windows'ta shell şart). */
function runShell(cmd) {
  return spawnSync(cmd, { cwd: ROOT, stdio: 'inherit', shell: true }).status ?? 1
}

/** git çıktısı HAM metin (hata → null). Kırpma çağıranın işidir (porcelain'de yasak). */
function gitOut(gitArgs) {
  const r = spawnSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8' })
  return r.status === 0 ? r.stdout || '' : null
}

const gitLine = (gitArgs) => gitOut(gitArgs)?.trim() ?? null

/** `allowed` dışındaki kirli/izlenmeyen dosyalar (git okunamazsa null). */
function dirtyOutside(allowed) {
  const out = gitOut(['status', '--porcelain=v1', '-z', '--untracked-files=normal'])
  return out === null ? null : foreignDirty(parsePorcelainZ(out), allowed)
}

const describeDirty = (dirty) =>
  `${dirty.length} dosya: ${dirty.slice(0, 3).map((e) => `${e.xy.trim()} ${e.path}`).join(', ')}`

/** origin'i çeker; plana göre hızlı-ileri alır. Sorun varsa açıklama döner. */
function syncWithOrigin() {
  if (runGit(['fetch', '--quiet', REMOTE, RELEASE_BRANCH])) return `git fetch ${REMOTE} ${RELEASE_BRANCH} başarısız`
  const remote = `${REMOTE}/${RELEASE_BRANCH}`
  const ahead = Number.parseInt(gitLine(['rev-list', '--count', `${remote}..HEAD`]) ?? '', 10)
  const behind = Number.parseInt(gitLine(['rev-list', '--count', `HEAD..${remote}`]) ?? '', 10)
  const changed = gitOut(['diff', '--name-only', '-z', `${remote}...HEAD`])
  if (!Number.isInteger(ahead) || !Number.isInteger(behind) || changed === null) {
    return `${remote} ile karşılaştırılamadı`
  }
  const plan = planOriginSync({ ahead, behind, aheadFiles: changed.split('\0'), allowed: DATA_FILE })
  if (plan.action === 'block') return plan.reason
  if (plan.action === 'ff') {
    log(`yerel dal ${behind} commit geride → ${remote}'e hızlı-ileri`)
    if (runGit(['merge', '--ff-only', '--quiet', remote])) return `${remote}'e hızlı-ileri alınamadı (veri dosyası çakışması?)`
  }
  if (plan.action === 'rebase') return rebaseDataCommits(remote, ahead, behind)
  return null
}

/** Yalnız-veri yerel commit'leri origin üzerine taşır; olmazsa yarım rebase bırakmaz. */
function rebaseDataCommits(remote, ahead, behind) {
  log(`yerel dal ayrışmış (${ahead} yalnız-veri commit'i ileri, ${behind} geri) → ${remote} üzerine rebase`)
  if (!runGit(['rebase', '--quiet', remote])) return null
  runGit(['rebase', '--abort'], 'ignore') // rebase hiç başlamadıysa (kirli ağaç) zararsız hata
  return `${remote} üzerine rebase edilemedi (veri dosyası çakışması / commit'lenmemiş değişiklik) — elle birleştir`
}

/**
 * Otomatik commit/deploy ön koşulu: dal RELEASE_BRANCH, çalışma ağacı veri
 * dosyası DIŞINDA temiz ve yerel dal origin ile senkron. Eskiden `git commit -m`
 * tüm staging'i, `git push` o anki dalı commit'liyor; deploy `--commit-dirty=true`
 * ile incelenmemiş yerel değişiklikleri production'a gönderiyordu. Sorun varsa
 * açıklama döner.
 */
function releasePreflight() {
  const branch = gitLine(['rev-parse', '--abbrev-ref', 'HEAD'])
  if (branch !== RELEASE_BRANCH) return `dal '${branch}' (yalnız '${RELEASE_BRANCH}' üzerinden yayınlanır)`
  const dirty = dirtyOutside(DATA_FILE)
  if (dirty === null) return 'git status okunamadı'
  if (dirty.length) return `çalışma ağacı temiz değil (${describeDirty(dirty)})`
  return syncWithOrigin()
}

/** Ağaç TAMAMEN temiz mi (veri dosyası commit'lendikten sonra hiçbir istisna yok)? */
function cleanTreeProblem(stage) {
  const dirty = dirtyOutside(null)
  if (dirty === null) return `${stage}: git status okunamadı`
  return dirty.length ? `${stage}: commit'lenmemiş değişiklik (${describeDirty(dirty)})` : null
}

/** social.generated.json çalışma ağacında değişti mi? */
function dataChanged() {
  return Boolean(gitLine(['status', '--porcelain', '--', DATA_FILE]))
}

const fail = (msg) => {
  log(msg)
  process.exit(1)
}

/** Push; non-fast-forward'da origin üzerine rebase edip BİR kez daha dener. */
function pushRelease() {
  if (!runGit(['push', REMOTE, RELEASE_BRANCH])) return true
  log(`git push reddedildi → ${REMOTE}/${RELEASE_BRANCH} üzerine rebase edilip bir kez daha denenecek`)
  if (runGit(['pull', '--rebase', '--quiet', REMOTE, RELEASE_BRANCH])) {
    runGit(['rebase', '--abort'], 'ignore') // yarım rebase bırakma (yoksa zararsız hata)
    return false
  }
  return !runGit(['push', REMOTE, RELEASE_BRANCH])
}

/** Yalnız veri dosyasını commit'ler ve iter; push olmadan deploy YOK. */
function commitAndPush() {
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ')
  // --only: yalnız veri dosyası commit'lenir (staging'deki başka hiçbir şey değil).
  if (runGit(['commit', '--only', DATA_FILE, '-m', `chore(sosyal): IG nabzı otomatik yenileme (${stamp})`])) {
    fail('git commit hatası — durduruldu.')
  }
  // Push edilemeyen commit'le deploy, origin'deki daha yeni veriyi prod'da geri alabilirdi.
  if (!pushRelease()) fail('git push başarısız — DEPLOY YOK (commit yerelde; sonraki koşu yeniden dener).')
}

/**
 * Build + deploy. Çekim dakikalar sürer: o sırada src/'ye düşen (incelenmemiş)
 * bir düzenleme build'e girip production'a gitmesin diye ağaç build ÖNCESİ ve
 * SONRASI yeniden denetlenir; HEAD build boyunca değişmemeli.
 */
function buildAndDeploy() {
  const head = gitLine(['rev-parse', 'HEAD'])
  const pre = cleanTreeProblem('build öncesi')
  if (pre) fail(`${pre} — DEPLOY YOK.`)
  log('build + deploy (production)')
  if (runShell('npx vite build')) fail('build hatası — DEPLOY YOK.')
  const post = cleanTreeProblem('build sırasında') ?? (gitLine(['rev-parse', 'HEAD']) !== head ? 'build sırasında HEAD değişti' : null)
  if (post) fail(`${post} — DEPLOY YOK.`)
  if (runShell(`npx --yes ${WRANGLER} pages deploy dist --project-name ${PROJECT} --branch ${RELEASE_BRANCH}`)) {
    fail('deploy hatası.')
  }
  log("TAMAM: taze sosyal veri production'da.")
}

async function main() {
  // Rastgele başlangıç gecikmesi: sabit dakikada çekmek bot sinyalidir (--now atlar).
  if (!NOW) {
    const delayMin = Math.floor(Math.random() * 31) // 0–30 dk
    log(`rastgele gecikme: ${delayMin} dk (atlamak için --now)`)
    await sleep(delayMin * 60_000)
  }

  // Yayın yapılacaksa ön koşulu ÇEKİMDEN ÖNCE doğrula (boşa IG isteği atma).
  const blocker = NO_DEPLOY ? null : releasePreflight()
  if (blocker) fail(`ön koşul sağlanmadı: ${blocker} — commit/deploy YOK. (--no-deploy ile yalnız veri çekilebilir)`)
  if (!(await ensureChrome())) fail('Çekim atlandı (debug Chrome yok). DEPLOY YOK.')

  log('çekiliyor: fetch-social --cdp --strict')
  const fetchStatus = runNode(join(__dirname, 'fetch-social.mjs'), ['--cdp', CDP, '--strict'])
  if (fetchStatus !== 0) {
    log(`SAĞLIK KAPISI/oturum başarısız (exit ${fetchStatus}). Eski veri korundu, DEPLOY YOK. ${fetchFailureHint(fetchStatus)}`)
    process.exit(fetchStatus)
  }
  if (!dataChanged()) {
    log('social.generated.json değişmedi → commit/deploy YOK (no-op).')
    return
  }
  if (NO_DEPLOY) {
    log('--no-deploy: commit/push/deploy atlandı (veri yalnız yerelde güncellendi).')
    return
  }
  log('veri değişti → commit + push')
  commitAndPush()
  buildAndDeploy()
}

/**
 * Modül nasıl yüklendi? 'run' = doğrudan çalıştırıldı (junction/symlink/8.3 yol
 * dahil — core.mjs isEntryModule realpath kıyaslar), 'unrecognized' = aynı adlı
 * betik çağrıldı ama giriş noktası tanınmadı (YÜKSEK SESLE uyar: zamanlanmış görev
 * SESSİZCE hiçbir şey yapmasın), 'import' = test/başka modül içe aktardı.
 */
export function entryMode(argvPath, moduleUrl = import.meta.url, deps) {
  if (isEntryModule(argvPath, moduleUrl, deps)) return 'run'
  return argvPath && basename(argvPath) === basename(fileURLToPath(moduleUrl)) ? 'unrecognized' : 'import'
}

// Yalnız doğrudan çalıştırıldığında koş — testler saf yardımcıları yan etkisiz import eder.
const MODE = entryMode(process.argv[1])
if (MODE === 'run') {
  main().catch((e) => {
    log('beklenmeyen hata: ' + (e?.message || e))
    process.exit(1)
  })
} else if (MODE === 'unrecognized') {
  log(`HATA: giriş noktası tanınamadı (argv: ${process.argv[1]} ≠ ${fileURLToPath(import.meta.url)}) — main() ÇALIŞTIRILMADI.`)
  process.exitCode = 1
}
