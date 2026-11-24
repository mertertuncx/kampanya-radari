/**
 * Resmî veri (EGM sektör istatistikleri + TEFAS emeklilik fonu getirileri)
 * üzerinde saf (immutable) yardımcılar. Hiçbir fonksiyon girdiyi değiştirmez.
 *
 * İlke: VERİ KAHRAMAN, UYDURMA YOK — eşleşmeyen şirket/fon `null` slug ile
 * şeffaf tutulur, yanlış sigortacıya atfedilmez. Sayılar `Intl.NumberFormat('tr-TR')`.
 */

/**
 * Sigortacı adı/fon unvanı → TRACKED_INSURERS slug eşleme anahtarları.
 * Her slug için AYIRT EDİCİ token(lar); ada gömülü olunca eşleşir. Sıra önemli:
 * daha spesifik (çok-sözcüklü) ipuçları, jenerik tek-sözcükten önce gelmeli.
 * QNB ikilemi (qnb-sigorta vs qnb-emeklilik) matchCompanyToSlug'ta özel ele alınır.
 */
export const INSURER_KEYWORDS = [
  ['agesa', ['agesa', 'avivasa']],
  ['allianz', ['allianz']],
  ['anadolu-hayat', ['anadolu hayat']],
  ['axa', ['axa']],
  ['bereket', ['bereket']],
  ['bnp-paribas-cardif', ['cardif', 'bnp paribas']],
  ['garanti-emeklilik', ['garanti']],
  ['hdi-fibaemeklilik', ['fibaemeklilik', 'fiba emeklilik', 'hdi']],
  ['katilim', ['katılım emeklilik', 'katilim emeklilik']],
  ['metlife', ['metlife', 'met life']],
  ['turkiye-hayat', ['türkiye hayat', 'turkiye hayat', 'vakıf emeklilik', 'vakif emeklilik']],
  ['viennalife', ['vienna', 'cigna', 'finans emeklilik']],
  ['zurich', ['zurich']],
]

/**
 * Şirket/fon adını eşleme için sadeleştirir: Türkçe küçük harf, noktalama→boşluk,
 * çoklu boşluk tek. Token sökmez (keyword `includes` için ham metin yeterli) ama
 * "a.ş." gibi noktalamayı boşluğa çevirir ki "a ş" sınır gürültüsü eşleşmeyi bozmasın.
 * @param {string} name
 * @returns {string}
 */
export function normalizeCompanyName(name) {
  return String(name || '')
    .toLocaleLowerCase('tr')
    .replace(/[.,/()'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Eşleme için Türkçe karakterleri ASCII'ye KATLAR (locale-bağımsız). Kritik:
 * `'ALLIANZ'.toLocaleLowerCase('tr')` → `'allıanz'` (noktasız ı) olur ve `'allianz'`
 * anahtarıyla eşleşmez (foreign markalar düz `I` kullanır). Fold ı/İ/i→i, ş→s,
 * ğ→g, ü→u, ö→o, ç→c yaparak hem markaları hem Türkçe adları tutarlı kılar.
 * @param {string} s
 * @returns {string}
 */
function foldKey(s) {
  return String(s || '')
    .replace(/[İIı]/g, 'i')
    .replace(/[Şş]/g, 's')
    .replace(/[Ğğ]/g, 'g')
    .replace(/[Üü]/g, 'u')
    .replace(/[Öö]/g, 'o')
    .replace(/[Çç]/g, 'c')
    .toLowerCase()
    .replace(/[.,/()'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Bir şirket adını ya da TEFAS fon unvanını TRACKED_INSURERS slug'ına eşler.
 * Eşleşme yoksa `null` (yanlış atıf yapmaz). QNB ikilemi: "emeklilik" geçen QNB →
 * qnb-emeklilik, "sigorta" geçen QNB → qnb-sigorta, yalın QNB → qnb-emeklilik
 * (fonlar emeklilik tarafıdır). trackedInsurers verilirse slug'ın gerçekten
 * izlenen evrende olduğu doğrulanır.
 * @param {string} name
 * @param {ReadonlyArray<{slug:string}>} [trackedInsurers]
 * @returns {string|null}
 */
export function matchCompanyToSlug(name, trackedInsurers = null) {
  const norm = foldKey(name)
  if (!norm) return null
  const allow = trackedInsurers ? new Set(trackedInsurers.map((i) => i.slug)) : null
  const ok = (slug) => (allow ? allow.has(slug) : true)

  // QNB özel ayrımı — 'qnb' iki slug'a denk gelir. "emeklilik" geçiyorsa
  // emeklilik tarafıdır (SEDDK adı "QNB Sağlık Hayat Sigorta ve Emeklilik" hem
  // sigorta hem emeklilik içerir → emeklilik öncelikli; fon unvanları da emeklilik).
  if (norm.includes('qnb')) {
    if (norm.includes('emeklilik') && ok('qnb-emeklilik')) return 'qnb-emeklilik'
    if (norm.includes('sigorta') && ok('qnb-sigorta')) return 'qnb-sigorta'
    if (ok('qnb-emeklilik')) return 'qnb-emeklilik'
    if (ok('qnb-sigorta')) return 'qnb-sigorta'
  }
  for (const [slug, keys] of INSURER_KEYWORDS) {
    if (keys.some((k) => norm.includes(foldKey(k))) && ok(slug)) return slug
  }
  return null
}

/**
 * Resmî şirket listesini izlenen evrenle karşılaştırır. Kapsam metriği:
 * "resmî N şirketten M'sini izliyoruz" → matchedCount / officialCount
 * (officialCount = TEKİL şirket sayısı; aynı slug'lı iki satır bir şirkettir).
 * Her resmî şirketin `slug`'ı (script eşledi) izlenen kümede mi diye doğrulanır;
 * böylece kanonik hesap UI ile tutarlı ve test edilebilir.
 * @param {ReadonlyArray<{slug:string,name:string,short?:string}>} trackedInsurers
 * @param {ReadonlyArray<{name:string,slug?:string|null}>} licensedCompanies
 * @returns {{officialCount:number, trackedCount:number, matchedCount:number,
 *   matchedPct:number, matchedSlugs:string[], untracked:string[], unmatchedTracked:string[]}}
 */
export function computeCoverage(trackedInsurers, licensedCompanies) {
  const tracked = trackedInsurers || []
  const trackedSlugs = new Set(tracked.map((i) => i.slug))
  const companies = licensedCompanies || []

  const matchedSlugs = new Set()
  // Payda = TEKİL resmî şirket. Aynı şirket listede iki unvanla geçebilir
  // (ör. "Allianz Hayat ve Emeklilik" + "Allianz Yaşam ve Emeklilik" → tek
  // `allianz`); satır saymak kapsamı %93'te (14/15) bırakıyordu. Anahtar: slug,
  // yoksa sadeleştirilmiş ad.
  const entities = new Set()
  const untracked = []
  for (const c of companies) {
    // slug yoksa adı izlenen evrenle eşlemeyi dene (script atlamış olabilir).
    const slug = c.slug ?? matchCompanyToSlug(c.name, tracked)
    const key = slug ? `slug:${slug}` : `name:${normalizeCompanyName(c.name)}`
    const isNew = !entities.has(key)
    entities.add(key)
    if (slug && trackedSlugs.has(slug)) matchedSlugs.add(slug)
    else if (isNew) untracked.push(c.name)
  }
  const unmatchedTracked = tracked
    .filter((i) => !matchedSlugs.has(i.slug))
    .map((i) => i.short || i.name)

  const officialCount = entities.size
  const matchedCount = matchedSlugs.size
  return {
    officialCount,
    trackedCount: tracked.length,
    matchedCount,
    matchedPct: officialCount ? Math.round((matchedCount / officialCount) * 100) : 0,
    matchedSlugs: [...matchedSlugs],
    untracked,
    unmatchedTracked,
  }
}

const COUNT_FMT = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 })
const COMPACT_FMT = new Intl.NumberFormat('tr-TR', {
  notation: 'compact',
  maximumFractionDigits: 1,
})
const PCT_FMT = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 })

const isNum = (n) => typeof n === 'number' && Number.isFinite(n)

/** Tam sayı sayım — Türkçe binlik '.'. null/NaN → "—". (9123456 → "9.123.456") */
export function formatCountTR(n) {
  return isNum(n) ? COUNT_FMT.format(n) : '—'
}

/** Kompakt TL — büyük tutarlar için (₺1,2 Tn / ₺234,5 Mr). null/NaN → "—". */
export function formatTRYCompact(amount) {
  return isNum(amount) ? `₺${COMPACT_FMT.format(amount)}` : '—'
}

/**
 * Türkçe yüzde — işaret önde (%2,4). `signed` ile pozitife '+' (getiri için).
 * null/NaN → "—".
 * @param {number} n
 * @param {{signed?:boolean}} [opts]
 */
export function formatPercentTR(n, { signed = false } = {}) {
  if (!isNum(n)) return '—'
  // İşaret %'den ÖNCE: Türkçe biçimde "-%1,2" / "+%2,4" (negatif eksi sayının
  // içinde kalıp "%-1,2" olmasın). Mutlak değer formatlanır.
  const sign = n < 0 ? '-' : signed && n > 0 ? '+' : ''
  return `${sign}%${PCT_FMT.format(Math.abs(n))}`
}

/** 1 ondalığa yuvarlamada %0'a düşen eşik (|n| < 0,05 → "0,0"). */
const SHARE_ROUND_FLOOR = 0.05

/**
 * Pay yüzdesi (sektör/TEFAS payı) — formatPercentTR gibi, ama SIFIR OLMAYAN küçük
 * pay "%0" diye yazılmaz (Vienna Life gönüllü BES payı %0,027 → "%0" sanki hiç fonu
 * yokmuş gibi okunuyordu): 0 < |n| < 0,05 → "<%0,1" (negatifte "-<%0,1": büyüklüğü
 * %0,1'in altında). Tam 0 → "%0" (değişmez); null/NaN → "—". İşaretli getiri
 * biçimi (formatPercentSigned) bundan etkilenmez.
 * @param {number} n
 */
export function formatShareTR(n) {
  if (!isNum(n) || n === 0 || Math.abs(n) >= SHARE_ROUND_FLOOR) return formatPercentTR(n)
  return `${n < 0 ? '-' : ''}<%${PCT_FMT.format(0.1)}`
}

/** Getiri yüzdesi (her zaman işaretli): +%42,3 / -%5,1 / "—". */
export function formatPercentSigned(n) {
  return formatPercentTR(n, { signed: true })
}

// — TEFAS fon getirileri (Faz 2) —

/**
 * Fonları sigortacıya göre gruplar (yalnız eşleşen slug'lılar). Her grup için
 * fon sayısı + en iyi/ortanca 1y getiri. Girdiyi değiştirmez.
 * @param {ReadonlyArray<{slug?:string|null, r1y?:number|null}>} funds
 * @returns {Record<string, {fundCount:number, bestR1y:number|null, medianR1y:number|null}>}
 */
export function groupFundsByInsurer(funds) {
  const bySlug = new Map()
  for (const f of funds || []) {
    if (!f.slug) continue
    if (!bySlug.has(f.slug)) bySlug.set(f.slug, [])
    bySlug.get(f.slug).push(f)
  }
  const out = {}
  for (const [slug, list] of bySlug) {
    out[slug] = {
      fundCount: list.length,
      fundSize: sumField(list, 'fundSize'),
      investors: sumField(list, 'investors'),
      bestR1y: bestFundReturn(list, 'r1y'),
      medianR1y: medianReturn(list, 'r1y'),
    }
  }
  return out
}

/** Bir alanın toplamı (sayısal olmayanlar atlanır). Hiç sayısal yoksa null. */
function sumField(funds, field) {
  let sum = null
  for (const f of funds || []) {
    const v = f?.[field]
    if (typeof v === 'number' && Number.isFinite(v)) sum = (sum ?? 0) + v
  }
  return sum
}


/**
 * byInsurer agregatını UI için satır dizisine çevirir (fon büyüklüğüne göre azalan).
 * `share` = şirket fon büyüklüğü / toplam (additif, anlamlı — pazarPayi DEĞİL).
 * @param {Record<string,object>} byInsurer
 * @param {ReadonlyArray<{slug:string,name:string,short:string}>} trackedInsurers
 * @param {number|null} totalFundSize
 * @returns {Array<{slug,short,name,fundSize,share,fundCount,investors,bestR1y,medianR1y}>}
 */
export function companyRows(byInsurer, trackedInsurers, totalFundSize) {
  const shortBySlug = new Map((trackedInsurers || []).map((i) => [i.slug, i.short]))
  const nameBySlug = new Map((trackedInsurers || []).map((i) => [i.slug, i.name]))
  const total = typeof totalFundSize === 'number' && totalFundSize > 0 ? totalFundSize : null
  return Object.entries(byInsurer || {})
    .map(([slug, v]) => ({
      slug,
      short: shortBySlug.get(slug) || slug,
      name: nameBySlug.get(slug) || slug,
      fundSize: typeof v.fundSize === 'number' ? v.fundSize : null,
      share: total && typeof v.fundSize === 'number' ? (v.fundSize / total) * 100 : null,
      fundCount: v.fundCount ?? 0,
      investors: typeof v.investors === 'number' ? v.investors : null,
      bestR1y: v.bestR1y ?? null,
      medianR1y: v.medianR1y ?? null,
    }))
    .sort((a, b) => (b.fundSize ?? -1) - (a.fundSize ?? -1))
}

/**
 * EGM şirket-bazlı veri (companyStats — otoriter katılımcı/OKS/emekli/gönüllü
 * BES fonu) ile TEFAS agregatını (byInsurer — fon toplamı/getiri) slug üzerinden
 * BİRLEŞTİRİR. İki ayrı "büyüklük" ölçüsü vardır ve KARIŞTIRILMAMALI:
 * - `voluntaryFund` / `voluntaryShare` (EGM): gönüllü BES fon büyüklüğü ve sektör
 *   payı — ekranda/raporda "Fon büyüklüğü / Sektör payı" budur; sıralama da bu.
 * - `fundSize` / `share` (TEFAS): şirketin TÜM emeklilik fonlarının (OKS dâhil)
 *   TEFAS toplamı ve TEFAS toplamındaki payı; büyüklüğü bilinmeyen fonlar toplama
 *   girmez. Gösterilirse "TEFAS fon toplamı / TEFAS payı" diye AYRI etiketlenir.
 * @param {Array<{slug,participants?,oksParticipants?,retirees?}>} companyStats
 * @param {Record<string,object>} byInsurer
 * @param {ReadonlyArray<{slug,name,short}>} trackedInsurers
 * @param {number|null} totalFundSize
 * @returns {Array<object>} EGM gönüllü BES fon büyüklüğüne (voluntaryFund) göre azalan satırlar
 */
export function mergeCompanyRows(companyStats, byInsurer, trackedInsurers, totalFundSize) {
  const shortBySlug = new Map((trackedInsurers || []).map((i) => [i.slug, i.short]))
  const nameBySlug = new Map((trackedInsurers || []).map((i) => [i.slug, i.name]))
  const total = typeof totalFundSize === 'number' && totalFundSize > 0 ? totalFundSize : null
  const bySlug = new Map()
  for (const c of companyStats || []) {
    if (c?.slug) bySlug.set(c.slug, { ...c })
  }
  for (const [slug, v] of Object.entries(byInsurer || {})) {
    const cur = bySlug.get(slug) || { slug }
    cur.fundSize = typeof v.fundSize === 'number' ? v.fundSize : null
    cur.fundCount = v.fundCount ?? 0
    cur.bestR1y = v.bestR1y ?? null
    bySlug.set(slug, cur)
  }
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  // Gönüllü BES fon büyüklüğü toplamı (EGM otoriter) — pazar payı için.
  const voluntaryTotal = [...bySlug.values()].reduce(
    (s, c) => s + (Number.isFinite(c.voluntaryFund) ? c.voluntaryFund : 0),
    0,
  )
  return [...bySlug.values()]
    .map((c) => ({
      slug: c.slug,
      short: shortBySlug.get(c.slug) || c.slug,
      name: nameBySlug.get(c.slug) || c.slug,
      // EGM (otoriter)
      participants: num(c.participants),
      retirees: num(c.retirees),
      contracts: num(c.contracts),
      voluntaryFund: num(c.voluntaryFund),
      // Gönüllü BES fon büyüklüğünün sektör payı (EGM otoriter) — "Fon büyüklüğü /
      // Sektör payı" metriği budur. TEFAS toplamı farklı bir ölçüdür (OKS dâhil).
      voluntaryShare:
        voluntaryTotal > 0 && Number.isFinite(c.voluntaryFund)
          ? (c.voluntaryFund / voluntaryTotal) * 100
          : null,
      contributions: num(c.contributions),
      stateContribution: num(c.stateContribution),
      oksParticipants: num(c.oksParticipants),
      oksCertificates: num(c.oksCertificates),
      oksEmployers: num(c.oksEmployers),
      oksFund: num(c.oksFund),
      oksStateFund: num(c.oksStateFund),
      // TEFAS — şirketin tüm emeklilik fonlarının toplamı ve TEFAS payı (AYRI ölçü)
      fundSize: num(c.fundSize),
      share: total && typeof c.fundSize === 'number' ? (c.fundSize / total) * 100 : null,
      fundCount: c.fundCount ?? 0,
      bestR1y: num(c.bestR1y),
    }))
    .sort((a, b) => (b.voluntaryFund ?? -1) - (a.voluntaryFund ?? -1))
}

// — Taşınan (önceki günden) TEFAS değerleri —

/** Getiri alanları boru hattında tek "returns" grubu olarak taşınır (funds-merge). */
const RETURN_FIELDS = new Set(['r1a', 'r3a', 'r6a', 'ytd', 'r1y', 'r3y', 'r5y'])

/**
 * Fonun `field` değeri bu yayının gününden DEĞİL, önceki bir yayından mı taşındı?
 * (TEFAS bazı günler alanı boş döndürür; boru hattı değeri işaretleyerek taşır:
 * `carried` grup listesi + `carriedFrom` grup → kaynak günü + geriye dönük
 * `carriedAsOf`.) Taşınmadıysa null; taşındıysa `{from}` — gün bilinmiyorsa
 * `from: null` (işaret yine gösterilir).
 * @param {{carried?:unknown, carriedFrom?:Record<string,string>, carriedAsOf?:string}|null} fund
 * @param {string} field  ör. 'r1y' | 'investors' | 'fundSize'
 * @returns {{from: string|null}|null}
 */
export function carriedInfo(fund, field) {
  const group = RETURN_FIELDS.has(field) ? 'returns' : field
  if (!Array.isArray(fund?.carried) || !fund.carried.includes(group)) return null
  return { from: fund.carriedFrom?.[group] ?? fund.carriedAsOf ?? null }
}

/**
 * Listede `field` değeri taşınan fonların en eski kaynak günü (not satırı için).
 * @param {ReadonlyArray<object>} funds
 * @param {string} field
 * @returns {string|null}
 */
export function oldestCarriedFrom(funds, field) {
  const days = (funds || [])
    .map((f) => carriedInfo(f, field)?.from)
    .filter(Boolean)
    .sort()
  return days[0] ?? null
}

/** Bir dönem için en yüksek getiri (null değerler atlanır). Boşsa null. */
export function bestFundReturn(funds, period = 'r1y') {
  let best = null
  for (const f of funds || []) {
    const v = f?.[period]
    if (isNum(v) && (best === null || v > best)) best = v
  }
  return best
}

/** Bir dönem için ortanca getiri (null değerler atlanır). Boşsa null. */
export function medianReturn(funds, period = 'r1y') {
  const vals = (funds || []).map((f) => f?.[period]).filter(isNum).sort((a, b) => a - b)
  if (!vals.length) return null
  const mid = Math.floor(vals.length / 2)
  return vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2
}

/**
 * Getiriye göre azalan sıralı yeni dizi (verilen dönem; null'lar sona). Kararlı.
 * @param {ReadonlyArray<object>} funds
 * @param {'r1y'|'r3y'|'r5y'} [period]
 */
export function sortFundsByReturn(funds, period = 'r1y') {
  return [...(funds || [])]
    .map((f, i) => ({ f, i, v: isNum(f?.[period]) ? f[period] : -Infinity }))
    .sort((a, b) => b.v - a.v || a.i - b.i)
    .map((x) => x.f)
}
