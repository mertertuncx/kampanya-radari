import { campaigns } from '../data/campaigns.js'
import { insurersOf } from '../lib/campaigns.js'
import { TRACKED_INSURERS } from '../data/insurers.js'
import './InsurerRoster.css'

/**
 * Piyasa kapsamı şeridi — radarın izlediği tüm BES + hayat firmaları. Aktif
 * kampanyası olan firmalar kampanya sayısına göre PARLAR (neon glow; teal →
 * teal-bright); kampanyası olmayanlar sönük gri. Metin dolgusu her zaman
 * AA-okunur kalır (parlaklık glow ile verilir, opaklık düşürülerek değil).
 * Yalnız türetilebilir gerçek sayılar (insurersOf); uydurma yok.
 */
export default function InsurerRoster() {
  const counts = new Map(insurersOf(campaigns).map((i) => [i.slug, i.count]))
  const max = Math.max(1, ...counts.values())
  const rows = TRACKED_INSURERS.map((f) => ({
    ...f,
    count: counts.get(f.slug) ?? 0,
  })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'tr'))
  const activeCount = rows.filter((r) => r.count > 0).length

  return (
    <section
      className="roster"
      aria-label="İzlenen BES ve hayat sigortası firmaları"
    >
      <div className="container">
        <p className="roster__kicker label">
          Piyasa kapsamı · {rows.length} firma ·{' '}
          <span className="roster__kicker-active">{activeCount} aktif</span>
        </p>
        <ul className="roster__list">
          {rows.map((f) => (
            <li
              key={f.slug}
              className="roster__item"
              data-active={f.count > 0 ? 'true' : undefined}
              style={{ '--g': f.count > 0 ? f.count / max : 0 }}
            >
              <span className="roster__name">{f.name}</span>
              {f.count > 0 && (
                <sup
                  className="roster__count tabular"
                  aria-label={`${f.count} aktif kampanya`}
                >
                  {f.count}
                </sup>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
