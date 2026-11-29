/**
 * OpenRouter (LLM) yardımcıları — build-time kampanya zenginleştirme için.
 *
 * Tasarım: LLM yalnızca DESTEK katmanıdır. Anahtar yoksa, `--no-llm` verilirse
 * ya da anahtar koşu sırasında KALICI olarak reddedilirse (401/402/403) devre
 * dışı kalır ve tüm fonksiyonlar boş/`null` döner — sezgisel boru hattı tek
 * başına çalışmaya devam eder ve LLM hatası build'i ASLA kırmaz.
 *
 * İstemler/şemalar: llm-prompts.mjs · doğrulayıcılar: llm-validate.mjs.
 * Anahtar `.env.local`/`.env`'den okunur (loadEnv). Model `OPENROUTER_MODEL`.
 *
 * Yerel/OpenAI-uyumlu uç (ör. Ollama, ücretsiz): `LLM_BASE_URL`
 * (ör. http://127.0.0.1:11434/v1) verilirse OpenRouter yerine ona gidilir;
 * anahtar `LLM_API_KEY` (yoksa 'local'), model `LLM_MODEL`, zaman aşımı
 * `LLM_TIMEOUT_MS`. Bkz. `npm run fetch:campaigns:local`.
 */
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dedupeKey } from './dedupe.mjs'
import { sleep } from './core.mjs'
import {
  CAT_LABEL,
  TYPE_LABEL,
  CLASSIFY_SCHEMA,
  CLASSIFY_SYSTEM,
  CLASSIFY_VERSION,
  ANALYZE_SCHEMA,
  ANALYZE_SYSTEM,
  DEDUPE_SCHEMA,
  DEDUPE_SYSTEM,
  DEDUPE_VERSION,
  OVERVIEW_SCHEMA,
  OVERVIEW_SYSTEM,
  SOCIAL_SCHEMA,
  SOCIAL_SYSTEM,
} from './llm-prompts.mjs'
import {
  cleanStr,
  countsGrounded,
  dedupeSummary,
  isCategory,
  isGrounded,
  numbersIn,
  shortenReward,
  stripDates,
  validAction,
  validCategory,
  validIso,
  validType,
} from './llm-validate.mjs'

// Geriye dönük uyumluluk: doğrulayıcılar eskiden buradan dışa aktarılıyordu.
export {
  cleanStr,
  dedupeSummary,
  isGrounded,
  shortenReward,
  stripDates,
  validAction,
  validCategory,
  validIso,
  validType,
}

const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions'
const DEFAULT_MODEL = 'google/gemini-2.5-flash'
const DEFAULT_TIMEOUT_MS = 30_000

let _warnedBase = false

/**
 * Yerel/OpenAI-uyumlu uç (`LLM_BASE_URL`), sondaki / kırpılmış. Yalnız https
 * ya da loopback http kabul edilir — anahtar düz metinle ağa çıkmasın.
 * Geçersizse '' döner (llmConfigured → false, uyarı bir kez).
 */
const customBase = () => {
  const raw = (process.env.LLM_BASE_URL || '').trim().replace(/\/+$/, '')
  if (!raw) return ''
  if (isSafeBase(raw)) return raw
  if (!_warnedBase) {
    _warnedBase = true
    console.warn('\n   (LLM: LLM_BASE_URL yalnız https ya da loopback http olabilir — yok sayıldı)')
  }
  return ''
}

function isSafeBase(url) {
  try {
    const u = new URL(url)
    if (u.protocol === 'https:') return true
    return u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)
  } catch {
    return false // ayrıştırılamayan URL = geçersiz uç (customBase uyarır)
  }
}

/**
 * LLM yapılandırılmış mı? Yerel uçta `LLM_MODEL` ZORUNLU: OpenRouter modeline
 * düşmek yerel sunucuya olmayan bir model yollar ve önbellek anahtarlarını
 * Gemini kayıtlarıyla çakıştırırdı.
 */
function llmConfigured() {
  if (process.env.LLM_BASE_URL) return Boolean(customBase() && process.env.LLM_MODEL)
  return Boolean(process.env.OPENROUTER_API_KEY)
}

/** Sohbet ucu: `LLM_BASE_URL` varsa `<base>/chat/completions`, yoksa OpenRouter. */
export function llmEndpoint() {
  const base = customBase()
  return base ? `${base}/chat/completions` : OPENROUTER_ENDPOINT
}

/** Kullanılacak anahtar; yerel uçta anahtar zorunlu değil ('local'). */
export function llmApiKey() {
  if (customBase()) return process.env.LLM_API_KEY || 'local'
  return process.env.OPENROUTER_API_KEY || ''
}

function timeoutMs() {
  const n = Number(process.env.LLM_TIMEOUT_MS)
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS
}

const DAY_MS = 86_400_000

// Kalem-düzeyi önbellek (classify + dup kararları). Anahtar istem sürümünü
// içerir; TTL OKUMADA uygulanır (eskiden yalnız yazarken budanıyordu → 30 günü
// geçmiş, eski istemle verilmiş kararlar sonsuza dek servis ediliyordu).
const CACHE_FILE = resolve(dirname(fileURLToPath(import.meta.url)), '.cache/classify.json')
const CACHE_TTL_DAYS = 30

/**
 * `.env.local` ve `.env` dosyalarını process.env'e (üzerine yazmadan) yükler.
 * Öncelik: gerçek ortam > .env.local > .env. `export KEY=…` satırları desteklenir.
 */
export function loadEnv(rootDir) {
  for (const name of ['.env.local', '.env']) {
    const file = resolve(rootDir, name)
    if (!existsSync(file)) continue
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
      if (!m || /^\s*#/.test(line)) continue
      let val = m[2].trim()
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1)
      }
      if (process.env[m[1]] === undefined) process.env[m[1]] = val
    }
  }
}

let _disabled = false
let _dead = false // anahtar KALICI reddedildi (401/402/403) → koşunun kalanı sezgisel
let _schemaRejected = false // sağlayıcı json_schema'yı reddetti → sonraki çağrılar json_object
let _cacheDisabled = false
const _stats = { calls: 0, ok: 0, failed: 0 }

export function disableLLM() {
  _disabled = true
}
export function disableCache() {
  _cacheDisabled = true
}

/** LLM kullanılabilir mi? (anahtar var, --no-llm yok, anahtar ölmedi) */
export function llmEnabled() {
  return !_disabled && !_dead && llmConfigured()
}

export function llmModel() {
  if (process.env.LLM_BASE_URL) return process.env.LLM_MODEL || ''
  return process.env.OPENROUTER_MODEL || DEFAULT_MODEL
}

/** Modül durumunu sıfırlar (yalnız testler için — koşular arası durum taşımasın). */
export function resetLlmState() {
  _disabled = false
  _dead = false
  _warnedBase = false
  _schemaRejected = false
  _errCount = 0
  _ungrounded = 0
  _cache = null // bellek-içi önbellek de testler arası taşınmasın
  Object.assign(_stats, { calls: 0, ok: 0, failed: 0 })
}

/** Bu koşunun LLM çağrı istatistiği (kopya). */
export const llmStats = () => ({ ..._stats, dead: _dead })

/**
 * Koşu gerçekten AI-zengin miydi? Anahtarın VAR olması yetmez: çağrıların
 * çoğu başarısızsa (ölü anahtar, kredi bitti) sağlık kapısı bunu "LLM kapalı"
 * sayar — aksi halde AI alanı da sezgisel alanı da boş çıktı yayınlanıyordu.
 */
export function llmHealthy() {
  if (_disabled || _dead || !llmConfigured()) return false
  if (_stats.calls === 0) return true
  return _stats.ok > 0 && _stats.failed / _stats.calls < 0.5
}

// Önbellek IO'su: bozuk/eksik dosya = miss (UYARIYLA — sessiz değil).
let _cache = null
function loadCache() {
  if (_cache) return _cache
  _cache = {}
  if (_cacheDisabled || !existsSync(CACHE_FILE)) return _cache
  try {
    _cache = JSON.parse(readFileSync(CACHE_FILE, 'utf8')) ?? {}
  } catch (err) {
    console.warn(`   (LLM önbelleği okunamadı, yok sayılıyor: ${err?.message || err})`)
    _cache = {}
  }
  return _cache
}
const isFreshEntry = (v) => Boolean(v?.t) && Date.now() - Date.parse(v.t) < CACHE_TTL_DAYS * DAY_MS
function cacheGet(key) {
  const v = loadCache()[key]
  return isFreshEntry(v) ? v : null
}
function cacheSet(key, value) {
  loadCache()[key] = { ...value, t: new Date().toISOString().slice(0, 10) }
}
function saveCache() {
  if (_cacheDisabled) return
  try {
    const keep = Object.fromEntries(Object.entries(loadCache()).filter(([, v]) => isFreshEntry(v)))
    _cache = keep
    mkdirSync(dirname(CACHE_FILE), { recursive: true })
    writeFileSync(CACHE_FILE, JSON.stringify(keep, null, 1))
  } catch (err) {
    console.warn(`   (LLM önbelleği yazılamadı: ${err?.message || err})`)
  }
}

// LLM hataları sessiz değil; spam'e karşı ilk 3 GERÇEK hata loglanır.
let _errCount = 0
const ERR_LOG_LIMIT = 3
function logLlmError(msg) {
  _errCount += 1
  if (_errCount > ERR_LOG_LIMIT) return
  console.warn(`\n   (LLM hatası: ${msg})`)
  if (_errCount === ERR_LOG_LIMIT) console.warn('   (LLM: sonraki hatalar susturulur)')
}

function requestBody(system, user, { maxTokens, schema, schemaName }) {
  const useSchema = Boolean(schema) && !_schemaRejected
  return {
    model: llmModel(),
    temperature: 0,
    max_tokens: maxTokens,
    // Gemini "düşünme" token'ları max_tokens'tan yenir ve JSON'u kesiyordu.
    ...(/gemini/i.test(llmModel()) ? { reasoning: { enabled: false } } : {}),
    // Yerel uçta (Ollama) düşünme modu içeriği boş bırakıyordu → kapat. Ollama'ya
    // özgü; katı bir OpenAI-uyumlu sunucu için LLM_REASONING_EFFORT ile değiştir.
    ...(customBase() ? { reasoning_effort: process.env.LLM_REASONING_EFFORT || 'none' } : {}),
    response_format: useSchema
      ? { type: 'json_schema', json_schema: { name: schemaName, strict: true, schema } }
      : { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  }
}

async function postOnce(apiKey, body) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs())
  try {
    const res = await fetch(llmEndpoint(), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        'http-referer': 'https://github.com/local/kampanya-radari',
        'x-title': 'Kampanya Radari',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (!res.ok) return { status: res.status }
    const data = await res.json()
    return { status: res.status, content: data?.choices?.[0]?.message?.content }
  } finally {
    clearTimeout(timer)
  }
}

// HTTP durumuna göre karar: 'schema' (json_object ile yinele) | 'retry' | 'dead' | 'fail'.
// 408 = OpenRouter'ın üst-akış (model) zaman aşımı — istemci tarafı AbortError gibi
// GEÇİCİDİR ve yeniden denenir.
function classifyStatus(status, usedSchema) {
  if (usedSchema && (status === 400 || status === 422)) return 'schema'
  if (status === 408 || status === 429 || status >= 500) return 'retry'
  if (status === 401 || status === 402 || status === 403) return 'dead'
  return 'fail'
}

/**
 * OpenRouter sohbet ucu — JSON içerik bekler, gevşek ayrıştırır. null = başarısız.
 * `schema` verilirse structured outputs istenir; sağlayıcı reddederse (400/422)
 * json_object ile yinelenir ve bu karar koşu boyunca HATIRLANIR. 401/402/403
 * anahtarı koşunun kalanı için devre dışı bırakır (llmEnabled → false).
 */
export async function chatJSON(system, user, { maxTokens = 700, schema = null, schemaName = 'sonuc' } = {}) {
  const apiKey = llmApiKey()
  if (!apiKey || !llmEnabled()) return null
  _stats.calls += 1
  const lastAttempt = 1
  for (let attempt = 0; attempt <= lastAttempt; attempt++) {
    const usedSchema = Boolean(schema) && !_schemaRejected
    try {
      const { status, content } = await postOnce(apiKey, requestBody(system, user, { maxTokens, schema, schemaName }))
      if (content !== undefined || status < 400) {
        const parsed = parseJsonLoose(content)
        if (parsed !== null) {
          _stats.ok += 1
          return parsed
        }
        // Kesik/format-dışı yanıt: bir hak kaldıysa yeniden dene.
        if (attempt < lastAttempt) {
          await sleep(700)
          continue
        }
        logLlmError('yanıt JSON olarak ayrıştırılamadı (kesik olabilir)')
        break
      }
      const verdict = classifyStatus(status, usedSchema)
      if (verdict === 'schema') {
        // Deneme hakkı YEMEZ; bir kez loglanır (hata bütçesini tüketmez).
        _schemaRejected = true
        attempt -= 1
        console.warn(`\n   (LLM: json_schema reddedildi — HTTP ${status}; json_object'e geçildi)`)
        continue
      }
      if (verdict === 'retry' && attempt < lastAttempt) {
        await sleep(1500)
        continue
      }
      if (verdict === 'dead') {
        _dead = true
        logLlmError(`HTTP ${status} — anahtar geçersiz/yetkisiz ya da kredi bitti; koşunun kalanı sezgisel`)
      } else {
        logLlmError(verdict === 'retry' ? `HTTP ${status} (geçici) — denemeler tükendi` : `HTTP ${status}`)
      }
      break
    } catch (err) {
      if (attempt >= lastAttempt) {
        logLlmError(err?.name === 'AbortError' ? 'zaman aşımı' : err?.message || 'ağ hatası')
      } else {
        await sleep(1000)
      }
    }
  }
  _stats.failed += 1
  return null
}

/** ```json çitlerini ve baş/son gürültüyü tolere ederek JSON ayrıştırır. */
export function parseJsonLoose(s) {
  if (!s || typeof s !== 'string') return null
  let t = s.trim()
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(t)
  if (fence) t = fence[1].trim()
  try {
    return JSON.parse(t)
  } catch {
    /* ilk {...} bloğunu dene */
  }
  const i = t.indexOf('{')
  const j = t.lastIndexOf('}')
  if (i >= 0 && j > i) {
    try {
      return JSON.parse(t.slice(i, j + 1))
    } catch {
      return null
    }
  }
  return null
}

/**
 * Liste düzeyi adayları toplu sınıflandırır. Kalem-düzeyi disk önbelleği:
 * bilinen (istem sürümü, model, insurer, title) yeniden zarlanmaz.
 * @param {Array<{title:string, insurer:string}>} items
 * @returns {Promise<Array<'bes'|'hayat'|'marka'|'diger'|null>>} index-hizalı; null = kararsız
 */
export async function classifyBatch(items) {
  const n = items.length
  if (!n || !llmEnabled()) return new Array(n).fill(null)
  const keyOf = (it) => `c${CLASSIFY_VERSION}|${llmModel()}|${it.insurer}|${it.title}`
  const result = items.map((it) => {
    const hit = cacheGet(keyOf(it))
    return hit && isCategory(hit.c) ? hit.c : null
  })
  const unknown = result.flatMap((r, i) => (r === null ? [i] : []))
  if (!unknown.length) return result
  const lines = unknown.map((orig, k) => `${k}. [${items[orig].insurer}] ${items[orig].title}`).join('\n')
  const out = await chatJSON(CLASSIFY_SYSTEM, `Kampanyalar:\n${lines}`, {
    // Sabit taban marjı + kalem başına pay: kesik-JSON riskine karşı cömert.
    maxTokens: 200 + unknown.length * 16,
    schema: CLASSIFY_SCHEMA,
    schemaName: 'siniflandirma',
  })
  const answered = Array.isArray(out?.items) ? out.items : []
  let wrote = false
  const final = [...result]
  for (const e of answered) {
    const k = Number(e?.i)
    const c = String(e?.c || '').toLowerCase()
    if (Number.isInteger(k) && k >= 0 && k < unknown.length && isCategory(c)) {
      final[unknown[k]] = c
      cacheSet(keyOf(items[unknown[k]]), { c })
      wrote = true
    }
  }
  if (wrote) saveCache()
  return final
}

// LLM'e yargılatılan kayıt metni (sıra numarası HARİÇ) — önbellek anahtarının da tabanı.
const dupRecordText = (c) => {
  const dr = c.startDate || c.endDate ? `${c.startDate || '?'}→${c.endDate || '?'}` : 'tarihsiz'
  const host = (c.sourceName || '').replace(/^www\./, '')
  const reward = (c.reward || c.metric || '').slice(0, 120)
  const summary = (c.summary || '').slice(0, 120)
  return `[tür:${c.type || '-'}] "${c.name || c.title}" · ürün:${c.product || '-'} · ödül:${reward} · özet:${summary} · ${dr} · kaynak:${host}`
}
const dupRecordLine = (c, i) => `${i}. ${dupRecordText(c)}`

/**
 * Kaydın KARARLI kimliği: kazınan başlık + kaynak URL + tarihler + tür + ödül/metrikteki
 * sayılar. AI serbest metni (ad, ödül cümlesi, özet) BİLİNÇLİ OLARAK DIŞARIDA: her koşuda
 * önbelleksiz yeniden üretilir; anahtara girince önbellek neredeyse hiç isabet etmiyor,
 * "aynı" kararı koşudan koşuya değişip birleşik kampanya görünüp kayboluyordu. Bedeli:
 * yalnız ifadesi değişen (sayısı/tarihi/başlığı aynı) kayıtta 30 günlük eski karar kullanılır.
 */
const dupFingerprint = (c) => {
  const nums = [...numbersIn(`${c.reward ?? ''} ${c.metric ?? ''}`)].sort((a, b) => a - b).join(',')
  return [c.title, c.sourceUrl, c.startDate, c.endDate, c.type, nums].map((v) => v ?? '').join('|')
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
// Kararlı küme sırası: dedupeKey, eşitlikte kararlı kimlik (kaynak URL'yi de içerir).
const byClusterOrder = (a, b) => cmp(dedupeKey(a), dedupeKey(b)) || cmp(dupFingerprint(a), dupFingerprint(b))

/**
 * "Aynı kampanya mı?" kararının önbellek anahtarı. Her kaydın KARARLI kimliğinin
 * (dupFingerprint) özetini taşır: dedupeKey ay/yıl/sayıyı attığından "Haziran BES"
 * ile "Temmuz BES" aynı anahtara düşüyor, içerik değişse de 30 gün eski "aynı"
 * kararı farklı bir kampanyayı birleştirip GİZLİYORDU.
 */
function dupCacheKey(sorted) {
  const content = createHash('sha1').update(sorted.map(dupFingerprint).join('\n')).digest('hex').slice(0, 12)
  return `dup${DEDUPE_VERSION}|${llmModel()}|${sorted.map(dedupeKey).join('+')}|${content}`
}

// Çıktı geçerli bölünme mü: 0..n-1 her indeks TAM BİR KEZ. Değilse birleştirme yok.
function isValidPartition(groups, n) {
  const flat = groups.flat()
  if (flat.length !== n) return false
  const set = new Set(flat)
  if (set.size !== n) return false
  for (let i = 0; i < n; i++) if (!set.has(i)) return false
  return true
}

async function judgeCluster(sorted) {
  const lines = sorted.map((c, i) => dupRecordLine(c, i)).join('\n')
  const out = await chatJSON(DEDUPE_SYSTEM, `Kampanyalar (aynı sigortacı, örtüşen dönem):\n${lines}`, {
    maxTokens: 120 + sorted.length * 24,
    schema: DEDUPE_SCHEMA,
    schemaName: 'yinelenenler',
  })
  const g = out?.groups
  return Array.isArray(g) && isValidPartition(g, sorted.length) ? g : null
}

/**
 * Aday kümelerini (blockCandidates çıktısı) tahkim eder; AYNI olduğu onaylanan
 * kayıt gruplarını (≥2) döndürür. Küme önce kararlı biçimde SIRALANIR: önbellek
 * yanıtı küme-içi KONUMLARDIR — sırasız kümede site yeniden sıralanınca eski
 * konumlar başka kayıtları gösterip yanlış kampanyaları birleştiriyordu. Önbellek
 * anahtarı yargılanan içeriğe bağlıdır (dupCacheKey).
 * @param {Array<Array<object>>} clusters
 * @returns {Promise<Array<Array<object>>>}
 */
export async function sameCampaignBatch(clusters) {
  if (!llmEnabled() || !clusters?.length) return []
  const sameGroups = []
  let wrote = false
  for (const cluster of clusters) {
    if (!cluster || cluster.length < 2) continue
    const sorted = [...cluster].sort(byClusterOrder)
    const cacheKey = dupCacheKey(sorted)
    let groups = cacheGet(cacheKey)?.g
    if (!Array.isArray(groups)) {
      groups = await judgeCluster(sorted)
      if (groups) {
        cacheSet(cacheKey, { g: groups })
        wrote = true
      } else {
        groups = [] // geçersiz çıktı → güvenli taraf: birleştirme yok
      }
    }
    for (const grp of groups) {
      if (grp.length >= 2) sameGroups.push(grp.map((idx) => sorted[idx]).filter(Boolean))
    }
  }
  if (wrote) saveCache()
  return sameGroups
}

// Kaynakta geçmeyen sayı taşıyan AI metni düşürülür ("uydurma yok" sözleşmesinin
// KOD karşılığı — eskiden yalnız istemde yazılıydı). Sayaç koşu sonunda raporlanır.
let _ungrounded = 0
export const ungroundedCount = () => _ungrounded
const grounded = (value, body) => {
  if (value === undefined || isGrounded(value, body)) return value
  _ungrounded += 1
  return undefined
}

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const ACTION_MAX_CHARS = 160

/**
 * Ham analiz çıktısını doğrular (SAF — ağ yok). Serbest metin taşıyan HER alan
 * (name/product/reward/action/summary/metric) kaynağa karşı denetlenir: uydurma
 * tutar yalnız ödülde değil başlık ve özette de çıkıyordu (ödül düşünce aynı sayı
 * kart başlığından yayınlanıyordu). Özet tekrarı YAYINLANAN ödüle karşı ölçülür —
 * düşürülmüş ödül kartta görünmez, ona benzeyen dayanaklı özet gizlenmez.
 */
function normalizeAnalysis(out, source) {
  const ground = (v) => grounded(v, source)
  const reward = ground(shortenReward(out.reward))
  return {
    name: ground(cleanStr(out.name, 80)),
    product: ground(cleanStr(out.product, 80)),
    // Kategori DETAYDAN; geçersizse undefined (mevcut sınıflandırma kalır).
    category: validCategory(out.category),
    type: validType(out.type),
    reward,
    // action: emir kipi, kısa; tarih/tutar ifadeleri ÖNCE temizlenir, SONRA kısaltılır
    // (önce 160'ta kesince tutar yarıda kalıp "… Pazarama'da minimum…" artığı kalıyordu).
    action: ground(cleanStr(validAction(stripDates(cleanStr(out.action, Infinity))), ACTION_MAX_CHARS)),
    summary: dedupeSummary(ground(cleanStr(out.summary, 160)), reward),
    // metric "%5" gibi 2 karakter olabilir.
    metric: ground(cleanStr(out.metric, 48, 2)),
    startDate: validIso(out.startDate),
    endDate: validIso(out.endDate),
  }
}

/**
 * Detay metnini tam analiz eder: ad/ürün/kategori/tür/ödül/aksiyon/özet/metrik/tarih.
 * @returns {Promise<object|null>} `{}` = analiz edilecek bir şey yok / LLM kapalı;
 *   `null` = LLM bu kayıtta BAŞARISIZ (5xx/429/zaman aşımı/kesik JSON/ölü anahtar) —
 *   çağıran kaydı işaretler (carryForward dünkü AI alanlarını taşır). Geçersiz/uydurma
 *   alanlar undefined.
 */
export async function analyzeCampaign({ insurer, title, category, text }) {
  if (!llmEnabled() || !text) return {}
  const body = String(text).replace(/\s+/g, ' ').trim().slice(0, 6000)
  if (body.length < 20) return {}
  const hint = category ? `Ön sınıflandırma: ${category}.\n` : ''
  const out = await chatJSON(
    ANALYZE_SYSTEM,
    `Şirket: ${insurer}\nBaşlık: ${title}\n${hint}\nDETAY METNİ:\n${body}`,
    // maxTokens 1000: uzun detayda Gemini çıktıyı kesip boş alan bırakıyordu.
    { maxTokens: 1000, schema: ANALYZE_SCHEMA, schemaName: 'analiz' },
  )
  if (!isPlainObject(out)) return null
  return normalizeAnalysis(out, `${title} ${body}`)
}

const formatTry = (n) => new Intl.NumberFormat('tr-TR').format(n)

function overviewFactBlock(facts) {
  const typeLine = Object.entries(facts.typeCounts || {})
    .map(([k, v]) => `${TYPE_LABEL[k] || k}: ${v}`)
    .join(', ')
  // En yüksek değerli ödül — KESİN, yalnız ₺; üstün ödül iddiasının tek dayanağı.
  const tr = facts.topReward
  const rewardLine = tr
    ? `- En yüksek değerli ödül: ₺${formatTry(tr.amount)} — ${tr.insurer} ("${tr.name}", tür: ${TYPE_LABEL[tr.type] || 'Diğer'})`
    : '- En yüksek değerli ödül: yok (₺ tutarlı ödül bulunmuyor)'
  const ti = facts.topInsurer
  const leaders = ti ? [ti.insurer, ...(ti.tiedWith ?? [])] : []
  const topLine = !ti
    ? ''
    : leaders.length > 1
      ? `- En çok kampanyalı firma: ${leaders.join(', ')} (eşit, ${ti.count}'er kampanya)`
      : `- En çok kampanyalı firma: ${ti.insurer} (${ti.count})`
  return [
    `- Aktif kampanyalı firma sayısı: ${facts.companies ?? '-'}`,
    topLine,
    rewardLine,
    `- Bu ay başlayan kampanya: ${facts.startedThisMonth ?? 0}`,
    `- Önümüzdeki 1 haftada sonlanacak kampanya: ${facts.endingThisWeek ?? 0}`,
    typeLine ? `- Tür dağılımı: ${typeLine}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

const overviewLine = (c, i) => {
  const cat = CAT_LABEL[c.category] || 'BES'
  const tip = TYPE_LABEL[c.type] || 'Diğer'
  const dr = c.endDate ? `bitiş ${c.endDate}` : 'güncel'
  const reward = c.reward || c.metric || c.summary || ''
  return `${i + 1}. [${cat}/${tip}] ${c.insurer} — ${c.name || c.title}${reward ? ` · ${reward}` : ''} · ${dr}`
}

// LLM'e verilen KESİN sayımlar (overviewFactBlock'taki alanlar + kampanya adedi + eşit
// lider sayısı). Paragraftaki her sayım ("12 firma", "30 kampanya", "(15)") bunlardan biri
// olmalı — ISO bitiş günleri ya da ödül rakamları bir sayımı dayanaklı KILMAZ.
function overviewCounts(facts, campaignCount) {
  const ti = facts.topInsurer
  const values = [
    facts.companies,
    ti?.count,
    ti ? 1 + (ti.tiedWith?.length ?? 0) : undefined,
    facts.startedThisMonth ?? 0,
    facts.endingThisWeek ?? 0,
    ...Object.values(facts.typeCounts || {}),
    campaignCount,
  ]
  return new Set(values.filter(Number.isFinite))
}

/**
 * Tüm (devam eden) kampanyalar için tek paragraflık genel özet. `facts` JS'te
 * hesaplanan kesin sayıları taşır (computeOverviewFacts). Paragraftaki her sayı
 * (≥10) LLM'e verilen Verilere/kampanya satırlarına, her SAYIM ise yalnız kesin
 * sayımlara (overviewCounts) dayanmalı; dayanaksız sayı taşıyan paragraf
 * YAYINLANMAZ (null → arayüz LLM'siz özet çiplerini gösterir).
 * @returns {Promise<string|null>}
 */
export async function summarizeOverview(campaigns, facts = {}) {
  if (!llmEnabled() || !campaigns?.length) return null
  const lines = campaigns.map(overviewLine).join('\n')
  const prompt = `Veriler:\n${overviewFactBlock(facts)}\n\nKampanyalar (${campaigns.length} adet):\n${lines}`
  const out = await chatJSON(OVERVIEW_SYSTEM, prompt, {
    maxTokens: 460,
    schema: OVERVIEW_SCHEMA,
    schemaName: 'genel_ozet',
  })
  const cleaned = cleanStr(out?.overview, 760)
  const countsOk = !cleaned || countsGrounded(cleaned, overviewCounts(facts, campaigns.length))
  const overview = countsOk ? grounded(cleaned, prompt) : undefined
  if (cleaned && !countsOk) _ungrounded += 1
  if (cleaned && !overview) console.warn('   (LLM: genel özet Verilerde olmayan sayı/sayım içeriyor — yayınlanmadı)')
  return overview ?? null
}

/**
 * Ham LLM çıktısını kanonik sosyal-analiz şekline indirger (SAF — ağ yok).
 * Geçersiz/boş girdi → {}.
 */
export function normalizeSocialAnalysis(out) {
  if (!out || typeof out !== 'object') return {}
  const themes = Array.isArray(out.themes)
    ? out.themes.map((t) => cleanStr(t, 30)).filter(Boolean).slice(0, 5)
    : []
  return {
    topic: cleanStr(out.topic, 80) ?? null,
    isCampaign: Boolean(out.isCampaign),
    campaignSummary: cleanStr(out.campaignSummary, 160) ?? null,
    tone: cleanStr(out.tone, 40) ?? null,
    themes,
    hasOffer: Boolean(out.hasOffer),
    // Sözleşme: para ₺ önekiyle ("50.000 TL" → "₺50.000").
    offerDetail: cleanStr(out.offerDetail, 120)?.replace(/(\d[\d.,]*)\s*TL\b/g, '₺$1') ?? null,
    cta: cleanStr(out.cta, 110) ?? null,
  }
}

/**
 * Bir Instagram gönderisini caption + görselle analiz eder (multimodal).
 * Sayısal denetim (isGrounded) BİLİNÇLİ OLARAK YOK: rakam çoğu kez yalnız
 * görselde yazılıdır; caption'a karşı denetlemek doğru teklifleri silerdi.
 * @param {{insurer?:string, caption?:string, imageUrl?:string}} post
 * @returns {Promise<object|null>} normalizeSocialAnalysis çıktısı; `{}` = analiz
 *   edilecek içerik yok; `null` = analiz YAPILAMADI (LLM kapalı/öldü/çağrı başarısız)
 *   — çağıran önceki analizi korumalı, "analiz edildi, kampanya yok" saymamalı.
 */
export async function analyzeSocialPost({ insurer, caption, imageUrl }) {
  const cap = String(caption || '').replace(/\s+/g, ' ').trim().slice(0, 2000)
  if (!cap && !imageUrl) return {}
  if (!llmEnabled()) return null
  const userContent = [
    {
      type: 'text',
      text: `Şirket: ${insurer || '-'}\nGönderi açıklaması (caption):\n${cap || '(açıklama yok)'}`,
    },
  ]
  if (imageUrl) userContent.push({ type: 'image_url', image_url: { url: imageUrl } })
  const out = await chatJSON(SOCIAL_SYSTEM, userContent, {
    maxTokens: 500,
    schema: SOCIAL_SCHEMA,
    schemaName: 'sosyal',
  })
  return isPlainObject(out) ? normalizeSocialAnalysis(out) : null
}
