import { describe, it, expect } from 'vitest'
import { parseAnchorList, parseCampaignBoxes, humanizeSlug } from '../scripts/parse-helpers.mjs'

const BASE = 'https://www.ornek.com.tr'

describe('parseAnchorList — sentetik HTML', () => {
  const opts = { base: BASE, match: /^\/kampanyalar\/.+/i, indexPath: '/kampanyalar', def: 'bes' }

  it('pathname desenine uyan aynı-host linkleri toplar (mutlak + göreli)', () => {
    const html = `<body>
      <a href="/kampanyalar/bes-firsati" title="BES Fırsatı Kampanyası">incele</a>
      <a href="${BASE}/kampanyalar/hayat-kampanyasi" title="Prim İadeli Hayat Kampanyası">incele</a>
    </body>`
    const out = parseAnchorList(html, opts)
    expect(out).toHaveLength(2)
    expect(out[0].sourceUrl).toBe(`${BASE}/kampanyalar/bes-firsati`)
    expect(out[1].category).toBe('hayat') // classify başlıktan hayat'ı yakalar
  })

  it('dış host ve liste sayfasının kendisi elenir', () => {
    const html = `<body>
      <a href="https://baska-site.com/kampanyalar/x" title="Dış Kampanya Başlığı">x</a>
      <a href="/kampanyalar" title="Tüm Kampanyalar Listesi">liste</a>
      <a href="/kampanyalar/" title="Tüm Kampanyalar Listesi 2">liste</a>
    </body>`
    expect(parseAnchorList(html, opts)).toHaveLength(0)
  })

  it('jenerik link metni slug\'dan insan-okur başlığa çevrilir', () => {
    const html = `<body><a href="/kampanyalar/super-bes-firsati-2026">Detaylı bilgi için</a></body>`
    const out = parseAnchorList(html, opts)
    expect(out[0].title).toBe('Super Bes Firsati 2026')
  })

  it('"Geçmiş Kampanyalar" başlığından SONRAKİ linkler alınmaz', () => {
    const html = `<body>
      <a href="/kampanyalar/aktif-bes" title="Aktif BES Kampanyası">a</a>
      <h3>Geçmiş Kampanyalar</h3>
      <a href="/kampanyalar/eski-bes" title="Eski BES Kampanyası">b</a>
    </body>`
    const out = parseAnchorList(html, opts)
    expect(out).toHaveLength(1)
    expect(out[0].sourceUrl).toContain('aktif-bes')
  })

  it('"Pasif" yazan SEKME DÜĞMESİ sınır sayılmaz (yalnız başlıklar sınırdır)', () => {
    const html = `<body>
      <button>Pasif Kampanyalar</button>
      <a href="/kampanyalar/aktif-bes" title="Aktif BES Kampanyası">a</a>
    </body>`
    expect(parseAnchorList(html, opts)).toHaveLength(1)
  })

  it('titleMatch verilirse uymayan başlıklar kaynakta elenir (banka gürültü filtresi)', () => {
    const html = `<body>
      <a href="/kampanyalar/bes-iade" title="BES Ek Katkı Kampanyası">a</a>
      <a href="/kampanyalar/kredi-karti-mil" title="Kredi Kartına 5.000 Mil">b</a>
    </body>`
    const out = parseAnchorList(html, { ...opts, titleMatch: /bes|emeklilik/i })
    expect(out).toHaveLength(1)
    expect(out[0].title).toContain('BES')
  })

  it('aynı URL bir kez alınır (sorgu parametresi soyulur)', () => {
    const html = `<body>
      <a href="/kampanyalar/bes-firsati?utm=a" title="BES Fırsatı Kampanyası">1</a>
      <a href="/kampanyalar/bes-firsati" title="BES Fırsatı Kampanyası">2</a>
    </body>`
    expect(parseAnchorList(html, opts)).toHaveLength(1)
  })
})

describe('parseCampaignBoxes — kapsayıcı bazlı', () => {
  it('kutu başlığı + ilk link; geçmiş bölümü sonrası atlanır', () => {
    const html = `<body>
      <div class="campaign-box"><h4>Karne Hediyesi BES Kampanyası</h4><a href="/karne-bes">git</a></div>
      <h2>Sona Eren Kampanyalar</h2>
      <div class="campaign-box"><h4>Eski Kampanya</h4><a href="/eski">git</a></div>
    </body>`
    const out = parseCampaignBoxes(html, { base: BASE, containerSel: '.campaign-box', def: 'bes' })
    expect(out).toHaveLength(1)
    expect(out[0].title).toBe('Karne Hediyesi BES Kampanyası')
    expect(out[0].sourceUrl).toBe(`${BASE}/karne-bes`)
  })
})

describe('humanizeSlug', () => {
  it('tire/uzantı söker, Türkçe titleCase uygular', () => {
    expect(humanizeSlug('super-bes-kampanyasi.html')).toBe('Super Bes Kampanyasi')
  })
})
