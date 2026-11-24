import { describe, it, expect } from 'vitest'
import {
  toNum,
  decodeXml,
  implausibleSectorChange,
  parseEgmContributions,
  buildCompanyStats,
  egmCompanyPatches,
  officialGateBlocks,
  withPrevFallbacks,
  EGM_COMPANY_FIELDS,
} from '../scripts/official-parse.mjs'

describe('toNum — EGM sayısı; uydurma yok', () => {
  it('düz ondalık, negatif ve üslü biçimleri okur', () => {
    expect(toNum('12703691426.89')).toBe(12703691426.89)
    expect(toNum('-1500.5')).toBe(-1500.5)
    expect(toNum('1E+6')).toBe(1_000_000)
    expect(toNum(' 42 ')).toBe(42)
  })
  it('biçim dışı her şey null (eskiden "-" → 0, "1.234,56" → 1.23456)', () => {
    for (const v of ['-', 'abc', '1.234,56', '', null, undefined, '12a']) expect(toNum(v)).toBeNull()
  })
})

describe('decodeXml / parseEgmContributions', () => {
  it('XML varlıkları çözülür', () => {
    expect(decodeXml('AgeSA Hayat &amp; Emeklilik &#39;A&#x27;')).toBe("AgeSA Hayat & Emeklilik 'A'")
  })
  it('BÜYÜK HARF "KATKI PAYI" satırı da sayılır; şirket adı çözülür', () => {
    const xml =
      '<ROW><SIRKET>X &amp; Y</SIRKET><ANA_TUR>KATKI PAYI</ANA_TUR><DEGER>100.5</DEGER></ROW>' +
      '<ROW><SIRKET>X &amp; Y</SIRKET><ANA_TUR>Katkı Payı</ANA_TUR><DEGER>50</DEGER></ROW>' +
      '<ROW><SIRKET>X &amp; Y</SIRKET><ANA_TUR>Devlet Katkısı</ANA_TUR><DEGER>999</DEGER></ROW>'
    expect(parseEgmContributions({ XmlData: xml }).get('X & Y')).toBe(150.5)
  })
})

describe('implausibleSectorChange — doğrulamasız TLS makullük kapısı', () => {
  it('±%50 üstü değişim reddedilir; makul değişim / önceki yok → null', () => {
    expect(implausibleSectorChange({ participants: 100 }, { participants: 300 })).toMatch(/participants/)
    expect(implausibleSectorChange({ participants: 310 }, { participants: 300 })).toBeNull()
    expect(implausibleSectorChange({ participants: 1 }, null)).toBeNull()
  })
})

describe('buildCompanyStats — rapor başına sağlık + alan taşıma (bulgu #30)', () => {
  const names = Array.from({ length: 12 }, (_, i) => `Şirket ${i}`)
  const matchSlug = (name) => (name.startsWith('Şirket ') ? `s${name.slice(7)}` : null)
  const patches = (over = {}) => ({
    bes: names.map((n, i) => [n, { participants: 100 + i, contracts: 1, retirees: 2, stateContribution: 3 }]),
    oks: names.map((n) => [n, { oksParticipants: 5, oksCertificates: 6, oksEmployers: 7, oksFund: 8, oksStateFund: 9 }]),
    volFund: names.map((n) => [n, { voluntaryFund: 50 }]),
    contrib: names.map((n) => [n, { contributions: 70 }]),
    ...over,
  })
  const prevStats = names.map((_, i) => ({ slug: `s${i}`, participants: 1, oksParticipants: 900 + i, oksFund: 800, voluntaryFund: 40 }))

  it('tüm raporlar sağlamsa taze değerler; sırası BES raporu sırası', () => {
    const { companyStats, reports } = buildCompanyStats(patches(), { matchSlug, prevStats, minCompanies: 10 })
    expect(companyStats).toHaveLength(12)
    expect(companyStats[0]).toMatchObject({ slug: 's0', participants: 100, oksParticipants: 5, voluntaryFund: 50, contributions: 70 })
    expect(Object.values(reports).every((r) => r.ok && r.matched === 12 && r.failedFields.length === 0)).toBe(true)
  })
  it('TEK rapor boş dönerse (200 + hata gövdesi / etiket değişti) o raporun alanları ÖNCEKİ yayından taşınır', () => {
    const { companyStats, reports } = buildCompanyStats(patches({ oks: [] }), { matchSlug, prevStats, minCompanies: 10 })
    expect(reports.oks).toEqual({ ok: false, matched: 0, failedFields: EGM_COMPANY_FIELDS.oks })
    const s3 = companyStats.find((r) => r.slug === 's3')
    expect(s3.participants).toBe(103) // sağlam rapor: TAZE
    expect(s3.oksParticipants).toBe(903) // başarısız rapor: önceki
    expect(s3.oksFund).toBe(800)
    expect(s3.oksCertificates).toBeUndefined() // öncekinde yoksa uydurulmaz
  })
  it('eşik altı eşleşme de başarısızlıktır (birkaç tanınmayan satır yetmez)', () => {
    const few = patches({ volFund: [['Şirket 0', { voluntaryFund: 1 }], ['Tanınmayan A.Ş.', { voluntaryFund: 2 }]] })
    const { companyStats, reports } = buildCompanyStats(few, { matchSlug, prevStats, minCompanies: 10 })
    expect(reports.volFund).toEqual({ ok: false, matched: 1, failedFields: ['voluntaryFund'] })
    expect(companyStats.find((r) => r.slug === 's0').voluntaryFund).toBe(40)
  })
  it('hiç rapor sağlam değilse companyStats null (çağıran önceki yayını korur)', () => {
    const none = { bes: [], oks: [], volFund: [], contrib: [] }
    expect(buildCompanyStats(none, { matchSlug, prevStats, minCompanies: 10 }).companyStats).toBeNull()
  })
  it('aynı slug’a düşen iki tüzel kişi toplanır; girdi değişmez', () => {
    const dup = patches({ contrib: [...patches().contrib, ['Şirket 0', { contributions: 5 }]] })
    const before = JSON.stringify(dup)
    const { companyStats } = buildCompanyStats(dup, { matchSlug, prevStats: [], minCompanies: 10 })
    expect(companyStats.find((r) => r.slug === 's0').contributions).toBe(75)
    expect(JSON.stringify(dup)).toBe(before)
  })
})

describe('buildCompanyStats — ALAN başına kapsam (değer etiketi/TUR değişikliği, inceleme #1)', () => {
  const names = Array.from({ length: 12 }, (_, i) => `S${i}`)
  const matchSlug = (n) => n.toLowerCase()
  const parsedWith = (over = {}) => ({
    bes: new Map(names.map((n, i) => [n, { '01_katilimci': 100 + i, '06_sozlesme': 1, '05_emekli': 2, '03_dk_fon': 3 }])),
    oks: new Map(names.map((n) => [n, { oksParticipants: 5, oksCertificates: 6, oksEmployers: 7, oksFund: 8, oksStateFund: 9 }])),
    volFund: new Map(names.map((n) => [n, 50])),
    contrib: new Map(names.map((n) => [n, 70])),
    ...over,
  })
  const prevStats = names.map((n) => ({ slug: n.toLowerCase(), oksParticipants: 999, oksFund: 888, retirees: 77 }))
  const build = (parsed, prev = prevStats) =>
    buildCompanyStats(egmCompanyPatches(parsed), { matchSlug, prevStats: prev, minCompanies: 10 })

  it('inceleyicinin girdisi: OKS adları sağlam, tüm değerler null → rapor başarısız, alanlar ÖNCEKİ yayından', () => {
    const oks = new Map(names.map((n) => [n, { oksParticipants: null, oksCertificates: null, oksEmployers: null, oksFund: null, oksStateFund: null }]))
    const { companyStats, reports } = build(parsedWith({ oks }))
    expect(reports.oks).toEqual({ ok: false, matched: 12, failedFields: EGM_COMPANY_FIELDS.oks })
    expect(companyStats[0]).toMatchObject({ slug: 's0', participants: 100, oksParticipants: 999, oksFund: 888 })
    expect(companyStats[0].oksCertificates).toBeUndefined() // öncekinde yok → uydurulmaz
  })
  it('tek TUR kodu değişirse (05_emekli) yalnız o alan taşınır; raporun diğer alanları TAZE', () => {
    const bes = new Map(names.map((n, i) => [n, { '01_katilimci': 100 + i, '06_sozlesme': 1, YENI_EMEKLI: 2, '03_dk_fon': 3 }]))
    const { companyStats, reports } = build(parsedWith({ bes }))
    expect(reports.bes).toEqual({ ok: true, matched: 12, failedFields: ['retirees'] })
    expect(companyStats[3]).toMatchObject({ participants: 103, contracts: 1, stateContribution: 3, retirees: 77 })
  })
  it('eşik altı kapsamlı alanın birkaç taze değeri YAYINLANMAZ (yarım alan + önceki karışmaz)', () => {
    const oks = new Map(names.map((n, i) => [n, { oksParticipants: i < 3 ? 1 : null, oksCertificates: 6, oksEmployers: 7, oksFund: 8, oksStateFund: 9 }]))
    const { companyStats, reports } = build(parsedWith({ oks }))
    expect(reports.oks.failedFields).toEqual(['oksParticipants'])
    expect(companyStats.map((r) => r.oksParticipants)).toEqual(names.map(() => 999))
    expect(companyStats[0].oksFund).toBe(8) // sağlam alan: taze
  })
  it('regresyon kilidi: eşiği geçen kapsamda tek şirketin değeri yoksa o şirkete UYDURMA/taşıma yok (eski çıktı)', () => {
    const oks = new Map(names.map((n, i) => [n, i === 0 ? { oksParticipants: null } : { oksParticipants: 5, oksCertificates: 6, oksEmployers: 7, oksFund: 8, oksStateFund: 9 }]))
    const { companyStats, reports } = build(parsedWith({ oks }))
    expect(reports.oks).toEqual({ ok: true, matched: 12, failedFields: [] })
    expect(companyStats[0].oksParticipants).toBeUndefined()
    expect(companyStats[1].oksParticipants).toBe(5)
  })
  it('bilinmeyen rapor türü yama anahtarlarıyla değerlendirilir', () => {
    const patches = { ...egmCompanyPatches(parsedWith()), extra: names.map((n) => [n, { foo: 1 }]) }
    const { companyStats, reports } = buildCompanyStats(patches, { matchSlug, prevStats, minCompanies: 10 })
    expect(reports.extra).toEqual({ ok: true, matched: 12, failedFields: [] })
    expect(companyStats[0].foo).toBe(1)
  })
})

describe('withPrevFallbacks — kısmi başarıda önceki yayın (inceleme #7)', () => {
  const prev = {
    sector: { participants: 1 },
    licensedCompanies: [{ name: 'A Emeklilik A.Ş.', slug: 'a' }],
    companyStats: [{ slug: 'a', participants: 9 }],
  }
  it('sektör + SEDDK düşer, RPC gelir → ilk ikisi önceki yayından, RPC taze; girdi değişmez', () => {
    const parts = {
      sector: { sector: null, ok: false },
      seddk: { companies: [], ok: false },
      rpc: { stats: [{ slug: 'a', participants: 10 }], ok: true },
    }
    const before = JSON.stringify({ parts, prev })
    const out = withPrevFallbacks(parts, prev)
    expect(out.sector).toEqual(prev.sector)
    expect(out.licensedCompanies).toEqual(prev.licensedCompanies)
    expect(out.companyStats).toEqual([{ slug: 'a', participants: 10 }])
    expect(out.notes).toHaveLength(2)
    expect(JSON.stringify({ parts, prev })).toBe(before)
  })
  it('hepsi sağlamsa taze değerler, not yok; önceki yoksa boş kalır (uydurma yok)', () => {
    const fresh = { sector: { sector: { participants: 2 }, ok: true }, seddk: { companies: [{ name: 'B' }], ok: true }, rpc: { stats: [], ok: true } }
    expect(withPrevFallbacks(fresh, prev)).toEqual({ sector: { participants: 2 }, licensedCompanies: [{ name: 'B' }], companyStats: [], notes: [] })
    const failed = { sector: { sector: null, ok: false }, seddk: { companies: [], ok: false }, rpc: { stats: [], ok: false } }
    expect(withPrevFallbacks(failed, null)).toMatchObject({ sector: null, licensedCompanies: [], companyStats: [] })
  })
})

describe('egmCompanyPatches — ham rapor → alan yaması', () => {
  it('BES TUR kodları ve OKS alanları yayın alanlarına çevrilir', () => {
    const out = egmCompanyPatches({
      bes: new Map([['X', { '01_katilimci': 10, '06_sozlesme': 11, '05_emekli': 12, '03_dk_fon': 13 }]]),
      oks: new Map([['X', { oksParticipants: 1, oksCertificates: 2, oksEmployers: 3, oksFund: 4, oksStateFund: 5 }]]),
      volFund: new Map([['X', 7]]),
      contrib: new Map([['X', 8]]),
    })
    expect(out.bes).toEqual([['X', { participants: 10, contracts: 11, retirees: 12, stateContribution: 13 }]])
    expect(out.oks[0][1]).toEqual({ oksParticipants: 1, oksCertificates: 2, oksEmployers: 3, oksFund: 4, oksStateFund: 5 })
    expect(out.volFund).toEqual([['X', { voluntaryFund: 7 }]])
    expect(out.contrib).toEqual([['X', { contributions: 8 }]])
    expect(Object.keys(out)).toEqual(Object.keys(EGM_COMPANY_FIELDS))
  })
})

describe('officialGateBlocks — üç kaynak (bulgu #59)', () => {
  it('EGM + SEDDK düşse de RPC geldiyse yazılır; üçü de düşerse engellenir', () => {
    expect(officialGateBlocks({ sectorOk: false, seddkOk: false, rpcOk: true })).toBe(false)
    expect(officialGateBlocks({ sectorOk: false, seddkOk: false, rpcOk: false })).toBe(true)
    expect(officialGateBlocks({ sectorOk: true, seddkOk: false, rpcOk: false })).toBe(false)
  })
})
