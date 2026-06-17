/**
 * Genel özet için KESİN (JS) sayıları hesaplar — özetteki tüm rakamlar buradan
 * gelir, LLM rakam uydurmaz. Saf/yan-etkisiz modül (fetch-campaigns.mjs hem de
 * özet-yenileme aracı aynı fonksiyonu kullanır; `tests/`te pinlenir).
 *
 * `topReward` (yalnız ₺): özetin "en yüksek ödül" iddiasının TEK ve
 * karşılaştırılabilir dayanağı — birim karışıklığını (mil/puan/% vs TL) önler.
 * Bkz. reward.mjs.
 */
import { pickTopReward } from './reward.mjs'

/**
 * @param {Array} list  yayınlanabilir (devam eden) kampanyalar
 * @param {Date|string} [refDate]  "bugün" referansı (varsayılan: şimdi —
 *   normal fetch koşusu bunu kullanır). Özet veriyi yeniden taramadan ayrıca
 *   üretilecekse payload `generatedAt`'i geçilebilir ki hafta/ay pencereleri
 *   veri anlık görüntüsüyle tutarlı kalsın.
 */
export function computeOverviewFacts(list, refDate = new Date()) {
  const today = (
    typeof refDate === 'string' ? refDate : refDate.toISOString()
  ).slice(0, 10)
  const shift = (days) => {
    const d = new Date(today + 'T00:00:00Z')
    d.setUTCDate(d.getUTCDate() + days)
    return d.toISOString().slice(0, 10)
  }
  const thisMonth = today.slice(0, 7)
  const weekAhead = shift(7)
  const counts = new Map()
  const typeCounts = {}
  for (const c of list) {
    counts.set(c.insurer, (counts.get(c.insurer) || 0) + 1)
    const t = c.type || 'diger'
    typeCounts[t] = (typeCounts[t] || 0) + 1
  }
  let topInsurer = null
  for (const [insurer, count] of counts) {
    if (!topInsurer || count > topInsurer.count) topInsurer = { insurer, count }
  }
  const startedThisMonth = list.filter(
    (c) => c.startDate && c.startDate.slice(0, 7) === thisMonth,
  ).length
  const endingThisWeek = list.filter(
    (c) => c.endDate && c.endDate >= today && c.endDate <= weekAhead,
  ).length
  return {
    companies: counts.size,
    companyNames: [...counts.keys()],
    topInsurer,
    // En yüksek ₺ değerli ödüllü kampanya (yoksa null) — özetin "en cömert"
    // iddiası buna dayanır; mil/puan/% asla "daha cömert" sayılmaz.
    topReward: pickTopReward(list),
    startedThisMonth,
    endingThisWeek,
    typeCounts,
  }
}
