import { useState } from 'react'
import { insurerColor, monogram } from '../../lib/insurer.js'
import { mediaSrcOf } from '../../lib/social.js'

const pageOrigin = () => (typeof window === 'undefined' ? '' : window.location.origin)

/**
 * Gönderi görseli — "placeholder HEP altta": firma-hue gradyan + monogram.
 * Instagram'ın imzalı fbcdn URL'leri hem süreli hem de CSP (img-src 'self')
 * tarafından engellenir → böyle bir adres için İSTEK HİÇ ATILMAZ (`mediaSrcOf`
 * null döner), doğrudan yer tutucu çizilir. Yalnız yüklenebilir (aynı origin /
 * data:) görsel istenir; o da hata verirse yer tutucuya düşer. Lazy + CLS-guard
 * (aspect kutusu CSS'te, width/height öznitelik), no-referrer.
 * @param {{post:object, insurer:string, slug:string, eager?:boolean}} props
 */
export default function PulseMedia({ post, insurer, slug, eager }) {
  const [failed, setFailed] = useState(false)
  const { hue } = insurerColor(slug || insurer)
  const src = mediaSrcOf(post, pageOrigin())
  const showImg = Boolean(src) && !failed

  return (
    <div className="pulse-card__media" data-type={post.type} style={{ '--badge-hue': hue }}>
      {showImg ? (
        <img
          className="pulse-card__img"
          src={src}
          alt={post.analysis?.topic || `${insurer} Instagram gönderisi`}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          width="640"
          height="800"
          sizes="(min-width: 1280px) 25vw, (min-width: 920px) 33vw, (min-width: 600px) 50vw, 100vw"
          fetchPriority={eager ? 'high' : undefined}
          // Önbellekten gelen görselde onLoad ateşlenmeyebilir (listener bağlanmadan
          // yüklenir) → ref'te complete kontrolü görseli kalıcı opacity:0'da bırakmaz.
          ref={(el) => {
            if (el && el.complete && el.naturalWidth > 0) el.setAttribute('data-loaded', '')
          }}
          onError={() => setFailed(true)}
          onLoad={(e) => e.currentTarget.setAttribute('data-loaded', '')}
        />
      ) : (
        <div className="pulse-card__ph" aria-hidden="true">
          <span className="pulse-card__ph-mono">{monogram(insurer)}</span>
        </div>
      )}
      <div className="pulse-card__scrim" aria-hidden="true" />
      {post.analysis?.isCampaign && (
        <span className="pulse-card__flag mono">⬡ KAMPANYA</span>
      )}
      {post.type !== 'image' && (
        <span className="pulse-card__type mono" aria-hidden="true">
          {post.type === 'video' ? '▶' : '▣'}
        </span>
      )}
    </div>
  )
}
