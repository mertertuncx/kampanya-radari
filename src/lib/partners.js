/**
 * Partner firma tespiti — saf (immutable) yardımcılar. Kampanya metnini kürate
 * PARTNERS sözlüğüne karşı tarar; yalnız GERÇEK eşleşmeleri döndürür (uydurma
 * yok). Her partner bir veya daha çok gerçek kampanyaya dayanır.
 */
import { PARTNERS } from '../data/partners.js'

/** Bir kampanyanın taranabilir metni (partner adı bu alanlarda geçer). */
function campaignText(c) {
  return [c.name, c.title, c.product, c.reward, c.action, c.summary]
    .filter(Boolean)
    .join(' ')
}

/**
 * Listede adı geçen partner firmaları döndürür. Her biri için: kaç kampanyada
 * geçtiği, hangi şirket(ler)le iş birliği yaptığı ve doğrulama için bir kaynak
 * bağlantısı (sampleUrl). Kampanya sayısına (sonra ada) göre azalan sıralı.
 * Girdiyi değiştirmez.
 * @param {Array} list
 * @returns {Array<{slug:string,name:string,kind:string,count:number,insurers:string[],sampleUrl:(string|null)}>}
 */
export function partnersOf(list) {
  return PARTNERS.map((p) => {
    const hits = list.filter((c) => p.match.test(campaignText(c)))
    if (hits.length === 0) return null
    const insurers = [...new Set(hits.map((c) => c.insurer))]
    const sample = hits.find((c) => c.sourceUrl)
    return {
      slug: p.slug,
      name: p.name,
      kind: p.kind,
      count: hits.length,
      insurers,
      sampleUrl: sample?.sourceUrl ?? null,
    }
  })
    .filter(Boolean)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'tr'))
}
