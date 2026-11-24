import { useCallback, useRef, useState, useSyncExternalStore } from 'react'
import { focusBeforeAlert, restoreFocusFromAlert } from './alert-focus.js'
import { printReportLoadFailures, subscribeLoadState } from './print-loader.js'
import './print-pending.css'

const OVERLAY_VAR = '--bottom-overlay-h'

/**
 * Alttaki sabit uyarının yüksekliğini html'e yazar (--bottom-overlay-h): base.css
 * bunu `scroll-padding-bottom` ve belge sonu payı olarak kullanır, böylece
 * tarayıcının kendi odak kaydırması uyarının arkasında kalmaz. Temizlik döner.
 */
function measureBottomOverlay(node) {
  const root = document.documentElement
  const write = () => root.style.setProperty(OVERLAY_VAR, `${Math.ceil(node.getBoundingClientRect().height)}px`)
  write()
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(write)
  ro?.observe(node)
  return () => {
    ro?.disconnect()
    root.style.removeProperty(OVERLAY_VAR)
  }
}

/**
 * Uyarının ref'i: alttaki katman ölçümü + odak geri dönüşü.
 * Bağlanırken o anki odak saklanır; kapanırken odak uyarının İÇİNDEYSE "PDF rapor"
 * tetiğine (yoksa saklanan öğeye) taşınır — Kapat düğmesi DOM'dan kalkınca odak
 * <body>'ye düşmesin. Uyarı kendiliğinden kalkarsa (yeniden deneme başardı) ref
 * temizliği aynı geri dönüşü dener (odak hâlâ içerideyse).
 */
function useAlertFocusReturn() {
  const nodeRef = useRef(null)
  const priorRef = useRef(null)
  const attach = useCallback(
    (node) => {
      if (!node) return undefined
      nodeRef.current = node
      priorRef.current = focusBeforeAlert(node)
      const release = measureBottomOverlay(node)
      return () => {
        restoreFocusFromAlert(node, priorRef.current)
        nodeRef.current = null
        release()
      }
    },
    [],
  )
  const restore = useCallback(() => restoreFocusFromAlert(nodeRef.current, priorRef.current), [])
  return { attach, restore }
}

/**
 * Rapor chunk'ı henüz yüklenmemişken ya da YÜKLENEMEDİYSE bağlanan dürüst not.
 * Eager ve minik.
 *
 * - Yükleniyor: baskıya "birkaç saniye sonra yeniden deneyin" notu (doğru —
 *   chunk inince ikinci deneme tam raporu basar).
 * - Yüklenemedi: yeniden deneme çoğu tarayıcıda işe YARAMAZ (başarısız modül
 *   isteği önbelleklenir, bkz. print-loader) → baskı notu ve ekrandaki uyarı
 *   sayfanın yenilenmesini ister; uyarıda "Sayfayı yenile" eylemi vardır.
 *   Ekran uyarısı `.print-report` dışındadır (print.css baskıda gizler).
 */
export default function PrintPending() {
  const failures = useSyncExternalStore(
    subscribeLoadState,
    printReportLoadFailures,
    printReportLoadFailures,
  )
  // Kapatılan uyarı, YENİ bir başarısızlık gelene kadar kapalı kalır.
  const [dismissedAt, setDismissedAt] = useState(0)
  const { attach: attachAlert, restore: restoreFocus } = useAlertFocusReturn()
  const failed = failures > 0
  const dismiss = () => {
    restoreFocus() // uyarı henüz DOM'dayken: odak içerideyse dışarı taşınır
    setDismissedAt(failures)
  }

  return (
    <>
      <div className="print-report print-report--pending">
        <p className="print-pending__brand">
          Kampanya<span>Radarı</span>
        </p>
        {failed ? (
          <>
            <p className="print-pending__title">PDF raporu yüklenemedi</p>
            <p className="print-pending__text">
              Rapor dosyası indirilemedi (bağlantı kesilmiş olabilir). Sayfayı yenileyip
              “PDF rapor” düğmesini yeniden deneyin.
            </p>
          </>
        ) : (
          <>
            <p className="print-pending__title">PDF raporu henüz hazır değil</p>
            <p className="print-pending__text">
              Rapor dosyası arka planda yükleniyor. Birkaç saniye sonra yazdırmayı ya da
              “PDF rapor” düğmesini yeniden deneyin.
            </p>
          </>
        )}
      </div>
      {failed && failures > dismissedAt ? (
        // Uyarı bağlandığı commit'te ve boyu değiştikçe ölçülür (--bottom-overlay-h →
        // scroll-padding-bottom + belge sonu payı).
        <div
          ref={attachAlert}
          className="print-alert"
          role="alert"
          data-bottom-overlay=""
        >
          <p className="print-alert__text">
            <strong className="print-alert__title">PDF raporu yüklenemedi.</strong> Bağlantı
            kesilmiş olabilir; sayfayı yenileyip yeniden deneyin.
          </p>
          <div className="print-alert__actions">
            <button
              type="button"
              className="print-alert__action"
              onClick={() => window.location.reload()}
            >
              Sayfayı yenile
            </button>
            <button
              type="button"
              className="print-alert__dismiss"
              onClick={dismiss}
            >
              Kapat
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}
