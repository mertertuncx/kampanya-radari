/**
 * Radarın izlediği firmalar: Türkiye'nin hayat & emeklilik şirketleri (EGM/SEDDK
 * resmî listesi — 14 tekil şirket) + hayat DIŞI bir kanal (QNB Sigorta'nın
 * ayrıcalık kulübü sayfası). `slug`, veri tarafındaki `insurerSlug` ile eşleşir →
 * aktif kampanya sayısı buradan bağlanır; kampanyası olmayan firma 0 ile (sönük)
 * gösterilir. `short` kısa etiket, `name` tam ad.
 *
 * Bayraklar (varsayılan: true — yalnız istisnalar yazılır):
 * - `lifePension: false` → resmî hayat & emeklilik listesinde DEĞİL (hayat dışı
 *   kanal). Kapsam metni "N hayat & emeklilik şirketi" sayısına katmaz.
 * - `campaignPage: false` → herkese açık kampanya sayfası yok (rendered nav +
 *   sitemap + yol taramasıyla doğrulandı; CLAUDE.md §7) → scripts/sources.js'te
 *   kaynağı yok, taranmaz. Kapsam ağında "izlemede" değil "kampanya sayfası yok".
 * İkisi de tests/insurers-coverage.test.js ile resmî listeye ve sources.js'e
 * kilitlidir. Yeni firma eklemek/çıkarmak için bu listeyi düzenlemen yeterli.
 *
 * Not: "Türkiye Sigorta" ayrı listelenmez — hayat/BES kampanyaları kanonik
 * olarak "Türkiye Hayat ve Emeklilik" altında toplanır (INSURER_FAMILY).
 */
export const TRACKED_INSURERS = [
  { slug: 'agesa', name: 'AgeSA Hayat ve Emeklilik', short: 'AgeSA' },
  { slug: 'allianz', name: 'Allianz Yaşam ve Emeklilik', short: 'Allianz' },
  { slug: 'anadolu-hayat', name: 'Anadolu Hayat Emeklilik', short: 'Anadolu Hayat' },
  { slug: 'axa', name: 'Axa Hayat ve Emeklilik', short: 'Axa', campaignPage: false },
  { slug: 'bereket', name: 'Bereket Emeklilik ve Hayat', short: 'Bereket' },
  { slug: 'bnp-paribas-cardif', name: 'BNP Paribas Cardif Emeklilik', short: 'BNP Cardif' },
  { slug: 'garanti-emeklilik', name: 'Garanti BBVA Emeklilik', short: 'Garanti BBVA' },
  { slug: 'hdi-fibaemeklilik', name: 'HDI Fibaemeklilik', short: 'HDI Fiba' },
  { slug: 'katilim', name: 'Katılım Emeklilik ve Hayat', short: 'Katılım' },
  { slug: 'metlife', name: 'MetLife Emeklilik ve Hayat', short: 'MetLife' },
  { slug: 'qnb-sigorta', name: 'QNB Sigorta', short: 'QNB', lifePension: false },
  { slug: 'qnb-emeklilik', name: 'QNB Sağlık Hayat ve Emeklilik', short: 'QNB Emeklilik' },
  { slug: 'turkiye-hayat', name: 'Türkiye Hayat ve Emeklilik', short: 'Türkiye Hayat' },
  {
    slug: 'viennalife',
    name: 'Vienna Life Emeklilik ve Hayat',
    short: 'Vienna Life',
    campaignPage: false,
  },
  { slug: 'zurich', name: 'Zurich Emeklilik ve Hayat', short: 'Zurich', campaignPage: false },
]

/** Resmî hayat & emeklilik listesindeki firma mı? (hayat dışı kanal değil) */
export const isLifePension = (insurer) => insurer?.lifePension !== false

/** Herkese açık kampanya sayfası taranıyor mu? */
export const hasCampaignPage = (insurer) => insurer?.campaignPage !== false
