import { useMemo } from 'react'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import { matchCompanyToSlug } from '../../lib/official.js'

/** Resmî adı kısaltır: sondaki şirket tipi ekini ("A.Ş." vb.) söker (çip için). */
function cleanName(name) {
  return String(name || '')
    .replace(/\s+a\.?\s?ş\.?$/i, '')
    .trim()
}

/**
 * Resmî emeklilik şirketi evreni — her şirket bir çip. İzlediğimiz firmalar
 * parlak ve TIKLANABİLİR (kampanyalarına filtreler), izlemediklerimiz sönük.
 * İzlenen çipler slug'a göre tekilleşir (SEDDK aynı grubu iki tüzel kişi olarak
 * listeleyebilir — ör. iki Allianz). Şirket yoksa null döner.
 * @param {{companies:Array<{name:string,slug?:string|null}>, onSelectInsurer:(name:string)=>void}} props
 */
export default function CompanyUniverse({ companies = [], onSelectInsurer }) {
  const nameBySlug = useMemo(
    () => new Map(TRACKED_INSURERS.map((i) => [i.slug, i.name])),
    [],
  )
  const shortBySlug = useMemo(
    () => new Map(TRACKED_INSURERS.map((i) => [i.slug, i.short])),
    [],
  )

  const { tracked, untracked } = useMemo(() => {
    const seen = new Set()
    const trackedList = []
    const untrackedList = []
    for (const c of companies) {
      const raw = c.slug ?? matchCompanyToSlug(c.name, TRACKED_INSURERS)
      const slug = raw && nameBySlug.has(raw) ? raw : null
      if (slug) {
        if (seen.has(slug)) continue
        seen.add(slug)
        trackedList.push({ slug, label: shortBySlug.get(slug) || cleanName(c.name) })
      } else {
        untrackedList.push(cleanName(c.name))
      }
    }
    trackedList.sort((a, b) => a.label.localeCompare(b.label, 'tr'))
    untrackedList.sort((a, b) => a.localeCompare(b, 'tr'))
    return { tracked: trackedList, untracked: untrackedList }
  }, [companies, nameBySlug, shortBySlug])

  if (!companies.length) return null

  return (
    <div className="company-universe">
      <p className="company-universe__title label">Resmî şirket evreni</p>
      <ul className="company-universe__list">
        {tracked.map((t) => (
          <li key={t.slug}>
            <button
              type="button"
              className="company-chip is-tracked"
              onClick={() => onSelectInsurer?.(nameBySlug.get(t.slug))}
            >
              {t.label}
            </button>
          </li>
        ))}
        {untracked.map((name, i) => (
          <li key={`u-${i}`}>
            <span className="company-chip is-untracked" title="Henüz izlenmiyor">
              {name}
            </span>
          </li>
        ))}
      </ul>
      {tracked.length > 0 && (
        <p className="company-universe__hint mono">
          Parlak çipe tıkla → o şirketin kampanyalarına in
        </p>
      )}
    </div>
  )
}
