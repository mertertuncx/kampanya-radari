/**
 * Sağlık kapısı — saf karar mantığı (I/O YOK, birim-test edilebilir).
 *
 * `fetch-campaigns.mjs` çıktıyı yazmadan ÖNCE bu kararı sorar. `block:true`
 * dönerse dosya YAZILMAZ ve önceki (iyi) veri diskte el değmeden kalır.
 *
 * İki sınıf koruma:
 *  1. ŞÜPHELİ KOŞU  — 0 yayınlanabilir kampanya, veya kaynakların < eşik'i taranabildi
 *     (parser çürümesi / ağ kesintisi iyi veriyi ezmesin).
 *  2. NİTELİK DÜŞÜŞÜ — AI zenginleştirmesi kapalıyken (anahtar yok / --no-llm) mevcut
 *     payload AI-zenginleştirilmişse, sezgisel çıktı temiz adları/ödülleri/özeti
 *     ham başlıklara düşürürdü. Bilinçli istek için --allow-downgrade kaçış kapısı.
 */

const DEFAULT_MIN_SCANNED_RATIO = 0.6

/**
 * Bir payload AI-zenginleştirilmiş mi? (name/reward/action AI-üretilen alanlar;
 * overview AI paragrafı.) Eşik: kampanyaların en az yarısı AI alanı taşımalı —
 * böylece tek tük elle alanlı sezgisel çıktı "zengin" sayılmaz.
 * @param {any} payload
 * @returns {boolean}
 */
export function payloadIsEnriched(payload) {
  if (!payload || typeof payload !== 'object') return false
  if (payload.overview) return true
  const camps = Array.isArray(payload.campaigns) ? payload.campaigns : []
  if (!camps.length) return false
  const withAi = camps.filter((c) => c && (c.name || c.reward || c.action)).length
  return withAi >= Math.ceil(camps.length / 2)
}

/**
 * @typedef {Object} HealthGateInput
 * @property {number} publishableCount  Yayınlanabilir kampanya sayısı (final.length)
 * @property {number} scanned           Taranabilen kaynak sayısı
 * @property {number} totalSources      Toplam kaynak sayısı
 * @property {boolean} llmOn            LLM zenginleştirmesi bu koşuda açık mı
 * @property {boolean} prevEnriched     Önceki payload AI-zenginleştirilmiş miydi
 * @property {boolean} [allowDowngrade] Nitelik düşüşüne bilinçli izin (--allow-downgrade)
 * @property {number}  [minScannedRatio]
 * @property {number}  [prevLiveCount]  Önceki yayında BUGÜN hâlâ geçerli olan kampanya
 *   sayısı (süresi meşru biçimde dolanlar hariç — onlar düşüş sayılmaz)
 * @property {boolean} [allowDrop]      Sayı düşüşüne bilinçli izin (--allow-drop)
 * @property {number}  [maxDropRatio]
 */

const DEFAULT_MAX_DROP_RATIO = 0.5

/**
 * Önceki yayının bugün hâlâ geçerli kayıt sayısı (bitişi bugün ya da sonrası /
 * tarihsiz). Sayı-düşüşü kapısının karşılaştırma tabanı.
 * @param {any} prev   önceki payload
 * @param {string} today  'YYYY-MM-DD'
 */
export function liveCountOf(prev, today) {
  const list = Array.isArray(prev?.campaigns) ? prev.campaigns : []
  return list.filter((c) => c && (!c.endDate || c.endDate >= today)).length
}

/**
 * Sağlık kapısı kararı.
 * @param {HealthGateInput} input
 * @returns {{ block: boolean, reason: string|null }}
 */
export function evaluateHealthGate({
  publishableCount,
  scanned,
  totalSources,
  llmOn,
  prevEnriched,
  allowDowngrade = false,
  minScannedRatio = DEFAULT_MIN_SCANNED_RATIO,
  prevLiveCount = 0,
  allowDrop = false,
  maxDropRatio = DEFAULT_MAX_DROP_RATIO,
}) {
  const minScanned = Math.ceil(totalSources * minScannedRatio)

  if (publishableCount === 0) {
    return { block: true, reason: 'yayınlanabilir kampanya 0' }
  }
  if (scanned < minScanned) {
    return {
      block: true,
      reason: `yalnız ${scanned}/${totalSources} kaynak taranabildi (eşik ${minScanned})`,
    }
  }
  // Parser çürümesi çoğu zaman "sayfa geldi ama 0 aday" olarak görünür — taranan
  // kaynak oranı iyi kalırken yayın yarıya iner. Hâlâ geçerli olması gereken
  // kayıtların yarısından fazlası kaybolduysa yazma.
  const minCount = Math.ceil(prevLiveCount * (1 - maxDropRatio))
  if (!allowDrop && prevLiveCount > 0 && publishableCount < minCount) {
    return {
      block: true,
      reason:
        `yayın ${prevLiveCount} → ${publishableCount} kampanyaya düştü (eşik ${minCount}; ` +
        'süresi dolanlar hariç). Bilinçliyse --allow-drop ver.',
    }
  }
  if (!llmOn && prevEnriched && !allowDowngrade) {
    return {
      block: true,
      reason:
        'AI zenginleştirmesi kapalı ya da başarısız (anahtar yok / --no-llm / anahtar reddedildi / çağrıların çoğu düştü) ama mevcut veri ' +
        'AI-zenginleştirilmiş — sezgisel çıktı temiz adları/ödülleri/özeti ham ' +
        'başlıklara düşürürdü. Gerçekten istiyorsan --allow-downgrade ver.',
    }
  }
  return { block: false, reason: null }
}

/**
 * Kayıt defterinde (TRACKED_INSURERS) OLMAYAN `insurerSlug`'lar. Böyle bir slug,
 * ön uçta hiçbir firmaya bağlanamaz (sönük/görünmez düğüm) → sözleşme ihlali.
 * @param {Array<{insurerSlug?: string}>} campaigns
 * @param {Iterable<string>} registrySlugs
 * @returns {string[]} tekilleştirilmiş yetim slug listesi
 */
export function unregisteredSlugs(campaigns, registrySlugs) {
  const known = new Set(registrySlugs)
  const orphans = new Set()
  for (const c of campaigns || []) {
    const s = c?.insurerSlug
    if (s && !known.has(s)) orphans.add(s)
  }
  return [...orphans]
}

/**
 * AI alanlarının (name + reward) doluluk oranı [0..1]. Boş liste → 1 (kıyas yok).
 * @param {Array<{name?: string, reward?: string}>} campaigns
 */
export function enrichmentFillRate(campaigns) {
  const list = campaigns || []
  if (!list.length) return 1
  const filled = list.filter((c) => c && c.name && c.reward).length
  return filled / list.length
}

/**
 * KISMİ ÇÜRÜME uyarıları — sağlık kapısı bloklamaz (kampanya sayısı iyi) ama
 * AI alanları boşalmışsa ("2500 TL" tipi gerileme) sessiz kalmasın. Sayı-eşiği
 * (>%50 düşüş) zaten sağlık kapısı/CI'da; bu, ONUN altındaki nitelik erozyonunu
 * yakalar.
 * @returns {string[]} uyarı mesajları (boşsa sorun yok)
 */
export function enrichmentWarnings(final, prev, { minFill = 0.7, maxDrop = 0.25 } = {}) {
  const warns = []
  const now = enrichmentFillRate(final)
  const pct = (r) => `%${Math.round(r * 100)}`
  if (now < minFill) {
    warns.push(
      `AI alan doluluğu düşük: ${pct(now)} (name+reward dolu). ` +
        'Kesik LLM yanıtı / anahtar sorunu olabilir.',
    )
  }
  const prevList = prev?.campaigns
  if (Array.isArray(prevList) && prevList.length) {
    const before = enrichmentFillRate(prevList)
    if (before - now > maxDrop) {
      warns.push(`AI alan doluluğu düştü: ${pct(before)} → ${pct(now)} (önceki yayına göre).`)
    }
  }
  return warns
}
