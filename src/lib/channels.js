/**
 * Banka-kanalı tespiti — saf (immutable) yardımcı.
 *
 * Bazı BES/hayat kampanyaları sigortacının KENDİ sayfasında değil, bir bankanın
 * kampanya hub'ında bulunur (banka = dağıtım kanalı; ör. AgeSA kampanyası
 * Akbank'ta, Türkiye Hayat kampanyası VakıfBank'ta). Kampanya yine sigortacıya
 * atfedilir (insurerSlug), ama `sourceName` (kaynak host) bir bankaysa kartta
 * şeffaf bir "kanal" çipi gösterilir → kullanıcı kampanyanın nerede yayınlandığını
 * görür. Host listesi `scripts/sources.js`'teki banka-partner kanallarıyla hizalı.
 */
const BANK_CHANNELS = {
  'akbank.com': 'Akbank',
  'isbank.com.tr': 'İş Bankası',
  'vakifbank.com.tr': 'VakıfBank',
  'teb.com.tr': 'TEB',
  'turkiyefinans.com.tr': 'Türkiye Finans',
  // İzleme kanalları — şu an kampanya yok ama çıkınca çip hazır olsun
  'yapikredi.com.tr': 'Yapı Kredi',
  'ing.com.tr': 'ING',
  'kuveytturk.com.tr': 'Kuveyt Türk',
  'fibabanka.com.tr': 'Fibabanka',
  'ziraatbank.com.tr': 'Ziraat',
  'qnb.com.tr': 'QNB',
  // Paraf = Halkbank'ın kart markası → kampanya Halkbank kanalıdır
  'paraf.com.tr': 'Halkbank',
}

/**
 * Kampanyanın kaynağı bilinen bir banka kanalıysa o bankanın adını döndürür,
 * değilse null. `sourceName` host'tur (ör. "teb.com.tr"); `www.` soyulur.
 * @param {{ sourceName?: string }} campaign
 * @returns {string|null}
 */
export function bankChannelOf(campaign) {
  const host = (campaign?.sourceName || '').replace(/^www\./, '').toLowerCase()
  return BANK_CHANNELS[host] ?? null
}
