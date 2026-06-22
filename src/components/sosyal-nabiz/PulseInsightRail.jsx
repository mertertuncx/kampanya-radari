import { useCountUp } from '../../hooks/useCountUp.js'

/** Görünür alana girince 0→hedef sayan dürüst sayaç (reduced-motion'da anında). */
function CountValue({ value, prefix = '', className }) {
  const [ref, shown] = useCountUp(value)
  return (
    <span ref={ref} className={className}>
      {prefix}
      {shown}
    </span>
  )
}

/**
 * AI içgörü rayı — 3 türetilmiş istatistik hapı (yalnız gerçek sayı).
 * @param {{facts:object}} props
 */
export default function PulseInsightRail({ facts }) {
  return (
    <ul className="pulse__rail">
      <li className="pulse-stat" data-accent="teal">
        <CountValue value={facts.campaignCount} className="pulse-stat__value tabular" />
        <span className="pulse-stat__label label">Kampanya duyurusu</span>
        <span className="pulse-stat__sub mono">son gönderilerde</span>
      </li>
      <li className="pulse-stat" data-accent="violet">
        <span className="pulse-stat__value pulse-stat__value--word">
          <span className="pulse-stat__hash" aria-hidden="true">#</span>
          {facts.topTheme?.theme || '—'}
        </span>
        <span className="pulse-stat__label label">En çok konuşulan tema</span>
        <span className="pulse-stat__sub mono">
          {facts.topTheme ? `${facts.topTheme.count} gönderi` : 'veri yok'}
        </span>
      </li>
      <li className="pulse-stat" data-accent="amber">
        <CountValue value={facts.campaignTonePct} prefix="%" className="pulse-stat__value tabular" />
        <span className="pulse-stat__label label">Kampanya gönderisi payı</span>
        <span className="pulse-stat__sub mono">
          {facts.campaignCount}/{facts.totalPosts} gönderi
        </span>
      </li>
    </ul>
  )
}
