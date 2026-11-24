import { describe, it, expect } from 'vitest'
import {
  insurerMapFrom,
  flattenPosts,
  scorePost,
  rankPosts,
  sortByRecency,
  themeFrequency,
  uniqueThemeCount,
  toneDistribution,
  allCampaignPosts,
  filterPosts,
  filterByWindow,
  synthesisFacts,
  synthesisSentence,
  formatFollowers,
  TONE_SIGNAL,
  socialAnchorMs,
  windowPosts,
  mediaSrcOf,
  countPostsBySlug,
} from '../src/lib/social.js'

const NOW = Date.parse('2026-06-20T12:00:00Z')
const iso = (daysAgo) => new Date(NOW - daysAgo * 86_400_000).toISOString()

let _seq = 0
const post = (over = {}) => {
  const sc = over.shortcode || `P${_seq++}` // benzersiz → permalink-dedup'ı tetiklemez
  return {
    shortcode: sc,
    permalink: `https://instagram.com/p/${sc}/`,
    caption: over.caption ?? 'Bir açıklama. İkinci cümle.',
    mediaUrl: 'https://cdn/x.jpg',
    thumbnailUrl: 'https://cdn/x_t.jpg',
    // 'in' ile: post({timestamp:null}) GERÇEKTEN null verir (?? null'u yutardı).
    timestamp: 'timestamp' in over ? over.timestamp : iso(1),
    type: over.type || 'image',
    isVideo: false,
    likeCount: over.likeCount ?? 10,
    commentCount: over.commentCount ?? 2,
    analysis: over.analysis,
  }
}

const acc = (over = {}) => ({
  slug: over.slug || 'agesa',
  instagram: over.instagram || 'agesahayatemeklilik',
  profileUrl: 'https://instagram.com/agesahayatemeklilik/',
  verified: over.verified ?? true,
  followers: over.followers ?? 48664,
  posts: over.posts || [post()],
})

const INSURERS = [
  { slug: 'agesa', name: 'AgeSA Hayat ve Emeklilik', short: 'AgeSA' },
  { slug: 'allianz', name: 'Allianz Yaşam ve Emeklilik', short: 'Allianz' },
]
const imap = insurerMapFrom(INSURERS)

describe('formatFollowers — Türkçe "B" bandı (M yok)', () => {
  it('binleri "B" ile kısaltır (Türkçe ondalık)', () => {
    expect(formatFollowers(67276)).toBe('67,3B')
    expect(formatFollowers(2850)).toBe('2,9B')
    expect(formatFollowers(12707)).toBe('12,7B')
  })
  it('1000 altı ham sayı', () => {
    expect(formatFollowers(850)).toBe('850')
  })
  it('null/NaN → —', () => {
    expect(formatFollowers(null)).toBe('—')
    expect(formatFollowers(undefined)).toBe('—')
    expect(formatFollowers(NaN)).toBe('—')
  })
})

describe('flattenPosts — firma bağlamı + savunmacı analysis', () => {
  it('post’a firma adını/slug’ı ekler', () => {
    const flat = flattenPosts([acc()], imap)
    expect(flat).toHaveLength(1)
    expect(flat[0].insurer).toBe('AgeSA Hayat ve Emeklilik')
    expect(flat[0].slug).toBe('agesa')
    expect(flat[0].verified).toBe(true)
  })
  it('analysis eksikse topic caption ilk cümlesinden türetilir, alanlar güvenli', () => {
    const flat = flattenPosts([acc({ posts: [post({ analysis: undefined })] })], imap)
    expect(flat[0].analysis.topic).toBe('Bir açıklama.')
    expect(flat[0].analysis.isCampaign).toBe(false)
    expect(flat[0].analysis.themes).toEqual([])
  })
  it('insurerMap yoksa slug’a düşer; girdiyi değiştirmez', () => {
    const input = [acc()]
    const snap = JSON.stringify(input)
    const flat = flattenPosts(input)
    expect(flat[0].insurer).toBe('agesa')
    expect(JSON.stringify(input)).toBe(snap)
  })
  it('ortak handle (qnb) aynı permalink’li gönderiyi tekilleştirir; ilk slug kalır', () => {
    const shared = post({ shortcode: 'SHARED' })
    const flat = flattenPosts(
      [
        acc({ slug: 'qnb-sigorta', posts: [shared] }),
        acc({ slug: 'qnb-emeklilik', posts: [{ ...shared }] }),
      ],
      imap,
    )
    expect(flat).toHaveLength(1)
    expect(flat[0].slug).toBe('qnb-sigorta')
  })
})

describe('scorePost — önem skoru + beğeni tavanı 600', () => {
  it('kampanya + teklif + tazelik toplanır', () => {
    const p = flattenPosts(
      [acc({ posts: [post({ analysis: { isCampaign: true, hasOffer: true, offerDetail: '₺2.000' }, likeCount: 100, timestamp: iso(1) })] })],
      imap,
    )[0]
    // 1000 + 400 + min(100,600)/2=50 + tazelik(≤2g)=300 = 1750
    expect(scorePost(p, NOW)).toBe(1750)
  })
  it('beğeni 600’de tavanlanır (9612 → 300 katkı)', () => {
    const p = flattenPosts([acc({ posts: [post({ analysis: { isCampaign: false }, likeCount: 9612, timestamp: iso(40) })] })], imap)[0]
    // 0 + 0 + 600/2=300 + tazelik(>30g)=0
    expect(scorePost(p, NOW)).toBe(300)
  })
})

describe('rankPosts — kampanya üste, eşitlikte yeni üste', () => {
  it('kampanya postu kampanya-olmayanın üstünde', () => {
    const flat = flattenPosts(
      [
        acc({ posts: [post({ shortcode: 'plain', analysis: { isCampaign: false }, likeCount: 500 })] }),
        acc({ slug: 'allianz', posts: [post({ shortcode: 'camp', analysis: { isCampaign: true }, likeCount: 1 })] }),
      ],
      imap,
    )
    const ranked = rankPosts(flat, NOW)
    expect(ranked[0].shortcode).toBe('camp')
  })
})

describe('sortByRecency — akış varsayılanı (en yeni önce, kampanya öne toplamaz)', () => {
  it('timestamp DESC sıralar; kampanya-olmayan yeni post kampanya-eskinin üstünde', () => {
    const flat = flattenPosts(
      [acc({ posts: [
        post({ shortcode: 'eski-kampanya', analysis: { isCampaign: true }, timestamp: iso(20) }),
        post({ shortcode: 'yeni-normal', analysis: { isCampaign: false }, timestamp: iso(1) }),
        post({ shortcode: 'orta', analysis: { isCampaign: false }, timestamp: iso(10) }),
      ] })],
      imap,
    )
    expect(sortByRecency(flat).map((p) => p.shortcode)).toEqual([
      'yeni-normal',
      'orta',
      'eski-kampanya',
    ])
  })
  it('tarihsiz gönderi sona düşer; girdiyi değiştirmez', () => {
    const flat = flattenPosts(
      [acc({ posts: [post({ shortcode: 'ts', timestamp: null }), post({ shortcode: 'd', timestamp: iso(2) })] })],
      imap,
    )
    const snap = JSON.stringify(flat)
    expect(sortByRecency(flat).map((p) => p.shortcode)).toEqual(['d', 'ts'])
    expect(JSON.stringify(flat)).toBe(snap)
  })
})

describe('themeFrequency — tiebreak deterministik + jenerik ayıklama', () => {
  const flat = flattenPosts(
    [
      acc({ posts: [
        post({ analysis: { themes: ['emeklilik', 'sigorta', 'tasarruf'] } }),
        post({ analysis: { themes: ['tasarruf', 'emeklilik'] } }),
        post({ analysis: { themes: ['aile'] } }),
      ] }),
    ],
    imap,
  )
  it('"sigorta" (jenerik) sayılmaz', () => {
    const tf = themeFrequency(flat, 10)
    expect(tf.find((t) => t.theme === 'sigorta')).toBeUndefined()
  })
  it('eşit sayıda tema Türkçe alfabetik sırada (emeklilik < tasarruf)', () => {
    const tf = themeFrequency(flat, 10)
    expect(tf[0].theme).toBe('emeklilik') // 2 = tasarruf 2; e < t
    expect(tf[1].theme).toBe('tasarruf')
    expect(tf[0].pct).toBe(100)
  })
  it('uniqueThemeCount jenerik hariç sayar', () => {
    expect(uniqueThemeCount(flat)).toBe(3) // emeklilik, tasarruf, aile
  })
})

describe('toneDistribution — TONE_ORDER + sinyal eşleme', () => {
  const flat = flattenPosts(
    [acc({ posts: [
      post({ analysis: { tone: 'bilgilendirici' } }),
      post({ analysis: { tone: 'satış/kampanya' } }),
      post({ analysis: { tone: 'bilgilendirici' } }),
    ] })],
    imap,
  )
  it('satış/kampanya bilgilendiriciden önce (TONE_ORDER); sinyal amber', () => {
    const td = toneDistribution(flat)
    expect(td[0].tone).toBe('satış/kampanya')
    expect(td[0].signal).toBe('amber')
    expect(td.find((t) => t.tone === 'bilgilendirici').count).toBe(2)
    expect(td.find((t) => t.tone === 'bilgilendirici').signal).toBe(null)
  })
  it('TONE_SIGNAL anlam taşımayan tonu parlatmaz', () => {
    expect(TONE_SIGNAL.bilgilendirici).toBeUndefined()
    expect(TONE_SIGNAL['satış/kampanya']).toBe('amber')
  })
})

describe('filterPosts + allCampaignPosts', () => {
  const flat = flattenPosts(
    [acc({ posts: [
      post({ shortcode: 'a', analysis: { isCampaign: true, tone: 'satış/kampanya', themes: ['bes'] } }),
      post({ shortcode: 'b', analysis: { isCampaign: false, tone: 'kutlama', themes: ['bayram'] } }),
    ] })],
    imap,
  )
  it('onlyCampaign yalnız kampanya postlarını tutar', () => {
    expect(filterPosts(flat, { onlyCampaign: true }).map((p) => p.shortcode)).toEqual(['a'])
    expect(allCampaignPosts(flat).map((p) => p.shortcode)).toEqual(['a'])
  })
  it('tone ve theme filtreleri', () => {
    expect(filterPosts(flat, { tone: 'kutlama' }).map((p) => p.shortcode)).toEqual(['b'])
    expect(filterPosts(flat, { theme: 'bes' }).map((p) => p.shortcode)).toEqual(['a'])
  })
  it('varsayılan (filtre yok) hepsini döndürür', () => {
    expect(filterPosts(flat)).toHaveLength(2)
  })
})

describe('filterByWindow — son N gün penceresi', () => {
  const flat = flattenPosts(
    [acc({ posts: [
      post({ shortcode: 'taze', timestamp: iso(10) }),
      post({ shortcode: 'sinirda', timestamp: iso(44) }),
      post({ shortcode: 'eski', timestamp: iso(60) }),
      post({ shortcode: 'tarihsiz', timestamp: null }),
    ] })],
    imap,
  )
  it('45 günden eski gönderiyi eler, sınırdakini ve tarihsizi tutar', () => {
    const win = filterByWindow(flat, 45, NOW)
    const codes = win.map((p) => p.shortcode)
    expect(codes).toContain('taze')
    expect(codes).toContain('sinirda')
    expect(codes).toContain('tarihsiz')
    expect(codes).not.toContain('eski')
  })
  it('varsayılan pencere ile çağrılabilir; girdiyi değiştirmez', () => {
    const snap = JSON.stringify(flat)
    filterByWindow(flat, 45, NOW)
    expect(JSON.stringify(flat)).toBe(snap)
  })
})

describe('synthesisFacts + synthesisSentence', () => {
  const flat = flattenPosts(
    [
      acc({ posts: [
        post({ analysis: { isCampaign: true, themes: ['emeklilik'] }, timestamp: iso(1) }),
        post({ analysis: { isCampaign: false, themes: ['emeklilik'] }, timestamp: iso(2) }),
      ] }),
      acc({ slug: 'allianz', posts: [post({ analysis: { isCampaign: false, themes: ['aile'] }, timestamp: iso(3) })] }),
    ],
    imap,
  )
  it('olgular doğru (kampanya sayısı, oran, tepe tema, 2 aktif firma)', () => {
    const f = synthesisFacts(flat, NOW)
    expect(f.totalPosts).toBe(3)
    expect(f.accountCount).toBe(2)
    expect(f.campaignCount).toBe(1)
    expect(f.campaignTonePct).toBe(33)
    expect(f.topTheme.theme).toBe('emeklilik')
    expect(f.topAccounts).toHaveLength(2)
  })
  it('cümle tam olguda firma + tema içerir', () => {
    const s = synthesisSentence(synthesisFacts(flat, NOW))
    expect(s).toContain('3 gönderiden 1')
    expect(s).toContain('emeklilik')
  })
  it('eksik olguda zarif kısalır', () => {
    expect(synthesisSentence({ totalPosts: 10, campaignCount: 2, topAccounts: [], topTheme: null }))
      .toBe("10 gönderiden 2'si kampanya sinyali.")
    expect(synthesisSentence({ totalPosts: 0 })).toBe('')
  })
  it('speaks in the past tense, anchored to the snapshot date, when the data is stale', () => {
    const facts = {
      totalPosts: 105,
      campaignCount: 18,
      topAccounts: ['Allianz', 'HDI Fiba'],
      topTheme: { theme: 'emeklilik', count: 30 },
    }
    const s = synthesisSentence(facts, { asOf: '28 Haz 2026' })
    expect(s).toBe(
      "105 gönderiden 18'i kampanya sinyaliydi. 28 Haz 2026 öncesindeki haftada Allianz ve " +
        'HDI Fiba en aktifti. Dönemin en çok konuşulan teması “emeklilik” oldu.',
    )
    expect(s).not.toMatch(/en aktif\./)
  })
  it('keeps the present-tense sentence for fresh data (no asOf)', () => {
    const s = synthesisSentence({
      totalPosts: 3,
      campaignCount: 1,
      topAccounts: ['AgeSA'],
      topTheme: null,
    })
    expect(s).toBe("3 gönderiden 1'i kampanya sinyali. AgeSA en aktif.")
  })
})

describe('countPostsBySlug — pencereli gönderi sayımı (PDF "Gönderi" sütunu)', () => {
  it('counts only the posts it is given, per account slug', () => {
    const flat = flattenPosts(
      [
        acc({ posts: [post(), post(), post({ timestamp: iso(90) })] }),
        acc({ slug: 'allianz', posts: [post()] }),
      ],
      imap,
    )
    const windowed = filterByWindow(flat, 45, NOW)
    const counts = countPostsBySlug(windowed)
    expect(counts.get('agesa')).toBe(2)
    expect(counts.get('allianz')).toBe(1)
    expect(counts.get('axa')).toBeUndefined()
  })
})

describe('socialAnchorMs — pencere derleme anına sabitlenir', () => {
  it('geçerli generatedAt → o an (ziyaret anı değil)', () => {
    const gen = '2026-06-01T10:00:00Z'
    expect(socialAnchorMs(gen, NOW)).toBe(Date.parse(gen))
  })
  it('eksik/bozuk generatedAt → şimdi', () => {
    expect(socialAnchorMs(null, NOW)).toBe(NOW)
    expect(socialAnchorMs('bozuk', NOW)).toBe(NOW)
  })
  it('gelecekteki derleme anı (saat kayması) şimdiye kırpılır', () => {
    expect(socialAnchorMs('2099-01-01T00:00:00Z', NOW)).toBe(NOW)
  })
})

describe('windowPosts — bölümün gerçekten gösterdiği gönderiler', () => {
  it('aylar sonra ziyarette bile derleme anına göre pencere dolu kalır', () => {
    const genMs = NOW
    const accounts = [acc({ posts: [post({ timestamp: iso(5) }), post({ timestamp: iso(80) })] })]
    const monthsLater = NOW + 140 * 86_400_000
    const anchor = socialAnchorMs(new Date(genMs).toISOString(), monthsLater)
    expect(windowPosts(accounts, imap, anchor)).toHaveLength(1)
    // eski davranış (ziyaret anına göre) bölümü boşaltıyordu:
    expect(filterByWindow(flattenPosts(accounts, imap), 45, monthsLater)).toHaveLength(0)
  })
})

describe('mediaSrcOf — yüklenemeyecek görsel istenmez', () => {
  const ORIGIN = 'https://kampanya.mertertunc.com'
  it('dış (fbcdn) imzalı URL → null (CSP engeller, süresi dolar)', () => {
    const p = { thumbnailUrl: 'https://instagram.fsaw2-2.fna.fbcdn.net/v/x.jpg?oe=6870', mediaUrl: null }
    expect(mediaSrcOf(p, ORIGIN)).toBeNull()
  })
  it('null/boş görsel alanları → null', () => {
    expect(mediaSrcOf({ thumbnailUrl: null, mediaUrl: null }, ORIGIN)).toBeNull()
    expect(mediaSrcOf({ thumbnailUrl: '  ' }, ORIGIN)).toBeNull()
    expect(mediaSrcOf(null, ORIGIN)).toBeNull()
  })
  it('aynı origin (self-hosted) göreli yol → mutlak URL', () => {
    expect(mediaSrcOf({ thumbnailUrl: '/social/abc.jpg' }, ORIGIN)).toBe(`${ORIGIN}/social/abc.jpg`)
  })
  it('data:image kullanılır; javascript: reddedilir', () => {
    expect(mediaSrcOf({ thumbnailUrl: 'data:image/png;base64,AAA' }, ORIGIN)).toBe('data:image/png;base64,AAA')
    expect(mediaSrcOf({ thumbnailUrl: 'javascript:alert(1)' }, ORIGIN)).toBeNull()
  })
})
