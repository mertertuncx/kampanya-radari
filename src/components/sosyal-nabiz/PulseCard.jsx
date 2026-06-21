import { formatRelative } from '../../lib/campaigns.js'
import { TONE_SIGNAL } from '../../lib/social.js'
import InsurerBadge from '../InsurerBadge.jsx'
import PulseMedia from './PulseMedia.jsx'
import { HeartIcon, CommentIcon, CheckIcon } from './Icons.jsx'

const NUM = new Intl.NumberFormat('tr-TR')
const fmt = (n) => (n == null ? '0' : NUM.format(n))

/**
 * Akış atomu — görsel + firma künyesi + AI topic/özet/teklif + tema çipleri +
 * etkileşim/zaman. Ton aksanı POST düzeyinde (data-signal). OFFER HERO yalnız
 * hasOffer && offerDetail. Kart kökü <article>; tek <a> = footer permalink.
 * @param {{post:object, index:number, featured?:boolean, eager?:boolean,
 *   onTheme:Function, activeTheme:string}} props
 */
export default function PulseCard({ post, index, featured, eager, onTheme, activeTheme }) {
  const a = post.analysis || {}
  const signal = TONE_SIGNAL[a.tone] // undefined → nötr
  const showOffer = a.hasOffer && a.offerDetail
  const themes = (a.themes || []).slice(0, 3)
  // Güvenli göreli zaman: ayrıştırılamayan timestamp formatRelative'i throw ettirir.
  const rel =
    post.timestamp && !Number.isNaN(Date.parse(post.timestamp))
      ? formatRelative(post.timestamp)
      : 'Instagram'

  return (
    <article
      className="pulse-card"
      data-signal={signal}
      data-featured={featured ? 'true' : undefined}
      style={{ '--i': index % 4, viewTransitionName: `sp-${post.slug}-${post.shortcode}` }}
    >
      <PulseMedia post={post} insurer={post.insurer} slug={post.slug} eager={eager} />

      <div className="pulse-card__body">
        <div className="pulse-card__credit">
          <InsurerBadge insurer={post.insurer} slug={post.slug} size="sm" />
          <span className="pulse-card__name">{post.short || post.insurer}</span>
          {post.verified && (
            <span className="pulse-card__verified" title="Doğrulanmış hesap">
              <CheckIcon />
            </span>
          )}
        </div>

        {a.topic && <h3 className="pulse-card__topic">{a.topic}</h3>}
        {a.campaignSummary && <p className="pulse-card__summary">{a.campaignSummary}</p>}
        {showOffer && <p className="pulse-card__offer">{a.offerDetail}</p>}

        {themes.length > 0 && (
          <div className="pulse-card__themes">
            {themes.map((t) => (
              <button
                key={t}
                type="button"
                className="pulse-theme-chip"
                data-active={activeTheme === t ? 'true' : undefined}
                aria-pressed={activeTheme === t}
                onClick={() => onTheme(t)}
              >
                <span className="pulse-theme-chip__mark" aria-hidden="true">◆</span> {t}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="pulse-card__foot">
        <span className="pulse-card__engage mono tabular">
          <span className="pulse-card__like" aria-label={`${fmt(post.likeCount)} beğeni`}>
            <HeartIcon /> {fmt(post.likeCount)}
          </span>
          <span className="pulse-card__comment" aria-label={`${fmt(post.commentCount)} yorum`}>
            <CommentIcon /> {fmt(post.commentCount)}
          </span>
        </span>
        <a
          className="pulse-card__source mono"
          href={post.permalink}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${post.short || post.insurer} gönderisini Instagram’da aç (yeni sekme)`}
        >
          <span aria-hidden="true">{rel}</span>
          <span className="pulse-card__source-arrow" aria-hidden="true">→</span>
        </a>
      </div>
    </article>
  )
}
