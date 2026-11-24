/**
 * Ödül tutarı okuma (build tarafı) — genel özetin "en yüksek ödül" iddiası için
 * KESİN, birim-bilinçli sayı üretir.
 *
 * NEDEN: Genel özet promptu eskiden LLM'e ödülleri ham metin verip "en cömert"i
 * KENDİ seçtiriyordu. LLM en büyük GÖRÜNEN sayıyı seçiyordu (ör. "500.000 mil"),
 * oysa mil/puan/yüzde ödülleri ₺ ile kıyaslanamaz — 500.000 mil birkaç bin TL
 * eder, 100.000 TL'lik bir ödülden cömert DEĞİLDİR. Bu modül yalnız ₺/TL
 * tutarlarını okur (mil/puan/% = 0), böylece özetteki üstünlük iddiası tek ve
 * karşılaştırılabilir birime (TL) dayanır.
 *
 * Mantık tek kaynaktadır (src/lib/reward-core.js) — ön yüz de aynı fonksiyonu
 * kullanır; AI özeti ile Masthead readout'u yapısal olarak tutarlıdır.
 */

import { rewardAmountFromText, pickTopReward } from '../src/lib/reward-core.js'

/**
 * Ödül metnindeki en yüksek ₺/TL tutarını döndürür (yoksa 0). Mantık tek
 * kaynaktadır: src/lib/reward-core.js (ön yüzle birebir aynı fonksiyon).
 * @param {string|undefined|null} text
 * @returns {number}
 */
export const rewardAmount = rewardAmountFromText

export { pickTopReward }
