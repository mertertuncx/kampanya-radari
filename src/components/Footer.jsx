import { formatDate, formatRelative } from '../lib/campaigns.js'
import './Footer.css'

export default function Footer({ lastUpdated, isSampleData }) {
  return (
    <footer className="site-footer">
      <div className="container site-footer__inner">
        <div className="site-footer__brand">
          <span className="wordmark__mark" aria-hidden="true" />
          <p className="site-footer__name">Kampanya Radarı</p>
        </div>

        <p className="site-footer__disclaimer">
          Kampanya bilgileri ilgili sigorta ve emeklilik şirketlerinin kendi
          sayfalarından derlenir; bağlayıcı değildir ve değişebilir. Güncel ve
          kesin koşullar için her zaman kaynak sayfayı ve şirketle yapılan
          sözleşmeyi esas alın.
          {isSampleData && (
            <strong> Şu an örnek veriler gösterilmektedir.</strong>
          )}
        </p>

        {lastUpdated && (
          <p className="site-footer__meta">
            <span className="eyebrow">Son derleme</span>
            <time className="tabular" dateTime={lastUpdated}>
              {formatDate(lastUpdated)}
            </time>
            <span className="site-footer__rel">{formatRelative(lastUpdated)}</span>
          </p>
        )}
      </div>
    </footer>
  )
}
