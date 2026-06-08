import { useEffect, useRef, useState } from 'react'

/** IntersectionObserver yoksa veya reduced-motion ise eleman anında görünür sayılır. */
function startsVisible() {
  if (typeof window === 'undefined') return true
  if (typeof IntersectionObserver === 'undefined') return true
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

/**
 * Eleman görünür alana ilk girdiğinde `true` döndürür (tek seferlik).
 * @param {string} [rootMargin]
 * @returns {[import('react').RefObject<HTMLElement>, boolean]}
 */
export function useInView(rootMargin = '0px 0px -12% 0px') {
  const ref = useRef(null)
  const [inView, setInView] = useState(startsVisible)

  useEffect(() => {
    if (inView) return
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true)
            observer.disconnect()
          }
        }
      },
      { rootMargin },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [inView, rootMargin])

  return [ref, inView]
}
