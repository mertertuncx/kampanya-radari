import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { DAY_MS, TR_OFFSET_MS, trDayIndex } from '../../lib/tr-date.js'

/** Gece yarısı zamanlayıcısına eklenen pay: saat kaymasında bir önceki güne düşmesin. */
const MIDNIGHT_SLACK_MS = 1_000

/**
 * Bir sonraki 00:00 (İstanbul) anına kalan ms (+ küçük pay).
 * @param {number} nowMs
 */
export function msUntilNextTrDay(nowMs) {
  const nextDayStartMs = (trDayIndex(new Date(nowMs)) + 1) * DAY_MS - TR_OFFSET_MS
  return Math.max(0, nextDayStartMs - nowMs) + MIDNIGHT_SLACK_MS
}

/**
 * Sayfa kararları (süresi dolma, "son gün", "yeni", veri yaşı) TR takvim günü
 * çözünürlüğündedir. Gün değişmediyse ÖNCEKİ referans döner → canlı model,
 * 3B sahne vb. boşuna yeniden kurulmaz; değiştiyse yeni an.
 * @param {Date} prev
 * @param {number} nowMs
 * @returns {Date}
 */
export function nextNow(prev, nowMs) {
  return trDayIndex(new Date(nowMs)) === trDayIndex(prev) ? prev : new Date(nowMs)
}

/**
 * Uygulamanın tek "şimdi"si. Eskiden mount anında donuyordu: sekme TR gece
 * yarısını geçip açık kalınca biten kampanyalar "Son gün" kalıyordu. Yenilenir:
 * sekme yeniden görünür olunca, bfcache dönüşünde, TR gece yarısında ve baskıdan
 * hemen ÖNCE (`beforeprint` — flushSync ile; App bu hook'u usePrintReport'tan
 * önce çağırır ki dinleyici raporu bağlayandan önce koşsun).
 * @returns {Date}
 */
export function useNow() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    let timer = 0
    const refresh = () => setNow((prev) => nextNow(prev, Date.now()))
    const schedule = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        refresh()
        schedule()
      }, msUntilNextTrDay(Date.now()))
    }
    const onWake = () => {
      if (document.visibilityState !== 'visible') return
      refresh()
      schedule() // uyku/arka plan kısıtı zamanlayıcıyı kaydırmış olabilir
    }
    const onBeforePrint = () => flushSync(refresh)

    schedule()
    document.addEventListener('visibilitychange', onWake)
    window.addEventListener('pageshow', onWake)
    window.addEventListener('beforeprint', onBeforePrint)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('pageshow', onWake)
      window.removeEventListener('beforeprint', onBeforePrint)
    }
  }, [])

  return now
}
