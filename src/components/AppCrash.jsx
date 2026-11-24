import './AppCrash.css'

/**
 * Kök hata yedeği — uygulama render'da bütünüyle patlarsa beyaz sayfa yerine
 * gösterilir. Bağımsızdır (hook/motion/veri yok) → kendisi patlayamaz.
 */
export default function AppCrash() {
  return (
    <main className="app-crash" role="alert">
      <span className="app-crash__mark" aria-hidden="true" />
      <h1 className="app-crash__title">Kampanya Radarı şu an açılamadı</h1>
      <p className="app-crash__text">
        Sayfa beklenmedik bir hatayla karşılaştı. Bağlantınızı kontrol edip sayfayı
        yenilemeyi deneyin.
      </p>
      <button
        type="button"
        className="app-crash__action"
        onClick={() => window.location.reload()}
      >
        Sayfayı yenile
      </button>
    </main>
  )
}
