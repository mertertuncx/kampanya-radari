import './RadarScope.css'

/**
 * Radar scope — imza görsel. SVG halkalar + crosshair + dönen conic "tarama"
 * wedge'i + firma blip'leri. Blip'ler firma sinyallerini temsil eder
 * (deterministik altın-açı konum); en aktif firma amber + büyük. Tarama
 * reduced-motion'da durur (statik scope; anlam kaybolmaz).
 * @param {{ blips?: Array<{label:string, weight:number}> }} props
 */
export default function RadarScope({ blips = [] }) {
  const max = Math.max(1, ...blips.map((b) => b.weight))

  return (
    <div
      className="radar"
      role="img"
      aria-label={`Radar — ${blips.length} firma sinyali izleniyor`}
    >
      <svg className="radar__grid" viewBox="0 0 240 240" aria-hidden="true">
        <circle cx="120" cy="120" r="116" className="radar__ring" />
        <circle cx="120" cy="120" r="78" className="radar__ring" />
        <circle cx="120" cy="120" r="40" className="radar__ring" />
        <line x1="120" y1="6" x2="120" y2="234" className="radar__cross" />
        <line x1="6" y1="120" x2="234" y2="120" className="radar__cross" />
      </svg>

      <div className="radar__sweep" aria-hidden="true" />
      <div className="radar__core" aria-hidden="true" />

      {blips.map((b, i) => {
        // Deterministik konum: altın açı + halka yarıçapı (16..41% merkezden)
        const angle = (i * 137.5 + 18) % 360
        const radius = 16 + ((i * 13) % 26)
        const x = 50 + Math.cos((angle * Math.PI) / 180) * radius
        const y = 50 + Math.sin((angle * Math.PI) / 180) * radius
        return (
          <span
            key={b.label}
            className="radar__blip"
            data-top={b.weight === max}
            style={{ left: `${x}%`, top: `${y}%`, '--bi': i }}
            title={`${b.label}: ${b.weight} kampanya`}
          />
        )
      })}
    </div>
  )
}
