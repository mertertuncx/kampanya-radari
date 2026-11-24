/**
 * PrintReport chunk yükleyicisi — rapor (fon tablosu ~170 KB JSON + tüm sosyal/
 * resmî özetler) ilk yük kritik yolundan çıkarılır; boşta (idle) önceden
 * yüklenir ve YALNIZ yazdırırken bağlanır.
 *
 * React.lazy bilinçli olarak KULLANILMAZ: lazy bileşen, modül önceden yüklenmiş
 * olsa bile ilk render'da bir mikro-görev askıya alınır; `beforeprint` içinde
 * flushSync ile senkron bağlama yapılamazdı (yazdırma anında yedek basılırdı).
 * Bunun yerine çözülmüş bileşen referansı modülde tutulur.
 *
 * HATA DURUMU: başarısız bir dinamik import'u Chromium ve WebKit modül
 * haritasında ÖNBELLEKLER — aynı adresi yeniden istemek ağa çıkmadan aynı
 * hatayı döndürür. Sonraki çağrı yine de dener (ağa çıkan motorlarda / CSS
 * ön-yükleme hatasında işe yarar) ama arayüz yeniden denemeye GÜVENMEZ:
 * başarısızlık sayısı yayınlanır, PrintPending kullanıcıya sayfayı yenilemesini
 * söyler (tek güvenilir kurtarma).
 */
import { retryFailedStylesheets, trackNewStylesheets } from './stylesheet-retry.js'

let loadedComponent = null
let pending = null
/** Başarısız yükleme sayısı (0 = hata yok). Yeni bir hata, kapatılmış uyarıyı
 *  yeniden gösterebilsin diye sayılır. */
let failures = 0
const listeners = new Set()

function setFailures(next) {
  if (next === failures) return
  failures = next
  listeners.forEach((fn) => fn())
}

function onLoaded(mod) {
  loadedComponent = mod.default
  setFailures(0)
  return loadedComponent
}

function onFailed(err) {
  pending = null
  setFailures(failures + 1)
  throw err
}

/** Ham chunk isteği. AYRI fonksiyondadır ve `.then` bu ifadeye ZİNCİRLENMEZ:
 *  Vite `import(x).then(...)` kalıbını ön-yükleme yardımcısının (__vitePreload)
 *  temel-modül geri çağrısının İÇİNE taşır. Bağımlı CSS düşünce yardımcı o geri
 *  çağrıyı hiç koşmadan reddeder → hata işleyicisi çalışmaz, reddedilmiş söz
 *  sekme ömrü boyunca önbellekte kalır ve "PDF rapor" sessizce hiçbir şey
 *  yapmazdı. Burada yardımcının sözü olduğu gibi döner; işleyiciler dışarıda. */
const importReportChunk = () => import('./PrintReport.jsx')

/**
 * Chunk'ı yükler (tekil — eşzamanlı çağrılar aynı söz'ü paylaşır). Hata olursa
 * (CSS ön-yüklemesi dâhil) söz sıfırlanır ve başarısızlık sayısı artar; sonraki
 * çağrı yeniden dener. Önceki denemede düşen CSS bu sefer yeniden istenir
 * (stylesheet-retry.js) — rapor stilsiz basılmaz. JS modülü düştüyse yeniden
 * deneme motor önbelleği yüzünden çoğu tarayıcıda aynı hatayı verir (dosya başı).
 * @returns {Promise<import('react').ComponentType<any>>}
 */
export function loadPrintReport() {
  if (!pending) {
    pending = trackNewStylesheets(globalThis.document, importReportChunk)
      .then((mod) => retryFailedStylesheets().then(() => mod))
      .then(onLoaded, onFailed)
  }
  return pending
}

/** Yüklenmişse bileşen, değilse null (senkron kontrol — beforeprint için). */
export function loadedPrintReport() {
  return loadedComponent
}

/** Başarısız yükleme sayısı (useSyncExternalStore anlık görüntüsü). */
export function printReportLoadFailures() {
  return failures
}

/**
 * Yükleme durumu değişince `cb` çağrılır; abonelikten çıkma fonksiyonu döner.
 * @param {() => void} cb
 * @returns {() => void}
 */
export function subscribeLoadState(cb) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

/** requestIdleCallback yoksa (Safari) bu kadar ms sonra yüklenir. */
export const IDLE_FALLBACK_MS = 2500
/** Boşta kalma hiç gelmezse en geç bu kadar ms sonra yüklenir. */
export const IDLE_TIMEOUT_MS = 6000

/**
 * Tarayıcı boşta kaldığında `cb`'yi çalıştırır; iptal fonksiyonu döner.
 * @param {() => void} cb
 * @returns {() => void}
 */
export function scheduleIdle(cb) {
  if (typeof window === 'undefined') return () => {}
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(cb, { timeout: IDLE_TIMEOUT_MS })
    return () => window.cancelIdleCallback?.(id)
  }
  const id = window.setTimeout(cb, IDLE_FALLBACK_MS)
  return () => window.clearTimeout(id)
}
