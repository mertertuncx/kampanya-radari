/**
 * Radarın izlediği BES + hayat sigortası firmaları evreni (Türkiye EGM
 * hayat+emeklilik şirketleri). `slug`, veri tarafındaki `insurerSlug` ile
 * eşleşir → aktif kampanya sayısı buradan bağlanır; kampanyası olmayan firma
 * 0 ile (sönük) gösterilir. Yeni firma eklemek/çıkarmak için bu listeyi
 * düzenlemen yeterli.
 *
 * Not: "Türkiye Sigorta" ayrı listelenmez — hayat/BES kampanyaları kanonik
 * olarak "Türkiye Hayat ve Emeklilik" altında toplanır (INSURER_FAMILY), iki
 * kez görünmesin.
 */
export const TRACKED_INSURERS = [
  { slug: 'agesa', name: 'AgeSA Hayat ve Emeklilik' },
  { slug: 'allianz', name: 'Allianz Yaşam ve Emeklilik' },
  { slug: 'anadolu-hayat', name: 'Anadolu Hayat Emeklilik' },
  { slug: 'axa', name: 'Axa Hayat ve Emeklilik' },
  { slug: 'bereket', name: 'Bereket Emeklilik ve Hayat' },
  { slug: 'bnp-paribas-cardif', name: 'BNP Paribas Cardif Emeklilik' },
  { slug: 'garanti-emeklilik', name: 'Garanti BBVA Emeklilik' },
  { slug: 'hdi-fibaemeklilik', name: 'HDI Fibaemeklilik' },
  { slug: 'katilim', name: 'Katılım Emeklilik ve Hayat' },
  { slug: 'metlife', name: 'MetLife Emeklilik ve Hayat' },
  { slug: 'qnb-sigorta', name: 'QNB Sigorta' },
  { slug: 'turkiye-hayat', name: 'Türkiye Hayat ve Emeklilik' },
  { slug: 'viennalife', name: 'Vienna Life Emeklilik ve Hayat' },
  { slug: 'zurich', name: 'Zurich Emeklilik ve Hayat' },
]
