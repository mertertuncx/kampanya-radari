import { formatDate } from '../lib/campaigns.js'
import KpiBand from './KpiBand.jsx'
import './Masthead.css'

/**
 * Veri-temelli pano başlığı: edisyon satırı + küçük başlık (H1, SEO/bağlam) +
 * "Rakamlarla" metrik bandı KAHRAMAN olarak (büyük, taranabilir sayılar). Dev
 * editöryel manşet yok — veri öne çıkar. Yapay zekâ özeti (`OverviewSummary`)
 * bilinçli olarak bunun DIŞINDA, App'te kardeş olarak çizilir; böylece baskıda
 * `.masthead` gizlenirken AI özeti PDF'te kalır.
 * @param {{
 *   stats: { active:number, total:number, [k:string]: unknown },
 *   isSampleData: boolean,
 *   lastUpdated?: string,
 * }} props
 */
export default function Masthead({ stats, isSampleData, lastUpdated }) {
  return (
    <section className="masthead" aria-labelledby="masthead-title">
      <div className="container masthead__inner">
        <div className="masthead__edition">
          <span className="label">Türkiye · Bireysel emeklilik &amp; yaşam</span>
          {lastUpdated && (
            <span className="label masthead__dateline">
              Sürüm · {formatDate(lastUpdated)}
            </span>
          )}
        </div>

        <h1 id="masthead-title" className="masthead__title">
          BES &amp; hayat sigortası kampanyaları
        </h1>

        <KpiBand stats={stats} />

        {isSampleData && (
          <p className="masthead__notice" role="status">
            <span className="label masthead__notice-kicker">Not</span>
            Örnek veriler gösteriliyor. Gerçek kampanyalar, ilgili şirket
            sayfalarının bağlantıları eklenip{' '}
            <code>npm run fetch:campaigns</code> çalıştırıldığında otomatik
            yüklenecek.
          </p>
        )}
      </div>
    </section>
  )
}
