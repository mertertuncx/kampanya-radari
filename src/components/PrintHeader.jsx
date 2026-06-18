import { useMemo } from 'react'
import { formatDate } from '../lib/campaigns.js'
import './PrintHeader.css'

/**
 * Yalnızca yazdırma/PDF çıktısında görünen belge başlığı (ekranda gizli).
 * O an listelenen (filtrelenmiş) kampanyaları özetler: tarih, sayım, firma,
 * kategori dağılımı, etkin filtre ve gerekiyorsa örnek-veri uyarısı.
 */
export default function PrintHeader({
  count = 0,
  companies = 0,
  bes = 0,
  hayat = 0,
  sadakat = 0,
  filterNote = '',
  isSampleData = false,
  lastUpdated = '',
}) {
  const printedAt = useMemo(() => formatDate(new Date().toISOString()), [])

  return (
    <header className="print-header" aria-hidden="true">
      <div className="print-header__top">
        <p className="print-header__brand">
          Kampanya<span>Radarı</span>
        </p>
        <p className="print-header__date tabular">{printedAt}</p>
      </div>

      <h1 className="print-header__title">
        BES ve Hayat Sigortası Kampanyaları
      </h1>
      <p className="print-header__lead">
        İlgili sigorta ve emeklilik şirketlerinin kendi sayfalarından derlenen
        güncel ürün kampanyaları.
      </p>

      <ul className="print-header__stats">
        <li>
          <strong className="tabular">{count}</strong> kampanya
        </li>
        <li>
          <strong className="tabular">{companies}</strong> firma
        </li>
        <li data-cat="bes">
          <strong className="tabular">{bes}</strong> BES
        </li>
        <li data-cat="hayat">
          <strong className="tabular">{hayat}</strong> Hayat
        </li>
        {sadakat > 0 && (
          <li data-cat="sadakat">
            <strong className="tabular">{sadakat}</strong> Sadakat
          </li>
        )}
      </ul>

      {filterNote && (
        <p className="print-header__filter">Filtre: {filterNote}</p>
      )}
      {isSampleData && (
        <p className="print-header__sample">
          Örnek veriler gösterilmektedir — gerçek kampanya verisi değildir.
        </p>
      )}
      {lastUpdated && (
        <p className="print-header__src">
          Veri derlenme tarihi: <span className="tabular">{formatDate(lastUpdated)}</span>
        </p>
      )}
    </header>
  )
}
