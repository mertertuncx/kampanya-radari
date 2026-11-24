import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { pdfFilename, printToPdf } from '../../lib/print.js'
import {
  loadPrintReport,
  loadedPrintReport,
  printReportLoadFailures,
  scheduleIdle,
} from './print-loader.js'

const reportLoadError = (err) => globalThis.reportError?.(err)

/** Yazdırma bitince: chunk yüklenemediyse PrintPending bağlı kalır (ekrandaki
 *  "sayfayı yenile" uyarısı + sonraki baskıda dürüst not), değilse her şey sökülür. */
const settledMode = () => (printReportLoadFailures() > 0 ? 'pending' : 'off')

/**
 * PDF raporunun yaşam döngüsü: boşta önceden yükle, yalnız yazdırırken bağla.
 *
 * - "PDF rapor" düğmesi (`exportPdf`): chunk beklenir → rapor flushSync ile
 *   senkron bağlanır → yazdırma diyaloğu açılır. Bir yazdırma sürerken gelen
 *   ikinci basış YOK SAYILIR (çift diyalog / sekme başlığının dosya adında
 *   takılması). Chunk inmezse diyalog AÇILMAZ: PrintPending ekranda "yüklenemedi
 *   — sayfayı yenileyin" uyarısı gösterir (boş/yer tutucu PDF basılmaz).
 * - Ctrl+P / tarayıcı menüsü (`beforeprint`): chunk yüklüyse rapor flushSync ile
 *   AYNI olay içinde bağlanır (tarayıcı baskı anlık görüntüsünü bundan sonra alır).
 * - BİLİNEN SINIR: chunk henüz yüklenmemişken (sayfa açılışının ilk birkaç
 *   saniyesi) Ctrl+P'ye basılırsa senkron bağlama imkânsızdır — boş sayfa yerine
 *   dürüst bir "rapor hazırlanıyor" notu basılır ve chunk arkada yüklenir; ikinci
 *   denemede tam rapor çıkar. (Yalnız DevTools "print" medya emülasyonu
 *   beforeprint tetiklemez → orada rapor bağlanmaz.)
 * - `afterprint`: rapor sökülür (ekranda gizli büyük tabloları DOM'da tutmayız).
 *
 * @returns {{ Report: import('react').ComponentType<any>|null,
 *   mode: 'off'|'on'|'pending', exportPdf: () => Promise<void> }}
 */
export function usePrintReport() {
  const [Report, setReport] = useState(() => loadedPrintReport())
  const [mode, setMode] = useState('off')
  // "PDF rapor" akışı sürüyor mu (yükleme + açık diyalog) — çift basış kilidi.
  const busyRef = useRef(false)

  // Boşta önceden yükle (yalnız indir; bağlama yazdırmada).
  useEffect(() => {
    if (loadedPrintReport()) return undefined
    return scheduleIdle(() => {
      loadPrintReport().catch(reportLoadError)
    })
  }, [])

  useEffect(() => {
    const onBeforePrint = () => {
      const ready = loadedPrintReport()
      if (ready) {
        flushSync(() => {
          setReport(() => ready)
          setMode('on')
        })
        return
      }
      flushSync(() => setMode('pending'))
      loadPrintReport()
        .then((loaded) => setReport(() => loaded))
        .catch(reportLoadError)
    }
    const onAfterPrint = () => {
      busyRef.current = false
      setMode(settledMode())
    }
    window.addEventListener('beforeprint', onBeforePrint)
    window.addEventListener('afterprint', onAfterPrint)
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint)
      window.removeEventListener('afterprint', onAfterPrint)
    }
  }, [])

  const exportPdf = useCallback(async () => {
    if (busyRef.current) return
    busyRef.current = true
    let loaded
    try {
      loaded = await loadPrintReport()
    } catch (err) {
      // Chunk inmedi (ör. ağ koptu): diyalog açılmaz; PrintPending ekranda
      // yenileme uyarısını gösterir (başarısızlık print-loader'da yayınlandı).
      reportLoadError(err)
      busyRef.current = false
      setMode('pending')
      return
    }
    flushSync(() => {
      setReport(() => loaded)
      setMode('on')
    })
    const opened = printToPdf(pdfFilename())
    if (!opened) {
      // Tarayıcı print()'i yok saydı (beforeprint/afterprint gelmez): kilidi aç,
      // bağlı raporu sök — afterprint'i bekleyen bir durum kalmasın.
      busyRef.current = false
      setMode(settledMode())
    }
  }, [])

  return { Report, mode, exportPdf }
}
