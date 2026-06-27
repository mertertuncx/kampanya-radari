import { useState } from 'react'
import { insurerColor, monogram } from '../../lib/insurer.js'

/**
 * Gönderi görseli — "placeholder HEP altta": fbcdn süreli URL 404 verirse
 * (normal durum) firma-hue gradyan + monograma ZARİF düşer. Lazy + CLS-guard
 * (aspect kutusu CSS'te, width/height öznitelik). Üstte scrim + kampanya/tip flag.
 * @param {{post:object, insurer:string, slug:string, eager?:boolean}} props
 */
export default function PulseMedia({ post, insurer, slug, eager }) {
  const [failed, setFailed] = useState(false)
  const { hue } = insurerColor(slug || insurer)
  const src = post.thumbnailUrl || post.mediaUrl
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
          width="640"
          height="800"
          // sizes: feed kolon sayısıyla uyumlu (1/2/3/4 → 600/920/1280 kırılımları).
          // Not: kaynak tek + süreli fbcdn URL'i; srcset yok → gerçek bayt tasarrufu
          // için image proxy gerekir (kapsam dışı). sizes yalnız tarayıcıya bilgi verir.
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
