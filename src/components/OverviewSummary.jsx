import './OverviewSummary.css'

/**
 * Genel bakış paneli — editöryel tabela düzeni.
 * AI paragrafı (varsa) lead'dir; altında yalnız bu bileşene ÖZGÜ "bu hafta"
 * hareketi (başlayan/bitecek) yer alır. Firma sayısı / BES-Hayat dağılımı /
 * "En çok kampanya" Masthead'in Readout şeridinde yaşar — burada yinelenmez (tek kaynak).
 * LLM kapalıyken (text yok) panel ölmez: overviewFacts JS'te hesaplandığından
 * haftalık şerit nötr "Bu hafta" künyesiyle çizilmeye devam eder.
 */
export default function OverviewSummary({ text, count = 0, facts = null }) {
  if (!text && !facts) return null

  return (
    <section className="ai-overview" aria-labelledby="ai-overview-eyebrow">
      <div className="container">
        <div className="ai-overview__panel">
          {/* Tabela künyesi: AI özetiyle "Yapay zekâ özeti", onsuz nötr "Bu hafta" */}
          <div className="ai-overview__head">
            <p id="ai-overview-eyebrow" className="ai-overview__eyebrow label">
              {text ? (
                <>
                  <span className="ai-overview__badge" aria-hidden="true">
                    AI
                  </span>
                  Yapay zekâ özeti
                </>
              ) : (
                'Bu hafta'
              )}
            </p>
          </div>

          {/* Lead — AI paragrafı önde (yalnızca varsa) */}
          {text && <p className="ai-overview__text">{text}</p>}

          {/* Haftalık hareket — bu panelin tek özgün sayı katmanı */}
          {facts && (
            <ul className="ai-overview__facts">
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

          {text && (
            <p className="ai-overview__note">
              {count > 0 ? `${count} ` : ''}devam eden kampanyanın yapay zekâ ile
              derlenmiş kısa değerlendirmesidir; bilgilendirme amaçlıdır, bağlayıcı
              değildir.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
