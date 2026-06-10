/**
 * İçerik-düzeyi yinelenen kampanya birleştirme — saf, test edilebilir modül.
 *
 * Aynı kampanya bazen birden çok belge olarak yayımlanır (kampanya + "koşulları"
 * + "legal metin" + "ek fayda metni" PDF'leri) ya da aynı platformu paylaşan iki
 * tüzel şirkette birden görünür. URL'leri farklı olduğu için URL tekilleme bunları
 * yakalayamaz; başlıktan türetilen normalleştirilmiş anahtarla (aynı şirket
 * AİLESİ içinde) birleştirilir ve kanonik ürün sahibine atfedilir.
 *
 * fetch-campaigns.mjs buradan import eder; main() yan etkisi YOKTUR — birim
 * testleri modülü güvenle import edebilir.
 */

export const slugify = (s) =>
  (s || '')
    .toLowerCase()
    .replace(/[çÇ]/g, 'c').replace(/[ğĞ]/g, 'g').replace(/[ıİ]/g, 'i')
    .replace(/[öÖ]/g, 'o').replace(/[şŞ]/g, 's').replace(/[üÜ]/g, 'u')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 60)

// Belge-türü/ay/sayı gürültüsü — başlık anahtarına girmez.
export const KEY_STOP = new Set([
  'kampanya', 'kampanyasi', 'kampanyalari', 'kampanyalar', 'kampanyanin',
  'kosullari', 'kosul', 'kosullar', 'kosullarinin', 'kosulları',
  'cekilis', 'cekilisi', 'legal', 'metin', 'metni', 'metinleri',
  'ek', 'fayda', 'taahhutname', 'aydinlatma', 'sart', 'sartlar', 'sartlari',
  've', 'ile', 'tl',
  'ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz',
  'agustos', 'eylul', 'ekim', 'kasim', 'aralik',
])

// Başlığı, belge-türü/ay/sayı gürültüsünden arındırılmış bir anahtara indirger.
export function normalizeTitleKey(title) {
  const tokens = slugify(title)
    .split('-')
    .filter((t) => t && !KEY_STOP.has(t) && !/^\d+$/.test(t))
  const key = tokens.join(' ').trim()
  // Tüm kelimeler elendiyse (anlamsız anahtar) tam slug'a düş — yanlış birleşmeyi önler.
  return key.length >= 3 ? key : slugify(title)
}

// Aynı platformu paylaşan ayrı tüzel şirketlerde BİREBİR aynı adlı kampanyalar
// tek kayıtta toplanır ve KANONİK (asıl ürün sahibi) şirkete atfedilir.
// Türkiye Sigorta (hayat-dışı), BES kampanyalarını Türkiye Hayat ve Emeklilik ile
// aynen yayımlıyor → kanonik: turkiye-hayat (TS kopyaları onunla birleşir).
export const INSURER_FAMILY = { 'turkiye-sigorta': 'turkiye-hayat' }
export const familyOf = (slug) => INSURER_FAMILY[slug] || slug
export const isCanonicalInsurer = (slug) => !(slug in INSURER_FAMILY)

// Veri eksiksizliği skoru — yinelenenler arasında "en dolu" kaydı seçmek için.
export function completenessScore(c) {
  let s = 0
  if (c.endDate) s += 3
  if (c.startDate) s += 1
  if (c.reward) s += Math.min(c.reward.length, 240) / 40
  if (c.summary) s += 1
  if (c.metric) s += 1
  if (c.product) s += 0.5
  if (c.action) s += 0.5
  if (c.name) s += 0.25
  return s
}

// Eksik alanları yedek kayıttan doldurur (çakışan içeriği EZMEZ); ödül ikisinde
// de varsa daha zengin (uzun) olanı, highlights'ı birleştirir.
// NOT: build script bağlamında bilinçli olarak keep'i yerinde değiştirir.
export function mergeInto(keep, drop) {
  for (const f of [
    'startDate', 'endDate', 'reward', 'summary',
    'metric', 'product', 'action', 'name', 'type',
  ]) {
    if (!keep[f] && drop[f]) keep[f] = drop[f]
  }
  if (keep.reward && drop.reward && drop.reward.length > keep.reward.length) {
    keep.reward = drop.reward
  }
  if (drop.highlights?.length) {
    keep.highlights = [...new Set([...(keep.highlights || []), ...drop.highlights])]
  }
  return keep
}

/** Dedupe grup anahtarı — firstSeen kaydı da aynı anahtarı kullanır (kararlı:
 *  id/sourceUrl'in aksine LLM salınımından ve belge seçiminden etkilenmez). */
export const dedupeKey = (c) => `${familyOf(c.insurerSlug)}|${normalizeTitleKey(c.title)}`

// Aynı şirket ailesi + normalleştirilmiş başlık anahtarına sahip kayıtları birleştirir.
export function dedupeCampaigns(list) {
  const groups = new Map()
  for (const c of list) {
    const key = dedupeKey(c)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(c)
  }
  const out = []
  let removed = 0
  for (const group of groups.values()) {
    if (group.length === 1) {
      out.push(group[0])
      continue
    }
    group.sort((a, b) => {
      // Kanonik şirket önce gelsin — birleşmiş kayıt asıl ürün sahibine atfedilir.
      const ac = isCanonicalInsurer(a.insurerSlug) ? 1 : 0
      const bc = isCanonicalInsurer(b.insurerSlug) ? 1 : 0
      if (ac !== bc) return bc - ac
      return completenessScore(b) - completenessScore(a)
    })
    const [keep, ...rest] = group
    for (const d of rest) mergeInto(keep, d)
    removed += rest.length
    out.push(keep)
  }
  return { list: out, removed }
}
