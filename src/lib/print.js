/**
 * Yazdırma / "PDF olarak kaydet" yardımcıları.
 *
 * Ayrı bir PDF kütüphanesi yerine tarayıcının yerleşik yazdırma motorunu
 * kullanırız: Türkçe karakterler (ş, ğ, İ, ı …) kusursuz işlenir, metin
 * seçilebilir kalır ve pakete tek bir KB bile eklenmez. Görünüm `print.css`
 * ile biçimlenir.
 */

/**
 * Bugünün tarihiyle ASCII-güvenli bir dosya adı üretir
 * (ör. "Kampanya-Radari-2026-06-09"). Tarayıcı kaydedilen PDF'in varsayılan
 * adını `document.title`'dan türettiği için boşluk/Türkçe karakter içermez.
 * @param {string} [prefix]
 * @returns {string}
 */
export function pdfFilename(prefix = 'Kampanya-Radari-Rapor') {
  const d = new Date()
  const stamp = [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
  return `${prefix}-${stamp}`
}

/**
 * Tarayıcının yazdır / PDF olarak kaydet diyaloğunu açar.
 *
 * Kaydedilen dosyanın varsayılan adı `document.title`'dan geldiği için, başlığı
 * yazdırma süresince geçici olarak `filename`'e çevirir ve diyalog kapandığında
 * (`afterprint`) eski haline döndürür.
 * @param {string} [filename]
 */
export function printToPdf(filename) {
  if (typeof window === 'undefined' || typeof window.print !== 'function') return

  const original = document.title
  if (filename) {
    document.title = filename
    const restore = () => {
      document.title = original
      window.removeEventListener('afterprint', restore)
    }
    window.addEventListener('afterprint', restore)
  }

  window.print()
}
