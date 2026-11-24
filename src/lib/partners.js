/**
 * Partner firma tespiti — saf (immutable) yardımcılar. Kampanya metnini kürate
 * PARTNERS sözlüğüne karşı tarar; yalnız GERÇEK eşleşmeleri döndürür (uydurma
 * yok). Her partner bir veya daha çok gerçek kampanyaya dayanır.
 */
import { PARTNERS } from '../data/partners.js'
import { foldForSearch } from './campaigns.js'
import { safeHttpUrl } from './safe-url.js'

/** Bir kampanyanın taranabilir metni (partner adı bu alanlarda geçer). */
function campaignText(c) {
  return [c.name, c.title, c.product, c.reward, c.action, c.summary]
    .filter(Boolean)
    .join(' ')
}

/**
 * Partner kaydı bu metinde geçiyor mu? `acronym` ham metinde (büyük harf
 * duyarlı), `match` katlanmış metinde aranır (bkz. data/partners.js).
 * @param {{match?:RegExp, acronym?:RegExp}} partner
 * @param {{raw:string, folded:string}} text
 * @returns {boolean}
 */
export function partnerMatches(partner, text) {
  if (partner.acronym && partner.acronym.test(text.raw)) return true
  return Boolean(partner.match && partner.match.test(text.folded))
}

/**
 * Listede adı geçen partner firmaları döndürür. Her biri için: kaç kampanyada
 * geçtiği, hangi şirket(ler)le iş birliği yaptığı ve doğrulama için bir kaynak
 * bağlantısı (sampleUrl — yalnız http/https). Kampanya sayısına (sonra ada)
 * göre azalan sıralı. Girdiyi değiştirmez.
 * @param {Array} list
 * @param {ReadonlyArray<object>} [partners]  test için enjekte edilebilir sözlük
 * @returns {Array<{slug:string,name:string,kind:string,count:number,insurers:string[],sampleUrl:(string|null)}>}
 */
export function partnersOf(list, partners = PARTNERS) {
  const texts = list.map((c) => {
    const raw = campaignText(c)
    return { c, raw, folded: foldForSearch(raw) }
  })
  return partners
    .map((p) => {
      const hits = texts.filter((t) => partnerMatches(p, t)).map((t) => t.c)
      if (hits.length === 0) return null
      const insurers = [...new Set(hits.map((c) => c.insurer))]
      const sample = hits.map((c) => safeHttpUrl(c.sourceUrl)).find(Boolean)
      return {
        slug: p.slug,
        name: p.name,
        kind: p.kind,
        count: hits.length,
        insurers,
        sampleUrl: sample ?? null,
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'tr'))
}
