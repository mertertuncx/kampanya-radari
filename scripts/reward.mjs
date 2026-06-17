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
 * Mantık, frontend `src/lib/campaigns.js` → `rewardAmount` ile birebir aynıdır;
 * böylece AI özeti, Masthead'in "en yüksek ödül" readout'u ile TUTARLI kalır.
 * (scripts tarafı src'den import etmez — boru hattı bilinçli olarak kendine
 * yeterlidir; ikisi de `tests/`te pinlenir.)
 */

// ₺<sayı>  veya  <sayı> TL/₺/lira  — Türkçe biçim: binlik '.', ondalık ','.
const REWARD_RE =
  /(?:₺\s*(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?))|((?:\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?))\s*(?:tl|₺|lira)\b/gi

/**
 * Ödül metnindeki en yüksek ₺/TL tutarını döndürür (yoksa 0). teminat (sigorta
 * kapsamı) ve prim (maliyet) tutarları ödül DEĞİLDİR → elenir. mil/puan/% gibi
 * birimler ₺'ye iliştirilmediğinden hiç okunmaz (0).
 * @param {string|undefined|null} text
 * @returns {number}
 */
export function rewardAmount(text) {
  if (!text) return 0
  REWARD_RE.lastIndex = 0
  let max = 0
  let m
  while ((m = REWARD_RE.exec(text)) !== null) {
    const ctx = text.slice(m.index, m.index + m[0].length + 22)
    if (/teminat|prim/i.test(ctx)) continue
    const raw = m[1] ?? m[2]
    const n = parseFloat(String(raw).replace(/\./g, '').replace(',', '.'))
    if (Number.isFinite(n) && n > max) max = n
  }
  return max
}

/**
 * Listedeki en yüksek ₺ ödüllü kampanyayı (insurer + tutar + ad + tür + ham
 * ödül metni) döndürür; ₺ tutarlı ödül yoksa null. Eşitlikte `insurer|ad`
 * leksikografik sırasına göre kararlı seçer → girdi sırasından bağımsız,
 * deterministik çıktı.
 * @param {Array<{insurer?:string,name?:string,title?:string,type?:string,reward?:string}>} list
 * @returns {{insurer:string,amount:number,name:string,type:string,reward:string}|null}
 */
export function pickTopReward(list) {
  let top = null
  for (const c of list ?? []) {
    const amount = rewardAmount(c.reward)
    if (amount <= 0) continue
    const name = c.name || c.title || ''
    const key = `${c.insurer || ''}|${name}`
    const better =
      !top ||
      amount > top.amount ||
      (amount === top.amount && key < `${top.insurer}|${top.name}`)
    if (better) {
      top = {
        insurer: c.insurer || '',
        amount,
        name,
        type: c.type || 'diger',
        reward: c.reward || '',
      }
    }
  }
  return top
}
