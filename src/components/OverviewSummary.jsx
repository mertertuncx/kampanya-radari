import './OverviewSummary.css'

/**
 * Tüm devam eden kampanyaların yapay zekâ ile derlenmiş değerlendirmesi:
 * JS'te hesaplanan kesin bilgiler (firma/tür/haftalık) çip olarak + AI paragrafı.
 * `text` yoksa (örnek veri) hiçbir şey çizmez.
 */
export default function OverviewSummary({
  text,
  count = 0,
  bes = 0,
  hayat = 0,
  facts = null,
}) {
  if (!text) return null

  return (
    <section className="ai-overview" aria-labelledby="ai-overview-eyebrow">
      <div className="container">
        <div className="ai-overview__panel">
          <div className="ai-overview__head">
            <p id="ai-overview-eyebrow" className="ai-overview__eyebrow">
              <span className="ai-overview__badge" aria-hidden="true">AI</span>
              Yapay zekâ özeti
            </p>
            <div className="ai-overview__chips" aria-hidden="true">
              <span className="ai-overview__chip" data-cat="bes">
                <strong className="tabular">{bes}</strong> BES
              </span>
              <span className="ai-overview__chip" data-cat="hayat">
                <strong className="tabular">{hayat}</strong> Hayat
              </span>
            </div>
          </div>

          {facts && (
            <ul className="ai-overview__facts">
              <li className="ai-overview__fact">
                <strong className="tabular">{facts.companies}</strong> firma
              </li>
              {facts.topInsurer && (
                <li className="ai-overview__fact">
                  <span className="ai-overview__fact-label">En çok</span>
                  {facts.topInsurer.insurer}{' '}
                  <strong className="tabular">({facts.topInsurer.count})</strong>
                </li>
              )}
              <li className="ai-overview__fact">
                <strong className="tabular">{facts.startedThisWeek}</strong> bu
                hafta başladı
              </li>
              <li className="ai-overview__fact">
                <strong className="tabular">{facts.endingThisWeek}</strong> bu
                hafta bitiyor
              </li>
            </ul>
          )}

          <p className="ai-overview__text">{text}</p>
          <p className="ai-overview__note">
            {count > 0 ? `${count} ` : ''}devam eden kampanyanın yapay zekâ ile
            derlenmiş kısa değerlendirmesidir; bilgilendirme amaçlıdır, bağlayıcı
            değildir.
          </p>
        </div>
      </div>
    </section>
  )
}
