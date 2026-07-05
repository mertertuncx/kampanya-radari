import { formatCountTR, formatTRYCompact } from '../../lib/official.js'

/**
 * Gönüllü BES vs Otomatik Katılım (OKS) karşılaştırması — EGM agregatından
 * (otoriter). Her sütun: katılımcı + fon büyüklüğü. "ok/ok hariç" istatistikleri
 * net gösterir. Veri yoksa null.
 * @param {{sector:object|null}} props
 */
export default function OksSplit({ sector }) {
  if (!sector) return null
  const { voluntaryParticipants, voluntaryAssets, oksParticipants, oksAssets } = sector
  if (
    typeof voluntaryParticipants !== 'number' &&
    typeof oksParticipants !== 'number'
  )
    return null

  const cols = [
    {
      key: 'vol',
      label: 'Gönüllü BES',
      hint: 'OKS hariç',
      participants: voluntaryParticipants,
      assets: voluntaryAssets,
      tone: 'accent',
    },
    {
      key: 'oks',
      label: 'Otomatik Katılım',
      hint: 'OKS',
      participants: oksParticipants,
      assets: oksAssets,
      tone: 'bes',
    },
  ]

  return (
    <div className="oks-split">
      <p className="oks-split__title label">Gönüllü BES — OKS karşılaştırması</p>
      <div className="oks-split__grid">
        {cols.map((c) => (
          <div className="oks-col" key={c.key} data-tone={c.tone}>
            <div className="oks-col__head">
              <span className="oks-col__label">{c.label}</span>
              <span className="oks-col__hint mono">{c.hint}</span>
            </div>
            <div className="oks-col__metrics">
              <div className="oks-col__metric">
                <span className="oks-col__value tabular">{formatCountTR(c.participants)}</span>
                <span className="oks-col__sub mono">katılımcı</span>
              </div>
              <div className="oks-col__metric">
                <span className="oks-col__value tabular">{formatTRYCompact(c.assets)}</span>
                <span className="oks-col__sub mono">fon büyüklüğü</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
