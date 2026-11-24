import { afterEach, describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  offerCell,
  offerChanceKind,
  socialModel,
  socialStaleness,
} from '../src/components/report/report-model.js'
import SocialSection from '../src/components/report/SocialSection.jsx'
import PrintReport from '../src/components/report/PrintReport.jsx'
import { socialMeta } from '../src/data/social.js'
import { formatDate } from '../src/lib/campaigns.js'

// PDF §2 Sosyal Nabız: ekran bayat sosyal görüntüde "süresi dolmuş olabilir" der;
// rapor (çoğu zaman sayfasız iletilir) aynı uyarıyı taşımalı ve şansa bağlı bir
// teklifi garantili ödül gibi basmamalı.
const STALE_AT = new Date('2026-11-11T06:00:00Z') // repo verisi 2026-06-28 derlendi
const FRESH_AT = new Date('2026-06-29T06:00:00Z')

const ANADOLU_DRAW = {
  campaignSummary:
    "10 Temmuz'a kadar 18 yaş altı çocuğunuz adına BES hesabı açtırın, çekilişle 50.000 TL değerinde Pazarama hediye çeki kazanma şansı yakalayın.",
  offerDetail: '50.000 TL Pazarama hediye çeki',
}
const HDI_CONTEST = {
  campaignSummary:
    'Boşluk doldurma yarışmasına katılarak 1.000 TL değerinde CarrefourSA hediye çeki kazanma şansı yakalayın.',
  offerDetail: '₺1.000 CarrefourSA hediye çeki',
}
const ALLIANZ_GIFT = {
  campaignSummary:
    '19 Haziran – 3 Temmuz tarihleri arasında çocuğunuz ve kendiniz adına BES başlattığınızda toplam 2.000 TL ek katkı payı hediyesi kazanın.',
  offerDetail: '₺2.000 ek katkı payı',
}

describe('offerChanceKind / offerCell — chance-based offers are labelled in the Teklif column', () => {
  it('labels a draw from the summary even when the offer text only names the prize', () => {
    expect(offerChanceKind(ANADOLU_DRAW)).toBe('Çekiliş')
    expect(offerCell(ANADOLU_DRAW)).toBe('Çekiliş: 50.000 TL Pazarama hediye çeki')
  })

  it('a contest ("yarışma … kazanma şansı") is a contest, not a draw', () => {
    expect(offerChanceKind(HDI_CONTEST)).toBe('Yarışma')
    expect(offerCell(HDI_CONTEST)).toBe('Yarışma: ₺1.000 CarrefourSA hediye çeki')
  })

  it('leaves guaranteed offers untouched and does not repeat a kind the offer already states', () => {
    expect(offerChanceKind(ALLIANZ_GIFT)).toBeNull()
    expect(offerCell(ALLIANZ_GIFT)).toBe('₺2.000 ek katkı payı')
    const said = { campaignSummary: 'Çekilişle tatil', offerDetail: 'Çekilişle 3 kişiye tatil' }
    expect(offerCell(said)).toBe('Çekilişle 3 kişiye tatil')
  })

  it('returns null when there is no offer (cell falls back to a dash)', () => {
    expect(offerCell({ campaignSummary: 'çekiliş', offerDetail: null })).toBeNull()
    expect(offerCell(undefined)).toBeNull()
  })
})

describe('socialStaleness — same threshold as the on-screen Sosyal Nabız caveat', () => {
  it('flags the snapshot as stale relative to the REPORT date', () => {
    const stale = socialStaleness('2026-06-28T16:04:02.800Z', STALE_AT)
    expect(stale).toEqual({ ageDays: expect.any(Number), asOf: '2026-06-28T16:04:02.800Z' })
    expect(stale.ageDays).toBeGreaterThan(100)
    // TR takvim günü: 28 Haz 19:04 TR → 11 Kas = 136 gün (ekrandaki Sosyal Nabız ile aynı sayı)
    expect(stale.ageDays).toBe(136)
  })

  it('is null for a fresh snapshot or when the compile time is unknown', () => {
    expect(socialStaleness('2026-06-28T16:04:02.800Z', FRESH_AT)).toBeNull()
    expect(socialStaleness(null, STALE_AT)).toBeNull()
  })

  it('socialModel carries it (repo data is from 2026-06-28)', () => {
    expect(socialModel(STALE_AT).stale?.asOf).toBe(socialMeta.generatedAt)
    expect(socialModel(FRESH_AT).stale).toBeNull()
  })
})

describe('SocialSection — PDF §2 markup', () => {
  const render = (now) => renderToStaticMarkup(createElement(SocialSection, { model: socialModel(now) }))

  it('a stale snapshot says posted campaigns may have expired, dated like the screen', () => {
    const html = render(STALE_AT)
    expect(html).toContain('rep-sec__note--warn')
    expect(html).toContain('gönderilerde duyurulan kampanyaların süresi dolmuş olabilir')
    expect(html).toContain(`${formatDate(socialMeta.generatedAt)} itibarıyladır`)
  })

  it('a fresh snapshot carries no expiry caveat', () => {
    expect(render(FRESH_AT)).not.toContain('süresi dolmuş')
  })

  it('the Teklif column marks the Anadolu Hayat draw as a draw', () => {
    expect(render(STALE_AT)).toContain('Çekiliş: 50.000 TL Pazarama hediye çeki')
  })
})

describe('PrintReport — methodology no longer over-claims for §2', () => {
  afterEach(() => vi.useRealTimers())

  it('scopes "expired campaigns are not listed" to the campaigns section and says posts are not filtered', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(STALE_AT)
    const html = renderToStaticMarkup(
      createElement(PrintReport, {
        campaigns: [],
        generatedAt: '2026-07-07T00:00:00.000Z',
        overview: null,
        isSampleData: false,
      }),
    )
    const foot = html.slice(html.indexOf('rep-foot'))
    expect(foot).toContain('Kampanyalar bölümünde (1) süresi rapor tarihinden önce dolan kampanyalar listelenmez')
    expect(foot).toContain('Gönderilerde duyurulan kampanyalar bitiş tarihine göre süzülmez')
    expect(html).toContain('süresi dolmuş olabilir')
  })
})
