/**
 * Sosyal Nabız verisi üzerinde saf (immutable) yardımcılar.
 * Hiçbir fonksiyon girdiyi değiştirmez; her zaman yeni dizi/değer döndürür.
 * Tasarım kararları gerçek veriden türedi (bkz. tasarım spec'i §0): tonların
 * %65'i "bilgilendirici" → nötr; renk yalnız anlam taşıyan sinyallerde parlar.
 */
import { withPossessive } from './tr-suffix.js'

/** Ton → sinyal renk token'ı (TEK KAYNAK). Yalnız anlam taşıyan tonlar parlar;
 *  tanımsız ton = NÖTR (kart sol-aksanı --line-bright kalır). */
export const TONE_SIGNAL = {
  'satış/kampanya': 'amber',
  kutlama: 'teal',
  duygusal: 'coral',
  anma: 'coral',
  sponsorluk: 'violet',
  // bilgilendirici / farkındalık / eğlenceli → tanımsız = nötr
}

/** Ton görüntü sırası (rail/filtre için kararlı). */
export const TONE_ORDER = [
  'satış/kampanya',
  'kutlama',
  'bilgilendirici',
  'farkındalık',
  'duygusal',
  'sponsorluk',
  'anma',
  'eğlenceli',
]

/** Ton etiketleri (filtre <select> görünümü için baş harf büyük). */
export const TONE_LABELS = {
  'satış/kampanya': 'Satış / kampanya',
  kutlama: 'Kutlama',
  bilgilendirici: 'Bilgilendirici',
  farkındalık: 'Farkındalık',
  duygusal: 'Duygusal',
  sponsorluk: 'Sponsorluk',
  anma: 'Anma',
  eğlenceli: 'Eğlenceli',
}

/** Tema agregasyonunda atlanan aşırı-jenerik temalar (çapraz-firma keşif değeri
 *  düşük; "sigorta" her firmada geçer). Konservatif tutulur. */
export const GENERIC_THEMES = new Set(['sigorta'])

const WEEK_MS = 7 * 86_400_000
const DAY_MS = 86_400_000

/** İncelenecek/gösterilecek gönderi penceresi (gün). Yalnız son bu kadar günün
 *  gönderileri sayıma ve akışa girer. */
export const WINDOW_DAYS = 45

/**
 * Gönderileri son `days` güne kırpar (eski gönderiler elenir). Tarihsiz gönderi
 * korunur (savunmacı). Saf — girdiyi değiştirmez.
 * @param {Array} posts
 * @param {number} [days]
 * @param {number} [nowMs]
 * @returns {Array}
 */
export function filterByWindow(posts, days = WINDOW_DAYS, nowMs = Date.now()) {
  const cutoff = nowMs - days * DAY_MS
  return posts.filter((p) => {
    if (!p.timestamp) return true
    const t = Date.parse(p.timestamp)
    return Number.isNaN(t) || t >= cutoff
  })
}

/**
 * Pencerenin referans anı: sosyal verinin DERLENME anı (yoksa/bozuksa şimdi).
 * Gönderiler build'de çekilir; pencere ziyaret anına göre kayarsa birkaç hafta
 * sonra bölüm tamamen boşalıyordu. Derleme anı gelecekteyse (saat kayması)
 * şimdiye kırpılır.
 * @param {string|null|undefined} generatedAt
 * @param {number} [nowMs]
 * @returns {number}
 */
export function socialAnchorMs(generatedAt, nowMs = Date.now()) {
  const t = Date.parse(generatedAt ?? '')
  return Number.isNaN(t) ? nowMs : Math.min(t, nowMs)
}

/**
 * Bölümün GERÇEKTEN gösterdiği gönderiler: hesaplar düzleştirilir ve derleme
 * anına sabitli pencereye kırpılır. Sosyal Nabız, PDF raporu ve başlıktaki
 * sinyal sayacı aynı kümeyi bu fonksiyondan alır (sayılar birbirini tutar).
 * @param {ReadonlyArray<object>} accounts
 * @param {Map<string,{name:string,short:string}>} insurerMap
 * @param {number} anchorMs  socialAnchorMs(...)
 * @param {number} [days]
 * @returns {Array<object>}
 */
export function windowPosts(accounts, insurerMap, anchorMs, days = WINDOW_DAYS) {
  return filterByWindow(flattenPosts(accounts, insurerMap), days, anchorMs)
}

/** Görsel çekmeye izin verilen ek origin'ler (CSP img-src ile hizalı; şu an
 *  yalnız aynı origin — fbcdn imzalı URL'leri CSP engeller ve süreleri dolar). */
export const MEDIA_ALLOWED_ORIGINS = Object.freeze([])

/**
 * Gönderi görselinin YÜKLENEBİLİR adresi ya da null. Dış (ör. fbcdn) adres CSP
 * tarafından engellenir ve imzası zamanla geçersizleşir → istek hiç atılmaz,
 * kart monogram yer tutucusuna düşer. Aynı origin (self-hosted küçük görsel) ve
 * `data:` görselleri kullanılır.
 * @param {{thumbnailUrl?:string|null, mediaUrl?:string|null}} post
 * @param {string} origin  ör. window.location.origin
 * @returns {string|null}
 */
export function mediaSrcOf(post, origin) {
  const src = post?.thumbnailUrl || post?.mediaUrl
  if (typeof src !== 'string' || !src.trim()) return null
  if (src.startsWith('data:image/')) return src
  try {
    const url = new URL(src, origin)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (url.origin === origin || MEDIA_ALLOWED_ORIGINS.includes(url.origin)) return url.href
    return null
  } catch {
    // Ayrıştırılamayan adres: görsel isteği atılmaz, yer tutucu çizilir.
    return null
  }
}

/** insurers.js TRACKED_INSURERS → Map(slug → {name, short}). */
export function insurerMapFrom(insurers) {
  return new Map((insurers || []).map((i) => [i.slug, { name: i.name, short: i.short }]))
}

/** caption'ın ilk cümlesini (en çok 90 krk) döndürür — analiz topic'i eksikse fallback. */
function firstSentence(caption) {
  const t = String(caption || '').replace(/\s+/g, ' ').trim()
  if (!t) return null
  const s = t.split(/(?<=[.!?])\s/)[0] || t
  return s.length > 90 ? s.slice(0, 89).trimEnd() + '…' : s
}

/** analysis'i savunmacı kanonik şekle indirger (null/eksik alanlar güvenli). */
function normalizeAnalysis(post) {
  const a = post.analysis || {}
  return {
    topic: a.topic || firstSentence(post.caption),
    isCampaign: Boolean(a.isCampaign),
    campaignSummary: a.campaignSummary || null,
    tone: a.tone || null,
    themes: Array.isArray(a.themes) ? a.themes.filter(Boolean) : [],
    hasOffer: Boolean(a.hasOffer),
    offerDetail: a.offerDetail || null,
    cta: a.cta || null,
  }
}

/**
 * Hesap dizisini düz post listesine açar; her post'a firma bağlamı eklenir ve
 * analysis savunmacı doldurulur. Girdiyi değiştirmez.
 * @param {ReadonlyArray<object>} accounts
 * @param {Map<string,{name:string,short:string}>} [insurerMap]
 * @returns {Array<object>} PulsePost[]
 */
export function flattenPosts(accounts, insurerMap = new Map()) {
  const out = []
  // Savunmacı tekilleştirme: ortak handle (qnb) iki slug altında AYNI gönderiyi
  // taşırsa feed'de çift çıkmasın (kaynak fetch-social.mjs zaten birleştirir;
  // bu render katmanı güvencesi + sayım şişmesini önler).
  const seen = new Set()
  for (const acc of accounts || []) {
    const ins = insurerMap.get(acc.slug)
    for (const post of acc.posts || []) {
      const key = post.permalink || `${acc.slug}-${post.shortcode}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({
        ...post,
        analysis: normalizeAnalysis(post),
        slug: acc.slug,
        insurer: ins?.name || acc.slug,
        short: ins?.short || ins?.name || acc.slug,
        instagram: acc.instagram,
        profileUrl: acc.profileUrl,
        verified: Boolean(acc.verified),
        followers: acc.followers ?? null,
      })
    }
  }
  return out
}

/** ISO zaman damgasının nowMs'e tazelik puanı: ≤48s +300, ≤7g +150, ≤30g +50. */
function freshnessScore(timestamp, nowMs) {
  if (!timestamp) return 0
  const t = Date.parse(timestamp)
  if (Number.isNaN(t)) return 0
  const age = nowMs - t
  if (age <= 2 * DAY_MS) return 300
  if (age <= WEEK_MS) return 150
  if (age <= 30 * DAY_MS) return 50
  return 0
}

/**
 * Bir post'un önem skoru (karşılaştırıcı değil — skor; test edilebilir).
 * isCampaign +1000 · hasOffer +400 · min(likeCount,600)/2 · tazelik.
 * @returns {number}
 */
export function scorePost(post, nowMs = Date.now()) {
  const a = post.analysis || {}
  let s = 0
  if (a.isCampaign) s += 1000
  if (a.hasOffer && a.offerDetail) s += 400
  s += Math.min(post.likeCount || 0, 600) / 2
  s += freshnessScore(post.timestamp, nowMs)
  return s
}

/** Önem-sıralı yeni dizi (skor DESC; eşitlikte timestamp DESC, kararlı). */
export function rankPosts(posts, nowMs = Date.now()) {
  return [...posts]
    .map((p) => ({ p, s: scorePost(p, nowMs), t: Date.parse(p.timestamp || 0) || 0 }))
    .sort((a, b) => b.s - a.s || b.t - a.t)
    .map((x) => x.p)
}

/**
 * Yeniden eskiye (timestamp DESC) sıralı yeni dizi; tarihsizler sona. Kararlı.
 * Akışın VARSAYILAN sırası budur — "Tümü" gerçek bir karışım göstersin (kampanya
 * önceliği skorla en üste toplayıp diğerlerini gizlemesin). Kampanya yine rozetli
 * + "Kampanya" filtresiyle erişilebilir.
 * @param {Array} posts
 * @returns {Array}
 */
export function sortByRecency(posts) {
  return [...posts]
    .map((p, i) => ({ p, i, t: Date.parse(p.timestamp || '') }))
    .sort((a, b) => {
      const at = Number.isNaN(a.t) ? -Infinity : a.t
      const bt = Number.isNaN(b.t) ? -Infinity : b.t
      return bt - at || a.i - b.i
    })
    .map((x) => x.p)
}

/**
 * Tema frekansı: tüm analysis.themes[] sayılır, jenerikler ayıklanır.
 * Sıralama: count DESC, sonra theme.localeCompare(other,'tr') (deterministik tiebreak).
 * @returns {Array<{theme:string,count:number,pct:number}>}
 */
export function themeFrequency(posts, limit = 6) {
  const counts = new Map()
  for (const p of posts) {
    for (const theme of p.analysis?.themes || []) {
      const key = String(theme).trim()
      if (!key || GENERIC_THEMES.has(key.toLocaleLowerCase('tr'))) continue
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  const sorted = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr'),
  )
  const max = sorted.length ? sorted[0][1] : 1
  return sorted
    .slice(0, limit)
    .map(([theme, count]) => ({ theme, count, pct: Math.round((count / max) * 100) }))
}

/** Benzersiz tema sayısı (jenerikler hariç) — "+N tema daha" için. */
export function uniqueThemeCount(posts) {
  const set = new Set()
  for (const p of posts) {
    for (const theme of p.analysis?.themes || []) {
      const key = String(theme).trim()
      if (key && !GENERIC_THEMES.has(key.toLocaleLowerCase('tr'))) set.add(key)
    }
  }
  return set.size
}

/**
 * Ton dağılımı, TONE_ORDER sırasıyla; sıfır-sayılı tonlar atlanır.
 * @returns {Array<{tone:string,label:string,count:number,pct:number,signal:string|null}>}
 */
export function toneDistribution(posts) {
  const counts = new Map()
  for (const p of posts) {
    const tone = p.analysis?.tone
    if (!tone) continue
    counts.set(tone, (counts.get(tone) ?? 0) + 1)
  }
  const max = Math.max(1, ...counts.values())
  const ordered = [...TONE_ORDER, ...[...counts.keys()].filter((t) => !TONE_ORDER.includes(t))]
  return ordered
    .filter((tone) => counts.has(tone))
    .map((tone) => ({
      tone,
      label: TONE_LABELS[tone] || tone,
      count: counts.get(tone),
      pct: Math.round((counts.get(tone) / max) * 100),
      signal: TONE_SIGNAL[tone] || null,
    }))
}

/** Kampanya postları (analysis.isCampaign === true). Girdi sırasını korur. */
export function allCampaignPosts(posts) {
  return posts.filter((p) => p.analysis?.isCampaign)
}

/**
 * Filtre zinciri (immutable).
 * @param {Array} posts
 * @param {{onlyCampaign?:boolean, tone?:string, theme?:string}} [opts]
 * @returns {Array}
 */
export function filterPosts(posts, { onlyCampaign = false, tone = 'all', theme = 'all' } = {}) {
  return posts.filter((p) => {
    if (onlyCampaign && !p.analysis?.isCampaign) return false
    if (tone !== 'all' && p.analysis?.tone !== tone) return false
    if (theme !== 'all' && !(p.analysis?.themes || []).includes(theme)) return false
    return true
  })
}

/**
 * Rail + sentez için ham olgular (saf, türetme).
 * @returns {{totalPosts:number, accountCount:number, campaignCount:number,
 *   topTheme:{theme:string,count:number}|null, campaignTonePct:number,
 *   topAccounts:string[]}}
 */
export function synthesisFacts(posts, nowMs = Date.now()) {
  const totalPosts = posts.length
  const campaignCount = posts.filter((p) => p.analysis?.isCampaign).length
  const slugs = new Set(posts.map((p) => p.slug))
  const tf = themeFrequency(posts, 1)
  // "En aktif" = son 7 günde en çok paylaşan firma (eşitlikte en yeni post).
  const activity = new Map() // slug → {name, recent7, latest}
  for (const p of posts) {
    const t = Date.parse(p.timestamp || 0) || 0
    // Kısa ad kullan ("Allianz" vs "Allianz Yaşam ve Emeklilik") — cümlede
    // "ve Emeklilik ve …" tekrarını önler.
    const cur = activity.get(p.slug) || { name: p.short || p.insurer, recent7: 0, latest: 0 }
    if (nowMs - t <= WEEK_MS) cur.recent7 += 1
    if (t > cur.latest) cur.latest = t
    activity.set(p.slug, cur)
  }
  const topAccounts = [...activity.values()]
    .sort((a, b) => b.recent7 - a.recent7 || b.latest - a.latest)
    .slice(0, 2)
    .map((a) => a.name)
  return {
    totalPosts,
    accountCount: slugs.size,
    campaignCount,
    topTheme: tf[0] ? { theme: tf[0].theme, count: tf[0].count } : null,
    campaignTonePct: totalPosts ? Math.round((campaignCount / totalPosts) * 100) : 0,
    topAccounts,
  }
}

/**
 * Deterministik şablon sentez cümlesi (runtime LLM YOK). Eksik olguda zarif kısalır.
 *
 * Veri bayatsa (`asOf` verilir) cümle GEÇMİŞ zamana geçer ve "en aktif" iddiası
 * derleme tarihine bağlanır: "en aktif" = derleme anından geriye 7 gün
 * (synthesisFacts) — aylar sonra şimdiki zamanla söylenirse canlı bir iddia gibi
 * okunuyordu.
 * @param {ReturnType<typeof synthesisFacts>|null} facts
 * @param {{asOf?: string|null}} [opts]  bayat veride derleme tarihi (ör. "28 Haz 2026")
 * @returns {string}
 */
export function synthesisSentence(facts, { asOf = null } = {}) {
  if (!facts || !facts.totalPosts) return ''
  const past = Boolean(asOf)
  const parts = [
    `${facts.totalPosts} gönderiden ${withPossessive(facts.campaignCount)} kampanya ${
      past ? 'sinyaliydi' : 'sinyali'
    }.`,
  ]
  const accounts = (facts.topAccounts ?? []).slice(0, 2)
  if (accounts.length > 0) {
    const who = accounts.join(' ve ')
    parts.push(past ? `${asOf} öncesindeki haftada ${who} en aktifti.` : `${who} en aktif.`)
  }
  // Tema sayımı tüm pencereyi kapsar (yalnız "bu hafta" değil) — iddia buna göre.
  if (facts.topTheme) {
    const theme = `Dönemin en çok konuşulan teması “${facts.topTheme.theme}”`
    parts.push(past ? `${theme} oldu.` : `${theme}.`)
  }
  return parts.join(' ')
}

/**
 * Hesap (slug) başına gönderi sayısı — verilen kümeden (ör. windowPosts çıktısı),
 * böylece tablo sütunları başlıktaki pencereli toplamla aynı kümeyi sayar.
 * @param {ReadonlyArray<{slug:string}>} posts
 * @returns {Map<string, number>}
 */
export function countPostsBySlug(posts) {
  const counts = new Map()
  for (const p of posts) counts.set(p.slug, (counts.get(p.slug) ?? 0) + 1)
  return counts
}

const FOLLOWERS_FMT = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 })

/**
 * Takipçi kısaltma — Türkçe, "B" = bin bandı (veride max ~67K, M yok).
 * 67276 → "67,3B" · 2850 → "2,9B" · 850 → "850".
 * @returns {string}
 */
export function formatFollowers(n) {
  if (n == null || Number.isNaN(n)) return '—'
  if (n < 1000) return String(n)
  return `${FOLLOWERS_FMT.format(Math.round(n / 100) / 10)}B`
}
