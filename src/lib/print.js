/**
 * Yazdırma / "PDF olarak kaydet" yardımcıları.
 *
 * Ayrı bir PDF kütüphanesi yerine tarayıcının yerleşik yazdırma motorunu
 * kullanırız: Türkçe karakterler (ş, ğ, İ, ı …) kusursuz işlenir, metin
 * seçilebilir kalır ve pakete tek bir KB bile eklenmez. Görünüm `print.css`
 * ile biçimlenir.
 */
import { trDateString } from './tr-date.js'

/**
 * Rapor tarihiyle AYNI Türkiye takvim gününü taşıyan ASCII-güvenli dosya adı
 * (ör. "Kampanya-Radari-Rapor-2026-06-09"). Tarayıcı kaydedilen PDF'in
 * varsayılan adını `document.title`'dan türettiği için boşluk/Türkçe karakter
 * içermez. Cihaz saat dilimi kullanılmaz: rapor kapağı TR gününü basar.
 * @param {string} [prefix]
 * @param {Date} [date]
 * @returns {string}
 */
export function pdfFilename(prefix = 'Kampanya-Radari-Rapor', date = new Date()) {
  return `${prefix}-${trDateString(date)}`
}

/** Yazdırma süresince geçici başlıktan ÖNCEKİ gerçek başlık (yoksa null). Üst
 *  üste çağrıda ikinci çağrı başlığı zaten dosya adıyken yakalamasın diye
 *  modül düzeyinde tek kez tutulur. */
let titleBeforePrint = null

function restoreTitle() {
  if (titleBeforePrint === null) return
  document.title = titleBeforePrint
  titleBeforePrint = null
}

/**
 * Tarayıcının yazdır / PDF olarak kaydet diyaloğunu açar.
 *
 * Kaydedilen dosyanın varsayılan adı `document.title`'dan geldiği için başlık
 * yazdırma süresince `filename` olur ve `afterprint`'te geri döner. Tarayıcı
 * çağrıyı YOK SAYARSA (ör. Chrome "too frequent calls to print()") ne
 * `beforeprint` ne `afterprint` gelir → başlık hemen geri alınır; aksi halde
 * sekme başlığı dosya adı olarak kalıyordu. Spec gereği `beforeprint`,
 * `print()` içinde eşzamanlı ateşlenir; ölçüt budur.
 * @param {string} [filename]
 * @returns {boolean} yazdırma diyaloğu gerçekten açıldı mı (beforeprint geldi mi)
 */
export function printToPdf(filename) {
  if (typeof window === 'undefined' || typeof window.print !== 'function') return false

  let started = false
  const onBefore = () => {
    started = true
  }
  const onAfter = () => {
    window.removeEventListener('afterprint', onAfter)
    restoreTitle()
  }
  if (filename) {
    if (titleBeforePrint === null) titleBeforePrint = document.title
    document.title = filename
    window.addEventListener('afterprint', onAfter)
  }
  window.addEventListener('beforeprint', onBefore)
  try {
    window.print()
  } finally {
    window.removeEventListener('beforeprint', onBefore)
  }
  if (!started && filename) onAfter()
  return started
}
