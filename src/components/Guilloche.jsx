import { useMemo } from 'react'
import { guillocheBand, guillocheRosette } from '../lib/guilloche.js'

const BAND_W = 320
const BAND_H = 40
const ROSETTE = 200

/**
 * Yatay güvenlik baskısı şeridi — kampanya id'sinden determinist. Dekoratif
 * (aria-hidden); rengi `currentColor` (kategori mürekkebi CSS'ten gelir).
 * preserveAspectRatio="none": şerit kart genişliğine yayılır, çizgi kalınlığı
 * vector-effect ile sabit kalır.
 */
export function GuillocheBand({ seed, className, lines = 9 }) {
  const paths = useMemo(
    () => guillocheBand(seed, { width: BAND_W, height: BAND_H, lines }),
    [seed, lines],
  )
  return (
    <svg
      className={className}
      viewBox={`0 0 ${BAND_W} ${BAND_H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke="currentColor" strokeWidth="0.75">
        {paths.map((d, i) => (
          <path key={i} d={d} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </svg>
  )
}

/** Banknot köşe rozeti (spirograf). Dekoratif; rengi `currentColor`. */
export function GuillocheRosette({ seed, className, curves = 3 }) {
  const paths = useMemo(() => guillocheRosette(seed, { size: ROSETTE, curves }), [seed, curves])
  return (
    <svg
      className={className}
      viewBox={`0 0 ${ROSETTE} ${ROSETTE}`}
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke="currentColor" strokeWidth="0.6">
        {paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  )
}
