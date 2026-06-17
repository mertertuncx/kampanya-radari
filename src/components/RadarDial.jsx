import { campaigns } from '../data/campaigns.js'
import { insurersOf } from '../lib/campaigns.js'
import { TRACKED_INSURERS } from '../data/insurers.js'
import { useCountUp } from '../hooks/useCountUp.js'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import './RadarDial.css'

const N = TRACKED_INSURERS.length

/**
 * Radar kadranı — merkezde aktif kampanya sayısı, çevrede izlenen firmalar.
 * Sweep kolu dönerken bir firmanın üstünden geçtiğinde o firma yüksek parlar
 * (CSS faz gecikmesiyle sweep'e tam senkron); aktif kampanyalı firmalar geçiş
 * sonrası kampanya sayısına göre daha sönük parlamaya devam eder, pasifler söner.
 * Sayım/parlaklık yalnız gerçek veriden (insurersOf). reduced-motion'da sweep
 * durur; aktif firmalar statik (sönük) yanık kalır.
 *
 * Aktif kampanyalı bir firma etiketine tıklanınca o firmaya filtreler
 * (onSelectInsurer) — Kapsam ağıyla aynı davranış. Filtreye geçen ad gerçek
 * veriden (insurersOf → c.insurer) gelir, TRACKED `name`'den değil; böylece
 * filterByInsurer'ın ad eşleşmesi her zaman tutar. role="img" yalnız görsel
 * kadranı sarar; etiketler dışında kalır ki tıklanabilir butonlar erişilebilir
 * olsun (img alt-ağacına gömülü/aria-hidden olmaz).
 * @param {{ count:number, onSelectInsurer?: (insurer:string)=>void }} props
 */
export default function RadarDial({ count, onSelectInsurer }) {
  const bySlug = new Map(insurersOf(campaigns).map((i) => [i.slug, i]))
  const max = Math.max(1, ...[...bySlug.values()].map((i) => i.count))
  const [ref, shown] = useCountUp(count, { durationMs: 1150 })
  // Mobilde isimler daire içinde kalsın diye yarıçap küçülür (masaüstü 46%).
  const isMobile = useMediaQuery('(max-width: 899px)')
  const R = isMobile ? 33 : 46

  const firms = TRACKED_INSURERS.map((f, i) => {
    const entry = bySlug.get(f.slug)
    const c = entry?.count ?? 0
    const angle = ((i / N) * 360 - 90 + 360) % 360 // 0=12 yönü, saat yönünde
    const rad = (angle * Math.PI) / 180
    const cos = Math.cos(rad)
    return {
      slug: f.slug,
      label: f.short ?? f.name,
      insurer: entry?.insurer ?? f.name, // filtreye geçen gerçek ad (c.insurer)
      count: c,
      g: c > 0 ? c / max : 0,
      phase: angle / 360,
      x: 50 + cos * R,
      y: 50 + Math.sin(rad) * R,
      side: cos > 0.34 ? 'right' : cos < -0.34 ? 'left' : 'center',
    }
  })

  return (
    <div className="dial">
      <div
        className="dial__scope"
        role="img"
        aria-label={`Radar — ${count} aktif kampanya, ${N} firma taranıyor`}
      >
        <svg className="dial__grid" viewBox="0 0 240 240" aria-hidden="true">
          <circle cx="120" cy="120" r="118" className="dial__ring" />
          <circle cx="120" cy="120" r="82" className="dial__ring" />
          <circle cx="120" cy="120" r="46" className="dial__ring" />
          <line x1="120" y1="3" x2="120" y2="237" className="dial__cross" />
          <line x1="3" y1="120" x2="237" y2="120" className="dial__cross" />
        </svg>

        <div className="dial__sweep" aria-hidden="true">
          <span className="dial__arm" />
        </div>

        <div className="dial__center" aria-hidden="true">
          <span className="dial__count tabular" ref={ref}>
            {shown}
          </span>
          <span className="dial__count-label">aktif kampanya</span>
        </div>
      </div>

      <ul className="dial__labels">
        {firms.map((f) => {
          const interactive = f.count > 0 && typeof onSelectInsurer === 'function'
          return (
            <li
              key={f.slug}
              className="dial__label"
              data-active={f.count > 0 ? 'true' : undefined}
              data-side={f.side}
              style={{
                left: `${f.x}%`,
                top: `${f.y}%`,
                '--phase': f.phase,
                '--g': f.g,
              }}
            >
              {interactive ? (
                <button
                  type="button"
                  className="dial__label-btn"
                  onClick={() => onSelectInsurer(f.insurer)}
                  aria-label={`${f.insurer}, ${f.count} aktif kampanya — kampanyalarını listele`}
                >
                  {f.label}
                  <sup className="dial__label-n" aria-hidden="true">
                    {f.count}
                  </sup>
                </button>
              ) : (
                <span className="dial__label-txt" aria-hidden="true">
                  {f.label}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
