import { useMemo } from 'react'
import { useInView } from '../hooks/useInView.js'
import { insurersOf } from '../lib/campaigns.js'
import { TRACKED_INSURERS } from '../data/insurers.js'
import './CoverageNetwork.css'

// Kısa addan iki harfli monogram (radar düğümü rozeti) — tek tip görsel sistem.
// Çok kelimeli ad → ilk iki kelimenin baş harfi; tek kelime → ilk iki harf.
function monogram(short) {
  const words = short.trim().split(/\s+/)
  const letters =
    words.length >= 2 ? words[0][0] + words[1][0] : short.slice(0, 2)
  return letters.toLocaleUpperCase('tr')
}

/**
 * Kapsam ağı — radarın sürekli taradığı BES + hayat sigortası şirketleri evreni
 * (EGM hayat+emeklilik listesi). Her şirket bir monogram düğümü: aktif
 * kampanyalı olanlar neon teal + gerçek kampanya sayısı, kampanyası olmayanlar
 * "izlemede" (sönük). Sayılar yalnız gerçek veriden (insurersOf → slug). Aktif
 * düğüm tıklanınca o şirkete filtreler (onSelectInsurer); görünür alana girince
 * kademeli (staggered) belirir, reduced-motion'da anında.
 * @param {{ campaigns: Array, onSelectInsurer?: (insurer:string)=>void }} props
 */
export default function CoverageNetwork({ campaigns, onSelectInsurer }) {
  const [ref, inView] = useInView()

  // Aktif olanlar önce (kampanya sayısına göre), sonra izlemedekiler (ada göre).
  const nodes = useMemo(() => {
    const counts = new Map(insurersOf(campaigns).map((i) => [i.slug, i.count]))
    return TRACKED_INSURERS.map((f) => ({
      slug: f.slug,
      name: f.name,
      mono: monogram(f.short ?? f.name),
      count: counts.get(f.slug) ?? 0,
    })).sort((a, b) => {
      const aOn = a.count > 0
      const bOn = b.count > 0
      if (aOn !== bOn) return aOn ? -1 : 1
      if (aOn && a.count !== b.count) return b.count - a.count
      return a.name.localeCompare(b.name, 'tr')
    })
  }, [campaigns])

  const total = nodes.length
  const activeCount = nodes.filter((n) => n.count > 0).length

  return (
    <section
      className="coverage"
      aria-labelledby="coverage-title"
      ref={ref}
      data-reveal={inView}
    >
      <div className="container coverage__inner">
        <header className="coverage__head">
          <p className="coverage__eyebrow label">Kapsam ağı</p>
          <h2 id="coverage-title" className="coverage__title">
            İzlenen sigorta şirketleri
          </h2>
          <p className="coverage__lede">
            Radar, Türkiye’nin{' '}
            <strong>{total} hayat &amp; emeklilik şirketinin</strong> kampanya
            sayfalarını sürekli tarar; şu an{' '}
            <strong className="coverage__lede-on">{activeCount}’i</strong> aktif
            kampanyalı.
          </p>
        </header>

        <ul className="coverage__grid">
          {nodes.map((n, i) => {
            const active = n.count > 0
            const interactive = active && typeof onSelectInsurer === 'function'
            const Tag = interactive ? 'button' : 'div'
            return (
              <li
                className="coverage__cell"
                key={n.slug}
                style={{ '--i': Math.min(i, 11) }}
              >
                <Tag
                  className="node"
                  data-active={active || undefined}
                  type={interactive ? 'button' : undefined}
                  onClick={interactive ? () => onSelectInsurer(n.name) : undefined}
                  aria-label={
                    interactive
                      ? `${n.name}, ${n.count} aktif kampanya — kampanyalarını listele`
                      : undefined
                  }
                >
                  <span className="node__mono mono" aria-hidden="true">
                    {n.mono}
                  </span>
                  <span className="node__body">
                    <span className="node__name">{n.name}</span>
                    <span className="node__status">
                      {active ? (
                        <>
                          <span className="node__count tabular">{n.count}</span>
                          <span className="node__count-label">kampanya</span>
                        </>
                      ) : (
                        <span className="node__idle">izlemede</span>
                      )}
                    </span>
                  </span>
                  <span
                    className="node__dot"
                    data-active={active || undefined}
                    aria-hidden="true"
                  />
                </Tag>
              </li>
            )
          })}
        </ul>

        <p className="coverage__foot mono">
          Kaynak: EGM hayat &amp; emeklilik şirketleri · kampanyası olmayan firma
          “izlemede” olarak gösterilir.
        </p>
      </div>
    </section>
  )
}
