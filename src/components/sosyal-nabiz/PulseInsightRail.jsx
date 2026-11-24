import { useCountUp } from '../../hooks/useCountUp.js'

/** Görünür alana girince 0→hedef sayan dürüst sayaç (reduced-motion'da anında).
 *  Sayaç kopyası aria-hidden; gerçek değer görünmez metin olarak hep DOM'da. */
function CountValue({ value, prefix = '', className }) {
  const [ref, shown] = useCountUp(value)
  return (
    <span className={className}>
      <span ref={ref} aria-hidden="true">
        {prefix}
        {shown}
      </span>
      <span className="visually-hidden">
        {prefix}
        {value}
      </span>
    </span>
  )
}

/**
 * AI içgörü rayı — 3 türetilmiş istatistik hapı (yalnız gerçek sayı).
 * Bayat veride "son gönderilerde" (canlı izlenimi) yerine sayımın kapsamı yazılır.
 * @param {{facts:object, isStale?:boolean}} props
 */
export default function PulseInsightRail({ facts, isStale = false }) {
  return (
    <ul className="pulse__rail">
      <li className="pulse-stat" data-accent="teal">
        <CountValue value={facts.campaignCount} className="pulse-stat__value tabular" />
        <span className="pulse-stat__label label">Kampanya duyurusu</span>
        <span className="pulse-stat__sub mono">
          {isStale ? 'derleme penceresinde' : 'son gönderilerde'}
        </span>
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
