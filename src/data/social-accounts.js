/**
 * Radarın izlediği firmaların RESMİ sosyal medya (şimdilik Instagram) hesapları.
 * `slug`, `insurers.js`'teki TRACKED_INSURERS slug'ı ile birebir eşleşir → sosyal
 * veri buradan firmaya bağlanır. Hesabı bilinmeyen firma `instagram: null` ile
 * (sönük) işaretlenir.
 *
 * Alanlar:
 *   slug        – TRACKED_INSURERS ile eşleşen kanonik firma anahtarı
 *   instagram   – '@' OLMADAN handle (ör. 'agesahayatemeklilik') | null
 *   url         – profil URL'i | null
 *   verified    – mavi-tik DOĞRULANMIŞ hesap mı (canlı teyitli olanlar true)
 *   confidence  – handle'ın resmîliğine güven: 'high' | 'med'
 *   note        – özel durumlar (ortak hesap, parent hesabı vb.)
 *
 * Kaynak: resmi site footer'ları + web araması (2026-06). "med" güvenli satırlar
 * ile verified:false olanlar gönderi çekme aşamasında canlı olarak teyit edilecek.
 *
 * Not: `qnb-emeklilik`'in ayrı IG hesabı yok → `qnb-sigorta` ile AYNI handle'ı
 * paylaşır; gönderi çekerken handle bazında tekilleştir (aynı hesabı iki kez çekme).
 */
export const SOCIAL_ACCOUNTS = [
  { slug: 'agesa', instagram: 'agesahayatemeklilik', url: 'https://www.instagram.com/agesahayatemeklilik/', verified: false, confidence: 'high' },
  { slug: 'allianz', instagram: 'allianzturkiye', url: 'https://www.instagram.com/allianzturkiye/', verified: true, confidence: 'high', note: 'Grup (Allianz Türkiye) hesabı' },
  { slug: 'anadolu-hayat', instagram: 'anadoluhayatemeklilik', url: 'https://www.instagram.com/anadoluhayatemeklilik/', verified: false, confidence: 'high' },
  { slug: 'axa', instagram: 'axa_turkiye', url: 'https://www.instagram.com/axa_turkiye/', verified: true, confidence: 'high', note: 'Grup (AXA Türkiye) hesabı' },
  { slug: 'bereket', instagram: 'bereketcomtr', url: 'https://www.instagram.com/bereketcomtr/', verified: false, confidence: 'high' },
  { slug: 'bnp-paribas-cardif', instagram: 'bnpparibascardifturkiye', url: 'https://www.instagram.com/bnpparibascardifturkiye/', verified: false, confidence: 'high' },
  { slug: 'garanti-emeklilik', instagram: 'garantibbvaemeklilik', url: 'https://www.instagram.com/garantibbvaemeklilik/', verified: false, confidence: 'high' },
  { slug: 'hdi-fibaemeklilik', instagram: 'hdifibaemeklilik', url: 'https://www.instagram.com/hdifibaemeklilik/', verified: false, confidence: 'high' },
  { slug: 'katilim', instagram: 'katilimemeklilik', url: 'https://www.instagram.com/katilimemeklilik/', verified: false, confidence: 'high' },
  { slug: 'metlife', instagram: 'metlifetr', url: 'https://www.instagram.com/metlifetr/', verified: false, confidence: 'high' },
  { slug: 'qnb-sigorta', instagram: 'qnb_sigorta', url: 'https://www.instagram.com/qnb_sigorta/', verified: false, confidence: 'high' },
  { slug: 'qnb-emeklilik', instagram: 'qnb_sigorta', url: 'https://www.instagram.com/qnb_sigorta/', verified: false, confidence: 'med', note: 'Ayrı hesabı yok → qnb-sigorta ile ortak; çekerken tekilleştir' },
  { slug: 'turkiye-hayat', instagram: 'turkiyesigorta', url: 'https://www.instagram.com/turkiyesigorta/', verified: true, confidence: 'med', note: 'Resmi site parent Türkiye Sigorta hesabını listeliyor; ayrı @turkiyehayatemeklilik teyit edilecek' },
  { slug: 'viennalife', instagram: 'viennalifetr', url: 'https://www.instagram.com/viennalifetr/', verified: false, confidence: 'high' },
  { slug: 'zurich', instagram: 'zurichturkiye', url: 'https://www.instagram.com/zurichturkiye/', verified: false, confidence: 'high', note: 'Grup hesabı; NN Hayat’ı devraldı (Şub 2025)' },
]
