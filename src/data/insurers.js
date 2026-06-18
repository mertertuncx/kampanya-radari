/**
 * Radarın izlediği BES + hayat sigortası firmaları evreni (Türkiye EGM
 * hayat+emeklilik şirketleri). `slug`, veri tarafındaki `insurerSlug` ile
 * eşleşir → aktif kampanya sayısı buradan bağlanır; kampanyası olmayan firma
 * 0 ile (sönük) gösterilir. `short`, radar kadranında (RadarDial) çevreye
 * dizilen kısa etiket; `name` ise tam ad (piyasa kapsamı şeridinde).
 * Yeni firma eklemek/çıkarmak için bu listeyi düzenlemen yeterli.
 *
 * Not: "Türkiye Sigorta" ayrı listelenmez — hayat/BES kampanyaları kanonik
 * olarak "Türkiye Hayat ve Emeklilik" altında toplanır (INSURER_FAMILY).
 */
export const TRACKED_INSURERS = [
  { slug: 'agesa', name: 'AgeSA Hayat ve Emeklilik', short: 'AgeSA' },
  { slug: 'allianz', name: 'Allianz Yaşam ve Emeklilik', short: 'Allianz' },
  { slug: 'anadolu-hayat', name: 'Anadolu Hayat Emeklilik', short: 'Anadolu Hayat' },
  { slug: 'axa', name: 'Axa Hayat ve Emeklilik', short: 'Axa' },
  { slug: 'bereket', name: 'Bereket Emeklilik ve Hayat', short: 'Bereket' },
  { slug: 'bnp-paribas-cardif', name: 'BNP Paribas Cardif Emeklilik', short: 'BNP Cardif' },
  { slug: 'garanti-emeklilik', name: 'Garanti BBVA Emeklilik', short: 'Garanti BBVA' },
  { slug: 'hdi-fibaemeklilik', name: 'HDI Fibaemeklilik', short: 'HDI Fiba' },
  { slug: 'katilim', name: 'Katılım Emeklilik ve Hayat', short: 'Katılım' },
  { slug: 'metlife', name: 'MetLife Emeklilik ve Hayat', short: 'MetLife' },
  { slug: 'qnb-sigorta', name: 'QNB Sigorta', short: 'QNB' },
  { slug: 'qnb-emeklilik', name: 'QNB Sağlık Hayat ve Emeklilik', short: 'QNB Emeklilik' },
  { slug: 'turkiye-hayat', name: 'Türkiye Hayat ve Emeklilik', short: 'Türkiye Hayat' },
  { slug: 'viennalife', name: 'Vienna Life Emeklilik ve Hayat', short: 'Vienna Life' },
  { slug: 'zurich', name: 'Zurich Emeklilik ve Hayat', short: 'Zurich' },
]
