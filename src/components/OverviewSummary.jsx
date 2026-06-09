import './OverviewSummary.css'

/**
 * Tüm devam eden kampanyaların yapay zekâ ile derlenmiş değerlendirmesi:
 * Editöryel tabela düzeni — küçük-kapital künye → kurşun paragraf →
 * tabular gerçek satırı → dipnot. JS'te hesaplanan kesin sayılar
 * gerçek satırında, AI paragrafı leadde. `text` yoksa hiçbir şey çizmez.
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
          {/* Tabela künyesi: küçük-kapital satır + ince çerçeveli AI etiketi */}
          <div className="ai-overview__head">
            <p id="ai-overview-eyebrow" className="ai-overview__eyebrow label">
              <span className="ai-overview__badge" aria-hidden="true">AI</span>
              Yapay zekâ özeti
            </p>
            <div className="ai-overview__chips" aria-hidden="true">
              <span className="ai-overview__chip" data-cat="bes">
                <span className="ai-overview__chip-tick" />
                <strong className="tabular">{bes}</strong> BES
              </span>
              <span className="ai-overview__chip" data-cat="hayat">
                <span className="ai-overview__chip-tick" />
                <strong className="tabular">{hayat}</strong> Hayat
              </span>
            </div>
          </div>

          {/* Lead — AI paragrafı önde */}
          <p className="ai-overview__text">{text}</p>

          {/* Kesin sayılar — tabular alt satır (küçük-kapital etiket + figür) */}
          {facts && (
            <ul className="ai-overview__facts">
              <li className="ai-overview__fact">
                <strong className="tabular">{facts.companies}</strong>
                <span className="ai-overview__fact-label">firma</span>
              </li>
              {facts.topInsurer && (
                <li className="ai-overview__fact" data-kind="text">
                  <span className="ai-overview__fact-label">En çok</span>
                  <span className="ai-overview__fact-name">
                    {facts.topInsurer.insurer}
                  </span>
                  <strong className="tabular">{facts.topInsurer.count}</strong>
                </li>
              )}
              <li className="ai-overview__fact">
                <strong className="tabular">{facts.startedThisWeek}</strong>
                <span className="ai-overview__fact-label">bu hafta başladı</span>
              </li>
              <li className="ai-overview__fact">
                <strong className="tabular">{facts.endingThisWeek}</strong>
                <span className="ai-overview__fact-label">bu hafta bitiyor</span>
              </li>
            </ul>
          )}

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
