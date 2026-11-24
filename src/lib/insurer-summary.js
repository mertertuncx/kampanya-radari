/**
 * Şirket özeti — izlenen her sigortacı için tek satır: canlı kampanya sayısı,
 * EGM gönüllü BES fon büyüklüğü + sektör payı, katılımcı ve sosyal gönderi sayısı.
 * Saf ve değişmez: girdilere dokunmaz, yeni dizi döndürür.
 */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const numOrNull = (v) => (isNum(v) ? v : null)

/**
 * @typedef {{
 *   slug: string, name: string, count: number, hasPage: boolean,
 *   voluntaryFund: number|null, voluntaryShare: number|null,
 *   participants: number|null, posts: number,
 * }} InsurerRow
 */

/**
 * @param {{
 *   campaigns: ReadonlyArray<{insurerSlug?: string}>,
 *   tracked: ReadonlyArray<{slug: string, name: string, campaignPage?: boolean}>,
 *   companyRows?: ReadonlyArray<{slug: string, voluntaryFund?: number, voluntaryShare?: number, participants?: number}>,
 *   postsBySlug?: ReadonlyMap<string, number>,
 * }} input
 * @returns {InsurerRow[]} aktif kampanyalılar önce (sayıya göre), sonra fon büyüklüğü, sonra ad
 */
export function buildInsurerRows({ campaigns, tracked, companyRows = [], postsBySlug = new Map() }) {
  const counts = new Map()
  for (const c of campaigns) {
    if (!c.insurerSlug) continue
    counts.set(c.insurerSlug, (counts.get(c.insurerSlug) ?? 0) + 1)
  }
  const official = new Map(companyRows.map((r) => [r.slug, r]))
  const rows = tracked.map((t) => {
    const o = official.get(t.slug)
    return {
      slug: t.slug,
      name: t.name,
      count: counts.get(t.slug) ?? 0,
      hasPage: t.campaignPage !== false,
      voluntaryFund: numOrNull(o?.voluntaryFund),
      voluntaryShare: numOrNull(o?.voluntaryShare),
      participants: numOrNull(o?.participants),
      posts: postsBySlug.get(t.slug) ?? 0,
    }
  })
  return [...rows].sort(compareRows)
}

function compareRows(a, b) {
  if (a.count !== b.count) return b.count - a.count
  const fa = a.voluntaryFund ?? -1
  const fb = b.voluntaryFund ?? -1
  if (fa !== fb) return fb - fa
  return a.name.localeCompare(b.name, 'tr')
}
