/**
 * Sosyal Nabız için debug Chrome'u başlatır.
 *
 * Chrome 136+ varsayılan profilde `--remote-debugging-port`'u engellediği için
 * AYRI, kalıcı bir profil (`.social-chrome-profile/`) ile başlatırız. Bu pencerede
 * Instagram'a bir kez giriş yaparsın; oturum profilde kalıcıdır, sonraki
 * `fetch-social.mjs` çalıştırmaları `connectOverCDP` ile bu canlı oturuma bağlanır.
 *
 * Kullanım:  node scripts/social-chrome.mjs
 * Chrome yolu otomatik bulunur; gerekirse CHROME_PATH env ile geçersiz kıl.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PROFILE_DIR = join(__dirname, '..', '.social-chrome-profile')
const PORT = 9222

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean)

const chromePath = CHROME_CANDIDATES.find((p) => existsSync(p))
if (!chromePath) {
  console.error('[social-chrome] Chrome bulunamadı. CHROME_PATH ile yol ver.')
  process.exit(1)
}

const child = spawn(
  chromePath,
  [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE_DIR}`,
    '--no-first-run',
    '--no-default-browser-check',
    'https://www.instagram.com/',
  ],
  { detached: true, stdio: 'ignore' },
)
child.unref()

console.error(`[social-chrome] Chrome başlatıldı (port ${PORT}, profil: ${PROFILE_DIR})`)
console.error('[social-chrome] Açılan pencerede Instagram\'a GİRİŞ yap (bir kez yeterli).')
console.error('[social-chrome] Sonra:  node scripts/fetch-social.mjs --dry --only agesa,allianz,anadolu-hayat')
