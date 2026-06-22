/**
 * Deterministik AI sentez cümlesi (runtime LLM yok — lib/social.js türetir).
 * Teal sol-aksanlı kart (CampaignCard ::before idiomu).
 * @param {{sentence:string}} props
 */
export default function SynthesisLine({ sentence }) {
  if (!sentence) return null
  return (
    <div className="pulse-synth">
      <span className="pulse-synth__label label">AI Sentez</span>
      <p className="pulse-synth__text">{sentence}</p>
    </div>
  )
}
