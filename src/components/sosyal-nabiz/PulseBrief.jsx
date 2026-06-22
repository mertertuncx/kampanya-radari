import ThemeBars from './ThemeBars.jsx'
import PulseInsightRail from './PulseInsightRail.jsx'
import SynthesisLine from './SynthesisLine.jsx'

/**
 * Üst sentez brifingi — editöryel asimetrik split (7fr/5fr ≥920).
 * SOL: başlık + lede + ThemeBars · SAĞ: AI insight rail + sentez cümlesi.
 * @param {{facts:object, themes:Array, totalUnique:number, sentence:string}} props
 */
export default function PulseBrief({
  facts,
  themes,
  totalUnique,
  sentence,
  sinceDate,
  windowDays,
}) {
  return (
    <div className="pulse__brief">
      <div className="pulse__brief-left">
        <h3 className="pulse__title">Piyasanın sosyal nabzı</h3>
        <p className="pulse__lede">
          <strong>{facts.totalPosts}</strong> gönderi ·{' '}
          <strong>{facts.accountCount}</strong> firma ·{' '}
          <strong>{facts.campaignCount}</strong> kampanya sinyali
        </p>
        {sinceDate && (
          <p className="pulse__window mono">
            <span className="pulse__window-dot" aria-hidden="true">◷</span>{' '}
            {sinceDate}’dan bu yana · son {windowDays} gün
          </p>
        )}
        <ThemeBars themes={themes} totalUnique={totalUnique} />
      </div>
      <div className="pulse__brief-right">
        <PulseInsightRail facts={facts} />
        <SynthesisLine sentence={sentence} />
      </div>
    </div>
  )
}
