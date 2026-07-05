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
 */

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
  if (!llmOn && prevEnriched && !allowDowngrade) {
    return {
      block: true,
      reason:
        'AI zenginleştirmesi kapalı (anahtar yok / --no-llm) ama mevcut veri ' +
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
