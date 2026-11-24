import { describe, it, expect } from 'vitest'
import {
  isSignedMediaUrl,
  toPublicPost,
  buildSocialPayload,
  socialGate,
  socialGateVerdict,
  socialGateInputs,
  EXIT_GATE,
  EXIT_ANALYSIS_GATE,
  selectTargets,
  analysisGap,
  hasAnalysis,
  payloadHasAnalysis,
} from '../scripts/social-merge.mjs'

const post = (over = {}) => ({
  shortcode: 'abc',
  permalink: 'https://www.instagram.com/p/abc/',
  mediaUrl: 'https://instagram.fist4-1.fna.fbcdn.net/v/t51/x.jpg?oe=6A473143&_nc_gid=1',
  thumbnailUrl: 'https://scontent.cdninstagram.com/x.jpg',
  timestamp: '2026-06-01T10:00:00.000Z',
  ...over,
})
const target = (slug, instagram) => ({ slug, instagram, url: `https://instagram.com/${instagram}`, verified: true })

describe('isSignedMediaUrl / toPublicPost', () => {
  it('fbcdn/cdninstagram ve oe= imzalı URL’ler ayıklanır; permalink kalır', () => {
    expect(isSignedMediaUrl('https://instagram.fist4-1.fna.fbcdn.net/x.jpg')).toBe(true)
    expect(isSignedMediaUrl('https://example.com/a.jpg?oe=123')).toBe(true)
    expect(isSignedMediaUrl('https://example.com/a.jpg')).toBe(false)
    expect(isSignedMediaUrl('bozuk')).toBe(false)
    const out = toPublicPost(post())
    expect(out.mediaUrl).toBeNull()
    expect(out.thumbnailUrl).toBeNull()
    expect(out.permalink).toBe('https://www.instagram.com/p/abc/')
  })
})

describe('buildSocialPayload', () => {
  const prev = {
    generatedAt: '2026-06-28T00:00:00Z',
    accounts: [
      { slug: 'a', instagram: 'a_ig', verified: true, followers: 10, posts: [post({ shortcode: 'old' })] },
      { slug: 'b', instagram: 'b_ig', verified: true, followers: 20, posts: [post({ shortcode: 'b1' })] },
    ],
  }
  it('çekilemeyen hesap SİLİNMEZ: önceki hali stale olarak taşınır', () => {
    const byHandle = new Map([['a_ig', { followers: 11, isVerified: null, posts: [post({ shortcode: 'new' })] }]])
    const out = buildSocialPayload({
      targets: [target('a', 'a_ig'), target('b', 'b_ig')],
      byHandle,
      prev,
      errors: [],
      analyzed: false,
      generatedAt: 'now',
    })
    const b = out.accounts.find((x) => x.slug === 'b')
    expect(b.stale).toBe(true)
    expect(b.posts.map((p) => p.shortcode)).toEqual(['b1'])
    const a = out.accounts.find((x) => x.slug === 'a')
    expect(a.verified).toBe(true) // isVerified null → önceki değer, false DEĞİL
    expect(a.posts[0].mediaUrl).toBeNull()
    expect(out.freshAccountCount).toBe(1)
  })
  it('--only kısmi çekim diğer hesapları korur', () => {
    const byHandle = new Map([['a_ig', { followers: 1, isVerified: true, posts: [post()] }]])
    const out = buildSocialPayload({
      targets: [target('a', 'a_ig')],
      byHandle,
      prev,
      errors: [],
      analyzed: false,
      generatedAt: 'now',
      partial: true,
    })
    expect(out.accounts.map((x) => x.slug).sort()).toEqual(['a', 'b'])
  })
  it('ortak handle tek hesap olarak yazılır', () => {
    const byHandle = new Map([['q', { followers: 1, isVerified: true, posts: [post()] }]])
    const out = buildSocialPayload({
      targets: [target('qnb-sigorta', 'q'), target('qnb-emeklilik', 'q')],
      byHandle,
      prev: null,
      errors: [],
      analyzed: false,
      generatedAt: 'now',
    })
    expect(out.accounts.map((x) => x.slug)).toEqual(['qnb-sigorta'])
  })
})

describe('socialGate', () => {
  it('taze hesap oranı yarının altındaysa ya da gönderi yoksa bloklar', () => {
    expect(socialGate({ targetHandles: 14, freshHandles: 6, postCount: 100 })).toMatch(/6\/14/)
    expect(socialGate({ targetHandles: 14, freshHandles: 7, postCount: 100 })).toBeNull()
    expect(socialGate({ targetHandles: 1, freshHandles: 1, postCount: 0 })).toMatch(/gönderi/)
  })
  it('hedef hesap yoksa (--only yazım hatası) kept gönderilere rağmen bloklar', () => {
    expect(socialGate({ targetHandles: 0, freshHandles: 0, postCount: 105 })).toMatch(/hedef hesap yok/)
  })
  it('önceki yayın analizliyken taze gönderilerin çoğu analizsizse bloklar', () => {
    const base = { targetHandles: 14, freshHandles: 14, postCount: 112 }
    expect(socialGate({ ...base, analysis: { expected: true, fresh: 112, unanalyzed: 112 } })).toMatch(
      /112\/112.*analizsiz.*--allow-downgrade/,
    )
    // Yarısına kadar boşluk (yeni gönderiler, birkaç zaman aşımı) kabul edilir.
    expect(socialGate({ ...base, analysis: { expected: true, fresh: 112, unanalyzed: 56 } })).toBeNull()
    // Önceki yayın zaten analizsizse ya da --allow-downgrade verildiyse düşüş yok.
    expect(socialGate({ ...base, analysis: { expected: false, fresh: 112, unanalyzed: 112 } })).toBeNull()
  })
})

describe('LLM kesintisi — analiz taşıma (bulgu #5)', () => {
  const analysis = { topic: 'BES ek katkı', isCampaign: true, themes: ['bes'], tone: 'bilgilendirici' }
  const prev = {
    generatedAt: '2026-06-28T00:00:00Z',
    analyzed: true,
    accounts: [
      {
        slug: 'a',
        instagram: 'a_ig',
        posts: [post({ shortcode: 's1', analysis }), post({ shortcode: 's2', analysis: { ...analysis, isCampaign: false } })],
      },
    ],
  }
  const run = (posts) =>
    buildSocialPayload({
      targets: [target('a', 'a_ig')],
      byHandle: new Map([['a_ig', { followers: 1, isVerified: true, posts }]]),
      prev,
      errors: [],
      generatedAt: '2026-06-29T00:00:00Z',
    })

  it('ölü anahtar ({} analiz) önceki analizi SİLMEZ: shortcode ile taşınır', () => {
    const out = run([post({ shortcode: 's1', analysis: {} }), post({ shortcode: 's2' })])
    expect(out.campaignPostCount).toBe(1)
    expect(out.analyzed).toBe(true)
    expect(out.accounts[0].posts.map((p) => p.analysis?.topic)).toEqual(['BES ek katkı', 'BES ek katkı'])
  })
  it('yeni (taze) analiz önceki analizi ezer; önceki yoksa boş kalır', () => {
    const out = run([post({ shortcode: 's1', analysis: { ...analysis, isCampaign: false } }), post({ shortcode: 'yeni', analysis: {} })])
    expect(out.campaignPostCount).toBe(0)
    expect(hasAnalysis(out.accounts[0].posts[1])).toBe(false)
  })
  it('analyzed yayının içeriğinden türetilir (willAnalyze bayrağından değil)', () => {
    const out = buildSocialPayload({
      targets: [target('a', 'a_ig')],
      byHandle: new Map([['a_ig', { followers: 1, isVerified: true, posts: [post({ shortcode: 'x', analysis: {} })] }]]),
      prev: null,
      errors: [],
      generatedAt: 'now',
    })
    expect(out.analyzed).toBe(false)
  })
  it('analysisGap yalnız TAZE hesapların taşımadan sonra boş kalan gönderilerini sayar', () => {
    const out = run([post({ shortcode: 's1', analysis: {} }), post({ shortcode: 'yeni', analysis: {} })])
    expect(analysisGap(out.accounts, new Set(['a_ig']))).toEqual({ fresh: 2, unanalyzed: 1 })
    expect(analysisGap(out.accounts, new Set())).toEqual({ fresh: 0, unanalyzed: 0 })
    expect(payloadHasAnalysis(prev)).toBe(true)
    expect(payloadHasAnalysis(null)).toBe(false)
  })
})

describe('fetch-social kapı bağlaması: socialGateInputs → socialGateVerdict (inceleme #7)', () => {
  const analysis = { topic: 'BES', isCampaign: true }
  const prevAnalyzed = { accounts: [{ slug: 'a', instagram: 'a_ig', posts: [post({ shortcode: 'eski', analysis })] }] }
  // Ölü anahtar: bu koşunun TÜM gönderileri yeni ve analizsiz (taşınacak önceki analiz yok).
  const deadKeyRun = (prev) =>
    buildSocialPayload({
      targets: [target('a', 'a_ig')],
      byHandle: new Map([['a_ig', { followers: 1, isVerified: true, posts: [post({ shortcode: 'y1', analysis: {} }), post({ shortcode: 'y2' })] }]]),
      prev,
      errors: [],
      generatedAt: 'now',
    })
  const verdictFor = (prev, flags = {}) =>
    socialGateVerdict(
      socialGateInputs({ payload: deadKeyRun(prev), freshHandles: new Set(['a_ig']), targetHandles: 1, prev, ...flags }),
    )

  it('önceki yayın analizli + ölü anahtar → analiz kapısı, AYRI çıkış kodu (refresh-social LLM ipucu verir)', () => {
    const v = verdictFor(prevAnalyzed)
    expect(v.reason).toMatch(/2\/2.*analizsiz/)
    expect(v.exitCode).toBe(EXIT_ANALYSIS_GATE)
    expect(EXIT_ANALYSIS_GATE).not.toBe(EXIT_GATE)
  })
  it('--allow-downgrade bilinçli: geçer', () => {
    expect(verdictFor(prevAnalyzed, { allowDowngrade: true })).toBeNull()
  })
  it('--dry analiz yapmaz (tasarım gereği) → analiz kapısı uygulanmaz; çekim kapısı uygulanır', () => {
    expect(verdictFor(prevAnalyzed, { dry: true })).toBeNull()
    const noPosts = socialGateVerdict(
      socialGateInputs({ payload: { postCount: 0, accounts: [] }, freshHandles: new Set(), targetHandles: 1, prev: prevAnalyzed, dry: true }),
    )
    expect(noPosts).toEqual({ reason: 'hiç gönderi yok', exitCode: EXIT_GATE })
  })
  it('regresyon kilidi: önceki yayın analizsizse analizsiz çıktı yazılır (eski davranış)', () => {
    expect(verdictFor({ accounts: [{ slug: 'a', instagram: 'a_ig', posts: [post({ shortcode: 'eski' })] }] })).toBeNull()
    expect(verdictFor(null)).toBeNull()
  })
  it('çekim kapısı kodu 1; socialGate eski string API’si korunur', () => {
    const args = { targetHandles: 14, freshHandles: 6, postCount: 100 }
    expect(socialGateVerdict(args)).toEqual({ reason: socialGate(args), exitCode: EXIT_GATE })
    expect(socialGateVerdict({ targetHandles: 14, freshHandles: 14, postCount: 100 })).toBeNull()
  })
})

describe('selectTargets — --only doğrulama + kanonik ortak handle (bulgu #54, #58)', () => {
  const registry = [
    { slug: 'agesa', instagram: 'agesa_ig' },
    { slug: 'qnb-sigorta', instagram: 'qnb_sigorta' },
    { slug: 'qnb-emeklilik', instagram: 'qnb_sigorta' },
    { slug: 'yok-ig', instagram: null },
  ]
  it('bilinmeyen ya da Instagram’sız slug invalid döner', () => {
    expect(selectTargets(registry, ['agesaa', 'yok-ig', 'agesa']).invalid).toEqual(['agesaa', 'yok-ig'])
  })
  it('ortak handle’ın tüm slug’ları kayıt sırasıyla hedeflenir → kanonik slug yazılır', () => {
    const { targets } = selectTargets(registry, ['qnb-emeklilik'])
    expect(targets.map((t) => t.slug)).toEqual(['qnb-sigorta', 'qnb-emeklilik'])
    const out = buildSocialPayload({
      targets: targets.map((t) => target(t.slug, t.instagram)),
      byHandle: new Map([['qnb_sigorta', { followers: 1, isVerified: true, posts: [post()] }]]),
      prev: { accounts: [{ slug: 'qnb-sigorta', instagram: 'qnb_sigorta', posts: [post({ shortcode: 'eski' })] }] },
      errors: [],
      generatedAt: 'now',
      partial: true,
    })
    expect(out.accounts.map((a) => a.slug)).toEqual(['qnb-sigorta'])
  })
  it('kısmi koşuda aynı handle önceki yayında başka slug’la duruyorsa kept’e alınmaz', () => {
    const out = buildSocialPayload({
      targets: [target('qnb-emeklilik', 'qnb_sigorta')],
      byHandle: new Map([['qnb_sigorta', { followers: 1, isVerified: true, posts: [post()] }]]),
      prev: { accounts: [{ slug: 'qnb-sigorta', instagram: 'qnb_sigorta', posts: [post()] }, { slug: 'b', instagram: 'b_ig', posts: [] }] },
      errors: [],
      generatedAt: 'now',
      partial: true,
    })
    expect(out.accounts.map((a) => a.slug)).toEqual(['qnb-emeklilik', 'b'])
    expect(out.postCount).toBe(1)
  })
  it('--only yoksa Instagram’ı olan tüm hesaplar hedeflenir', () => {
    expect(selectTargets(registry).targets).toHaveLength(3)
  })
})

describe('hesap başına fetchedAt → doğru staleSince (bulgu #55)', () => {
  it('taze hesaba fetchedAt damgalanır; taşınan hesabın staleSince’i verinin çekildiği an', () => {
    // Gün 1: tam koşu agesa'yı çeker. Gün 5: --only zurich (agesa dokunulmadan korunur).
    const day1 = buildSocialPayload({
      targets: [target('agesa', 'agesa_ig'), target('zurich', 'zurich_ig')],
      byHandle: new Map([
        ['agesa_ig', { followers: 1, isVerified: true, posts: [post()] }],
        ['zurich_ig', { followers: 1, isVerified: true, posts: [post()] }],
      ]),
      prev: null,
      errors: [],
      generatedAt: 'day1',
    })
    expect(day1.accounts.every((a) => a.fetchedAt === 'day1')).toBe(true)
    const day5 = buildSocialPayload({
      targets: [target('zurich', 'zurich_ig')],
      byHandle: new Map([['zurich_ig', { followers: 2, isVerified: true, posts: [post()] }]]),
      prev: day1,
      errors: [],
      generatedAt: 'day5',
      partial: true,
    })
    // Gün 6: agesa çekilemez → staleSince gün 1 (eskiden prev.generatedAt = gün 5 yazılıyordu).
    const day6 = buildSocialPayload({
      targets: [target('agesa', 'agesa_ig'), target('zurich', 'zurich_ig')],
      byHandle: new Map([['zurich_ig', { followers: 3, isVerified: true, posts: [post()] }]]),
      prev: day5,
      errors: [],
      generatedAt: 'day6',
    })
    const agesa = day6.accounts.find((a) => a.slug === 'agesa')
    expect(agesa.stale).toBe(true)
    expect(agesa.staleSince).toBe('day1')
    expect(agesa.fetchedAt).toBe('day1')
  })
  it('fetchedAt’siz eski yayında staleSince yayın anına düşer', () => {
    const out = buildSocialPayload({
      targets: [target('a', 'a_ig')],
      byHandle: new Map(),
      prev: { generatedAt: 'g0', accounts: [{ slug: 'a', instagram: 'a_ig', posts: [] }] },
      errors: [],
      generatedAt: 'g1',
    })
    expect(out.accounts[0].staleSince).toBe('g0')
  })
})
