/**
 * Sosyal akış filtreleri — Tümü (sıfırla) / Kampanya toggle / Ton & Tema select.
 * Toolbar facet pill + select idiomu. Aktif dolgu = teal (tek mevcut --*-wash).
 * @param {{
 *   total:number, campaignCount:number, resultCount:number, hasFilters:boolean,
 *   onlyCampaign:boolean, onToggleCampaign:Function, onReset:Function,
 *   tone:string, tones:Array, onTone:Function,
 *   theme:string, themeOptions:Array, onTheme:Function
 * }} props
 */
export default function PulseFilters({
  total,
  campaignCount,
  resultCount,
  hasFilters,
  onlyCampaign,
  onToggleCampaign,
  onReset,
  tone,
  tones,
  onTone,
  theme,
  themeOptions,
  onTheme,
}) {
  return (
    <div className="pulse__filters" role="group" aria-label="Sosyal sinyal filtreleri">
      <button
        type="button"
        className="pulse__chip"
        data-active={!hasFilters ? 'true' : undefined}
        aria-pressed={!hasFilters}
        onClick={onReset}
      >
        Tümü <span className="pulse__chip-count tabular">{total}</span>
      </button>

      <button
        type="button"
        className="pulse__chip"
        data-active={onlyCampaign ? 'true' : undefined}
        aria-pressed={onlyCampaign}
        onClick={onToggleCampaign}
      >
        <span className="pulse__chip-mark" aria-hidden="true">⬡</span> Kampanya{' '}
        <span className="pulse__chip-count tabular">{campaignCount}</span>
      </button>

      <select
        className="pulse__select mono"
        value={tone}
        onChange={(e) => onTone(e.target.value)}
        aria-label="Tona göre filtrele"
      >
        <option value="all">Ton: Tümü</option>
        {tones.map((t) => (
          <option key={t.tone} value={t.tone}>
            {t.label} ({t.count})
          </option>
        ))}
      </select>

      <select
        className="pulse__select mono"
        value={theme}
        onChange={(e) => onTheme(e.target.value)}
        aria-label="Temaya göre filtrele"
      >
        <option value="all">Tema: Tümü</option>
        {themeOptions.map((t) => (
          <option key={t.theme} value={t.theme}>
            {t.theme} ({t.count})
          </option>
        ))}
      </select>

      <span className="pulse__result mono" role="status" aria-live="polite">
        {resultCount} gönderi
      </span>
    </div>
  )
}
