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
 * @param {{ count:number, total:number }} props
 */
export default function RadarDial({ count }) {
  const counts = new Map(insurersOf(campaigns).map((i) => [i.slug, i.count]))
  const max = Math.max(1, ...counts.values())
  const [ref, shown] = useCountUp(count, { durationMs: 1150 })
  // Mobilde isimler daire içinde kalsın diye yarıçap küçülür (masaüstü 46%).
  const isMobile = useMediaQuery('(max-width: 899px)')
  const R = isMobile ? 33 : 46

  const firms = TRACKED_INSURERS.map((f, i) => {
    const c = counts.get(f.slug) ?? 0
    const angle = ((i / N) * 360 - 90 + 360) % 360 // 0=12 yönü, saat yönünde
    const rad = (angle * Math.PI) / 180
    const cos = Math.cos(rad)
    return {
      slug: f.slug,
      label: f.short ?? f.name,
      count: c,
      g: c > 0 ? c / max : 0,
      phase: angle / 360,
      x: 50 + cos * R,
      y: 50 + Math.sin(rad) * R,
      side: cos > 0.34 ? 'right' : cos < -0.34 ? 'left' : 'center',
    }
  })

  return (
    <div
      className="dial"
      role="img"
      aria-label={`Radar — ${count} aktif kampanya, ${N} firma taranıyor`}
    >
      <div className="dial__scope">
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

      <ul className="dial__labels" aria-hidden="true">
        {firms.map((f) => (
          <li
            key={f.slug}
            className="dial__label"
            data-active={f.count > 0 ? 'true' : undefined}
            data-side={f.side}
            style={{ left: `${f.x}%`, top: `${f.y}%`, '--phase': f.phase, '--g': f.g }}
          >
            {f.label}
            {f.count > 0 && <sup className="dial__label-n">{f.count}</sup>}
          </li>
        ))}
      </ul>
    </div>
  )
}
