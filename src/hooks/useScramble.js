import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { usePrefersReducedMotion, startsVisible } from './usePrefersReducedMotion.js'

const REVEAL_MARGIN = '0px 0px -10% 0px'

/** Tek rastgele rakam (0-9) — kilitlenmemiş haneler bununla titrer. */
function randomDigit() {
  return String(Math.floor(Math.random() * 10))
}

/**
 * Hedefin rakamlarını soldan sağa İLERLEYEREK kilitler; henüz kilitlenmemiş
 * haneler rastgele titrer. progress=1'de tam olarak gerçek hedef string'i döner
 * (dürüst — yanlış son değer asla gösterilmez). Sabit hane sayısı (tabular-dostu).
 * @param {string} digits
 * @param {number} progress 0..1
 * @returns {string}
 */
function scrambleString(digits, progress) {
  const len = digits.length
  const locked = Math.floor(progress * len)
  let out = ''
  for (let i = 0; i < len; i += 1) {
    out += i < locked ? digits[i] : randomDigit()
  }
  return out
}

/**
 * Gerçek bir tam sayıyı, eleman görünür alana girince hızlı rakam-karıştırma ile
 * gösterip soldan sağa gerçek rakamlara KİLİTLER ve tam hedefte oturur (dürüst
 * reveal; ara değerler yalnız sunum, hiçbir şey uydurulmaz). Reveal'dan SONRA
 * hedef değişirse yeni hedefe yeniden kilitlenir. reduced-motion (CANLI izlenir)
 * / IO yok / SSR / hedef=0 → anında hedef (rastgele hane ASLA görünmez).
 * Yazdırmadan önce (beforeprint) hiç görünmemiş sayaç gerçek değere oturur.
 * Reveal ÖNCESİ: DOM'da GERÇEK rakamlar durur ama eleman görünmez tutulur
 * (visibility, aynı genişlik → CLS yok). Eskiden "makul görünen" uydurma bir
 * sayı (12 yerine "22") gösteriliyordu; görünüm altı şeritte bekleyen okur ve
 * sayfa-içi arama yanlış değeri görüyordu. Erişilebilir ad (aria-label /
 * görünmez gerçek değer) çağıranın işidir. useCountUp ile aynı sözleşme.
 * @param {number} target
 * @param {{durationMs?: number}} [opts]
 * @returns {[import('react').RefObject<HTMLElement>, string]}
 */
export function useScramble(target, { durationMs = 1150 } = {}) {
  const ref = useRef(null)
  const reduced = usePrefersReducedMotion()
  const targetStr = String(target)
  const instant = reduced || startsVisible() || target === 0
  const [revealed, setRevealed] = useState(startsVisible)
  const [frame, setFrame] = useState(null) // ara kare; null = gerçek değer
  const printSettled = useRef(false)
  const pending = !instant && !revealed

  // Boyamadan ÖNCE gizle/göster: reveal'a dek yer tutar, değer okunmaz.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    el.style.visibility = pending ? 'hidden' : ''
    return () => {
      el.style.visibility = ''
    }
  }, [pending])

  useEffect(() => {
    if (instant) return undefined
    const el = ref.current
    if (!el) return undefined
    let raf = 0
    let io = null
    // Yazdırma anlık görüntüsü React'in sonraki karesini beklemez → senkron oturt.
    const onPrint = () => {
      if (io) io.disconnect()
      cancelAnimationFrame(raf)
      if (!revealed) printSettled.current = true // reveal tetiklenince yeniden karıştırma
      flushSync(() => {
        setRevealed(true)
        setFrame(null)
      })
    }
    window.addEventListener('beforeprint', onPrint)
    if (!revealed) {
      io = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return
          io.disconnect()
          setRevealed(true) // effect yeniden koşar → karıştırma başlar
        },
        { rootMargin: REVEAL_MARGIN },
      )
      io.observe(el)
    } else if (printSettled.current) {
      printSettled.current = false
    } else {
      let t0 = 0
      const tick = (now) => {
        if (!t0) t0 = now
        const progress = Math.min(1, (now - t0) / durationMs)
        if (progress >= 1) {
          setFrame(null) // dürüst son durum: tam gerçek string
          return
        }
        setFrame(scrambleString(targetStr, progress))
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    return () => {
      window.removeEventListener('beforeprint', onPrint)
      if (io) io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [targetStr, durationMs, instant, revealed])

  if (instant || !revealed) return [ref, targetStr]
  return [ref, frame ?? targetStr]
}
