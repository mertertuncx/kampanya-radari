import { formatRelative } from '../../lib/campaigns.js'
import { TONE_SIGNAL } from '../../lib/social.js'
import { safeHttpUrl } from '../../lib/safe-url.js'
import InsurerBadge from '../InsurerBadge.jsx'
import PulseMedia from './PulseMedia.jsx'
import { HeartIcon, CommentIcon, CheckIcon } from './Icons.jsx'
import './pulse-card.css'

const NUM = new Intl.NumberFormat('tr-TR')
const fmt = (n) => (n == null ? '0' : NUM.format(n))
const ROVE_KEYS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/**
 * Kart başına TEK sekme durağı olan tema çipleri (roving tabindex): Tab ilk
 * çipe gelir, ok tuşları grup içinde dolaşır. Eskiden her kartın 3 çipi ayrı
 * sekme durağıydı (akışta onlarca durak); tema filtresi ayrıca üstteki
 * "Tema" seçicisinde de var.
 */
function ThemeChips({ themes, activeTheme, onTheme }) {
  const onKeyDown = (e) => {
    const step = ROVE_KEYS[e.key]
    if (!step) return
    const buttons = [...e.currentTarget.querySelectorAll('button')]
    const at = buttons.indexOf(document.activeElement)
    if (at < 0) return
    e.preventDefault()
    const next = buttons[(at + step + buttons.length) % buttons.length]
    buttons.forEach((b) => b.setAttribute('tabindex', b === next ? '0' : '-1'))
    next.focus()
  }
  return (
    <div className="pulse-card__themes" role="group" aria-label="Temalar" onKeyDown={onKeyDown}>
      {themes.map((t, i) => (
        <button
          key={t}
          type="button"
          className="pulse-theme-chip"
          tabIndex={i === 0 ? 0 : -1}
          data-active={activeTheme === t ? 'true' : undefined}
          aria-pressed={activeTheme === t}
          title={t}
          onClick={() => onTheme(t)}
        >
          <span className="pulse-theme-chip__mark" aria-hidden="true">◆</span>
          {/* İç span: inline-flex kapta text-overflow işlemez → üç nokta burada. */}
          <span className="pulse-theme-chip__text">{t}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * Akış atomu — görsel + firma künyesi + AI topic/özet/teklif + tema çipleri +
 * etkileşim/zaman. Ton aksanı POST düzeyinde (data-signal). OFFER HERO yalnız
 * hasOffer && offerDetail. Kart kökü <article>; tek <a> = footer permalink
 * (yalnız http/https). viewTransitionName YOK: akış filtre koreografisine
 * katılmaz (her kartta benzersiz ad, geçiş anlık görüntüsünü şişiriyordu).
 * @param {{post:object, index:number, featured?:boolean, eager?:boolean,
 *   onTheme:Function, activeTheme:string}} props
 */
export default function PulseCard({ post, index, featured, eager, onTheme, activeTheme }) {
  const a = post.analysis || {}
  const signal = TONE_SIGNAL[a.tone] // undefined → nötr
  const showOffer = a.hasOffer && a.offerDetail
  const themes = (a.themes || []).slice(0, 3)
  const href = safeHttpUrl(post.permalink)
  const who = post.short || post.insurer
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
      style={{ '--i': index % 4 }}
    >
      <PulseMedia post={post} insurer={post.insurer} slug={post.slug} eager={eager} />

      <div className="pulse-card__body">
        <div className="pulse-card__credit">
          <InsurerBadge insurer={post.insurer} slug={post.slug} size="sm" />
          <span className="pulse-card__name">{who}</span>
          {post.verified && (
            <span className="pulse-card__verified" title="Doğrulanmış hesap">
              <CheckIcon />
              <span className="visually-hidden">doğrulanmış hesap</span>
            </span>
          )}
        </div>

        {a.topic && <h3 className="pulse-card__topic">{a.topic}</h3>}
        {a.campaignSummary && <p className="pulse-card__summary">{a.campaignSummary}</p>}
        {showOffer && (
          // Kırpma (line-clamp) İÇ span'de: dolgu dış kutuda kalır → 3. satırın üst
          // yarısı alt dolguda görünmez (clamp + padding aynı kutudaydı).
          <p className="pulse-card__offer">
            <span className="pulse-card__offer-text">{a.offerDetail}</span>
          </p>
        )}

        {themes.length > 0 && (
          <ThemeChips themes={themes} activeTheme={activeTheme} onTheme={onTheme} />
        )}
      </div>

      <div className="pulse-card__foot">
        <span className="pulse-card__engage mono tabular">
          <span className="pulse-card__like">
            <HeartIcon /> <span aria-hidden="true">{fmt(post.likeCount)}</span>
            <span className="visually-hidden">{fmt(post.likeCount)} beğeni</span>
          </span>
          <span className="pulse-card__comment">
            <CommentIcon /> <span aria-hidden="true">{fmt(post.commentCount)}</span>
            <span className="visually-hidden">{fmt(post.commentCount)} yorum</span>
          </span>
        </span>
        {href ? (
          <a className="pulse-card__source mono" href={href} target="_blank" rel="noopener noreferrer">
            <span className="pulse-card__source-text">{rel}</span>
            <span className="pulse-card__source-arrow" aria-hidden="true">→</span>
            <span className="visually-hidden"> — {who} gönderisini Instagram’da aç (yeni sekme)</span>
          </a>
        ) : (
          <span className="pulse-card__source mono">
            <span className="pulse-card__source-text">{rel}</span>
          </span>
        )}
      </div>
    </article>
  )
}
