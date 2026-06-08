import './Hero.css'

export default function Hero({
  active,
  total,
  endingSoon,
  bes,
  hayat,
  isSampleData,
}) {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="container hero__grid">
        <div className="hero__lead">
          <p className="eyebrow hero__eyebrow">
            Türkiye · Bireysel emeklilik &amp; yaşam
          </p>
          <h1 id="hero-title" className="hero__title">
            Devam eden BES ve hayat sigortası kampanyaları,{' '}
            <em>tek ekranda.</em>
          </h1>
          <p className="hero__sub">
            Şirketlerin kendi sayfalarından derlenen güncel ürün kampanyalarını
            karşılaştırın — ödüller, son tarihler ve doğrudan kaynak bağlantısı
            bir arada.
          </p>
        </div>

        <aside className="hero__stat" aria-label="Özet istatistik">
          <span className="hero__stat-num tabular">{active}</span>
          <span className="hero__stat-label">
            aktif kampanya
            <span className="hero__stat-total tabular"> / {total} toplam</span>
          </span>
          {endingSoon > 0 && (
            <span className="hero__stat-soon">
              <span className="hero__stat-soon-dot" aria-hidden="true" />
              {endingSoon} kampanya yakında bitiyor
            </span>
          )}
        </aside>
      </div>

      {total > 0 && (
        <div className="container">
          <div
            className="hero__split"
            role="img"
            aria-label={`${bes} BES, ${hayat} hayat sigortası kampanyası`}
          >
            <span
              className="hero__split-bar"
              data-cat="bes"
              style={{ '--n': bes }}
            />
            <span
              className="hero__split-bar"
              data-cat="hayat"
              style={{ '--n': hayat }}
            />
          </div>
          <div className="hero__split-legend">
            <span className="hero__legend-item">
              <i className="hero__dot" data-cat="bes" aria-hidden="true" />
              <strong className="tabular">{bes}</strong> BES
            </span>
            <span className="hero__legend-item">
              <i className="hero__dot" data-cat="hayat" aria-hidden="true" />
              <strong className="tabular">{hayat}</strong> Hayat Sigortası
            </span>
          </div>
        </div>
      )}

      {isSampleData && (
        <div className="container">
          <p className="hero__notice" role="status">
            <strong>Örnek veriler gösteriliyor.</strong> Gerçek kampanyalar,
            ilgili şirket sayfalarının bağlantıları eklenip{' '}
            <code>npm run fetch:campaigns</code> çalıştırıldığında otomatik
            yüklenecek.
          </p>
        </div>
      )}
    </section>
  )
}
