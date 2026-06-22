#!/usr/bin/env node
/**
 * Sınıflandırma eval harness'ı — `npm run eval:llm`
 *
 * scripts/eval/golden.json'daki etiketli başlıklarla iki sınıflandırıcıyı ölçer:
 *   1) Heuristik `classify()` — deterministik, ücretsiz, her zaman koşar.
 *   2) LLM `classifyBatch` — yalnız anahtar varsa (tek toplu çağrı, ~cent).
 *
 * Rapor modu: confusion matrix + yanlış listesi basar, exit 0. İsteğe bağlı
 * `--gate 0.9` YALNIZ deterministik heuristik için eşik koyar (LLM tarafına
 * eşik yok — koşudan koşuya oynayabilir, kapı flaky olur).
 * `--no-llm` LLM ayağını atlar. Önbellek devre dışı: eval MODELİ ölçer.
 *
 * Kapsam dürüstlüğü: yalnız LİSTE-düzeyi sınıflandırma ölçülür (başlık + def);
 * zenginleştirme-sonrası eleme (ödül/özet metniyle) kapsam dışıdır.
 */
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classify } from './classify.mjs'
import { loadEnv, llmEnabled, llmModel, classifyBatch, disableCache } from './llm.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv(resolve(__dirname, '..'))
disableCache() // eval önbelleği değil modeli ölçer

const argv = process.argv.slice(2)
const NO_LLM = argv.includes('--no-llm')
const gateIdx = argv.findIndex((a) => a === '--gate' || a.startsWith('--gate='))
const GATE =
  gateIdx === -1
    ? null
    : Number(argv[gateIdx].includes('=') ? argv[gateIdx].split('=')[1] : argv[gateIdx + 1])

const golden = JSON.parse(readFileSync(resolve(__dirname, 'eval/golden.json'), 'utf8'))
const CATS = ['bes', 'hayat', 'marka', 'diger']

function report(name, preds) {
  const confusion = {}
  let correct = 0
  const misses = []
  golden.forEach((g, i) => {
    const p = preds[i] ?? '(null)'
    confusion[g.expected] ??= {}
    confusion[g.expected][p] = (confusion[g.expected][p] || 0) + 1
    if (p === g.expected) correct += 1
    else misses.push({ ...g, got: p })
  })
  const acc = correct / golden.length
  console.log(`\n— ${name}: doğruluk %${(acc * 100).toFixed(1)} (${correct}/${golden.length})`)
  console.log(`   beklenen↓/tahmin→  ${CATS.concat('(null)').map((c) => c.padEnd(7)).join(' ')}`)
  for (const e of CATS) {
    const row = CATS.concat('(null)')
      .map((p) => String(confusion[e]?.[p] || 0).padEnd(7))
      .join(' ')
    console.log(`   ${e.padEnd(18)} ${row}`)
  }
  if (misses.length) {
    console.log('   yanlışlar:')
    for (const m of misses) {
      console.log(
        `    - "${m.title.slice(0, 64)}" beklenen=${m.expected} tahmin=${m.got}` +
          (m.note ? `  [${m.note}]` : ''),
      )
    }
  }
  return acc
}

// 1) Heuristik — üretimdeki çağrı bağlamıyla aynı: classify(title, slug, def)
const heuristicAcc = report(
  'Heuristik classify()',
  golden.map((g) => classify(g.title, '', g.def || 'bes')),
)

// 2) LLM — üretimdeki classifyBatch ile aynı prompt/parse yolu
if (!NO_LLM && llmEnabled()) {
  const preds = await classifyBatch(
    golden.map((g) => ({ title: g.title, insurer: g.insurer || 'Test' })),
  )
  report(`LLM classifyBatch (${llmModel()})`, preds)
} else {
  console.log('\n(LLM değerlendirmesi atlandı — anahtar yok ya da --no-llm)')
}

if (GATE != null && Number.isFinite(GATE) && heuristicAcc < GATE) {
  console.error(
    `\nKapı: heuristik doğruluk %${(heuristicAcc * 100).toFixed(1)} < eşik %${(GATE * 100).toFixed(0)}`,
  )
  process.exitCode = 1
}
