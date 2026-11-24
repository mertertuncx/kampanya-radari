/**
 * Genel özet için KESİN (JS) sayıları hesaplar — özetteki tüm rakamlar buradan
 * gelir, LLM rakam uydurmaz. Saf/yan-etkisiz modül (TEK KAYNAK: boru hattı (scripts/overview.mjs
 * yeniden dışa aktarır) VE ön yüz (render anında, bugüne göre canlı künyeler) aynı
 * fonksiyonu kullanır; `tests/`te pinlenir).
 *
 * `topReward` (yalnız ₺): özetin "en yüksek ödül" iddiasının TEK ve
 * karşılaştırılabilir dayanağı — birim karışıklığını (mil/puan/% vs TL) önler.
 * Bkz. reward.mjs.
 */
import { pickTopReward } from './reward-core.js'
import { toTrDate, shiftTrDate } from './tr-date.js'

/**
 * @param {Array} list  yayınlanabilir (devam eden) kampanyalar
 * @param {Date|string} [refDate]  "bugün" referansı (varsayılan: şimdi —
 *   normal fetch koşusu bunu kullanır). Özet veriyi yeniden taramadan ayrıca
 *   üretilecekse payload `generatedAt`'i geçilebilir ki hafta/ay pencereleri
 *   veri anlık görüntüsüyle tutarlı kalsın. 'YYYY-MM-DD' olduğu gibi TR günüdür;
 *   tam zaman damgası (UTC ISO) o anın TR gününe çevrilir (`toTrDate`).
 */
export function computeOverviewFacts(list, refDate = new Date()) {
  // "Bugün" TÜRKİYE takvim günüdür (UTC değil — TR 00:00–03:00 arası dün
  // sanılmasın; eskiden metin refDate'in UTC tarihi `slice(0,10)` ile alınıyordu).
  const today = toTrDate(refDate)
  if (!today) throw new RangeError(`geçersiz refDate: ${refDate}`)
  const shift = (days) => shiftTrDate(today, days)
  const thisMonth = today.slice(0, 7)
  const weekAhead = shift(7)
  const counts = new Map()
  const typeCounts = {}
  for (const c of list) {
    counts.set(c.insurer, (counts.get(c.insurer) || 0) + 1)
    const t = c.type || 'diger'
    typeCounts[t] = (typeCounts[t] || 0) + 1
  }
  // En çok kampanyalı firma — EŞİTLİK açıkça taşınır (`tiedWith`): eskiden giriş
  // sırasına göre biri seçiliyor, özet "X öne çıkıyor" diyordu (X=Y=6 iken).
  const maxCount = Math.max(0, ...counts.values())
  const leaders = [...counts.entries()]
    .filter(([, n]) => n === maxCount && n > 0)
    .map(([insurer]) => insurer)
    .sort((a, b) => a.localeCompare(b, 'tr'))
  const topInsurer = leaders.length
    ? {
        insurer: leaders[0],
        count: maxCount,
        ...(leaders.length > 1 ? { tiedWith: leaders.slice(1) } : {}),
      }
    : null
  // Bu ay BAŞLAMIŞ olanlar (ay içinde ama bugünden sonraki başlangıçlar hariç).
  const startedThisMonth = list.filter(
    (c) => c.startDate && c.startDate.slice(0, 7) === thisMonth && c.startDate <= today,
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
