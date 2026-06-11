import { useEffect, useState } from 'react'

/**
 * Bir media query'yi CANLI dinler (ekran döndürme/yeniden boyutlandırmada
 * tepki verir). SSR/matchMedia yokken güvenli (false döner).
 * @param {string} query — ör. '(max-width: 899px)'
 * @returns {boolean}
 */
export function useMediaQuery(query) {
  const read = () =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia(query).matches
      : false
  const [matches, setMatches] = useState(read)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mql = window.matchMedia(query)
    const onChange = () => setMatches(mql.matches)
    onChange()
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [query])

  return matches
}
