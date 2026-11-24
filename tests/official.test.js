import { describe, it, expect } from 'vitest'
import {
  normalizeCompanyName,
  matchCompanyToSlug,
  computeCoverage,
  formatCountTR,
  formatTRYCompact,
  formatPercentTR,
  formatPercentSigned,
  formatShareTR,
  groupFundsByInsurer,
  bestFundReturn,
  medianReturn,
  sortFundsByReturn,
  companyRows,
  mergeCompanyRows,
} from '../src/lib/official.js'
import {
  parseEgmStats,
  parseSeddkCompanies,
  parseEgmCompanyReport,
  parseEgmOksReport,
  parseEgmKeyValue,
  parseEgmContributions,
  parseEgmFundMeta,
  parseEgmFundFigk,
} from '../scripts/official-parse.mjs'

const TRACKED = [
  { slug: 'agesa', name: 'AgeSA Hayat ve Emeklilik', short: 'AgeSA' },
  { slug: 'anadolu-hayat', name: 'Anadolu Hayat Emeklilik', short: 'Anadolu Hayat' },
  { slug: 'allianz', name: 'Allianz Yaşam ve Emeklilik', short: 'Allianz' },
  { slug: 'katilim', name: 'Katılım Emeklilik ve Hayat', short: 'Katılım' },
  { slug: 'qnb-sigorta', name: 'QNB Sigorta', short: 'QNB' },
  { slug: 'qnb-emeklilik', name: 'QNB Sağlık Hayat ve Emeklilik', short: 'QNB Emeklilik' },
  { slug: 'turkiye-hayat', name: 'Türkiye Hayat ve Emeklilik', short: 'Türkiye Hayat' },
]

describe('normalizeCompanyName — Türkçe küçük harf + noktalama sökme', () => {
  it('A.Ş./noktalama boşluğa, çoklu boşluk teke iner', () => {
    expect(normalizeCompanyName('Anadolu Hayat Emeklilik A.Ş.')).toBe(
      'anadolu hayat emeklilik a ş',
    )
  })
  it('Türkçe İ → i (locale-aware)', () => {
    expect(normalizeCompanyName('İŞ PORTFÖY')).toBe('iş portföy')
  })
  it('boş/null güvenli', () => {
    expect(normalizeCompanyName(null)).toBe('')
    expect(normalizeCompanyName(undefined)).toBe('')
  })
})

describe('matchCompanyToSlug — ada gömülü sigortacı eşleme', () => {
  it('resmî şirket adını slug\'a eşler', () => {
    expect(matchCompanyToSlug('Anadolu Hayat Emeklilik A.Ş.', TRACKED)).toBe('anadolu-hayat')
    expect(matchCompanyToSlug('AgeSA Hayat ve Emeklilik A.Ş.', TRACKED)).toBe('agesa')
    expect(matchCompanyToSlug('Allianz Yaşam ve Emeklilik A.Ş.', TRACKED)).toBe('allianz')
  })
  it('TEFAS fon unvanından kurucuyu eşler', () => {
    expect(
      matchCompanyToSlug('ANADOLU HAYAT EMEKLİLİK A.Ş. KARMA EMEKLİLİK YATIRIM FONU', TRACKED),
    ).toBe('anadolu-hayat')
  })
  it('AvivaSA → agesa (eski marka)', () => {
    expect(matchCompanyToSlug('AvivaSA Emeklilik ve Hayat', TRACKED)).toBe('agesa')
  })
  it('Vakıf Emeklilik → turkiye-hayat (birleşme)', () => {
    expect(matchCompanyToSlug('Vakıf Emeklilik ve Hayat A.Ş.', TRACKED)).toBe('turkiye-hayat')
  })
  it('QNB ikilemi: emeklilik vs sigorta', () => {
    expect(matchCompanyToSlug('QNB Sağlık Hayat ve Emeklilik A.Ş.', TRACKED)).toBe('qnb-emeklilik')
    expect(matchCompanyToSlug('QNB Sigorta A.Ş.', TRACKED)).toBe('qnb-sigorta')
  })
  it('Katılım yalnız "katılım emeklilik" bitişikse eşleşir (katılım fonu false-positive değil)', () => {
    expect(matchCompanyToSlug('Katılım Emeklilik ve Hayat A.Ş.', TRACKED)).toBe('katilim')
    expect(matchCompanyToSlug('AK PORTFÖY KATILIM HİSSE SENEDİ FONU', TRACKED)).toBeNull()
  })
  it('BÜYÜK HARF foreign marka — Türkçe locale ı/i tuzağı (fold)', () => {
    // 'ALLIANZ'.toLocaleLowerCase('tr') → 'allıanz' olur; fold bunu çözer.
    expect(
      matchCompanyToSlug('ALLIANZ YAŞAM VE EMEKLİLİK A.Ş. BIST TEMETTÜ FONU', TRACKED),
    ).toBe('allianz')
    expect(
      matchCompanyToSlug('AGESA EMEKLİLİK VE HAYAT A.Ş. BAŞLANGIÇ FONU', TRACKED),
    ).toBe('agesa')
  })
  it('eşleşmeyen → null (yanlış atıf yok)', () => {
    expect(matchCompanyToSlug('Generali Sigorta', TRACKED)).toBeNull()
    expect(matchCompanyToSlug('', TRACKED)).toBeNull()
  })
  it('trackedInsurers verilmezse evren kısıtlanmaz', () => {
    expect(matchCompanyToSlug('Zurich Emeklilik ve Hayat')).toBe('zurich')
  })
})

describe('computeCoverage — izlenen ∩ resmî liste', () => {
  it('matchedCount = izlenen resmî şirket; pct = matched/official', () => {
    const companies = [
      { name: 'Anadolu Hayat Emeklilik A.Ş.', slug: 'anadolu-hayat' },
      { name: 'AgeSA Hayat ve Emeklilik A.Ş.', slug: 'agesa' },
      { name: 'Allianz Yaşam ve Emeklilik A.Ş.', slug: 'allianz' },
      { name: 'Generali Sigorta A.Ş.', slug: null },
    ]
    const cov = computeCoverage(TRACKED, companies)
    expect(cov.officialCount).toBe(4)
    expect(cov.matchedCount).toBe(3)
    expect(cov.matchedPct).toBe(75)
    expect(cov.untracked).toEqual(['Generali Sigorta A.Ş.'])
  })
  it('slug yoksa addan eşler (script atlamış olabilir)', () => {
    const companies = [{ name: 'Türkiye Hayat ve Emeklilik A.Ş.' }]
    const cov = computeCoverage(TRACKED, companies)
    expect(cov.matchedCount).toBe(1)
    expect(cov.matchedSlugs).toContain('turkiye-hayat')
  })
  it('aynı slug iki kez sayılmaz (set)', () => {
    const companies = [
      { name: 'Anadolu Hayat Emeklilik A.Ş.', slug: 'anadolu-hayat' },
      { name: 'Anadolu Hayat (şube)', slug: 'anadolu-hayat' },
    ]
    expect(computeCoverage(TRACKED, companies).matchedCount).toBe(1)
  })
  it('payda TEKİL şirkettir: aynı slug iki unvanla → bir şirket (Allianz ×2 → %100)', () => {
    const companies = [
      { name: 'Allianz Hayat ve Emeklilik AŞ', slug: 'allianz' },
      { name: 'Allianz Yaşam ve Emeklilik AŞ', slug: 'allianz' },
      { name: 'Anadolu Hayat Emeklilik AŞ', slug: 'anadolu-hayat' },
    ]
    const cov = computeCoverage(TRACKED, companies)
    expect(cov.officialCount).toBe(2)
    expect(cov.matchedCount).toBe(2)
    expect(cov.matchedPct).toBe(100)
  })
  it('slug olmadan aynı ad iki kez → tek şirket, untracked bir kez listelenir', () => {
    const companies = [
      { name: 'Generali Sigorta A.Ş.', slug: null },
      { name: 'generali sigorta a.ş.', slug: null },
      { name: 'Anadolu Hayat Emeklilik AŞ', slug: 'anadolu-hayat' },
    ]
    const cov = computeCoverage(TRACKED, companies)
    expect(cov.officialCount).toBe(2)
    expect(cov.untracked).toEqual(['Generali Sigorta A.Ş.'])
    expect(cov.matchedPct).toBe(50)
  })
  it('boş liste → sıfırlar, pct 0 (bölme yok)', () => {
    const cov = computeCoverage(TRACKED, [])
    expect(cov.officialCount).toBe(0)
    expect(cov.matchedPct).toBe(0)
    expect(cov.unmatchedTracked.length).toBe(TRACKED.length)
  })
})

describe('tr-TR formatlayıcılar', () => {
  it('formatCountTR — binlik nokta, null → —', () => {
    expect(formatCountTR(9123456)).toBe('9.123.456')
    expect(formatCountTR(0)).toBe('0')
    expect(formatCountTR(null)).toBe('—')
    expect(formatCountTR(NaN)).toBe('—')
  })
  it('formatTRYCompact — ₺ + kompakt, null → —', () => {
    expect(formatTRYCompact(1_200_000_000_000)).toMatch(/^₺/)
    expect(formatTRYCompact(null)).toBe('—')
  })
  it('formatPercentTR — % önde, signed opsiyonu', () => {
    expect(formatPercentTR(2.4)).toBe('%2,4')
    expect(formatPercentTR(2.4, { signed: true })).toBe('+%2,4')
    expect(formatPercentTR(-1.2, { signed: true })).toBe('-%1,2')
    expect(formatPercentTR(null)).toBe('—')
  })
  it('formatPercentSigned — getiri her zaman işaretli', () => {
    expect(formatPercentSigned(42.3)).toBe('+%42,3')
    expect(formatPercentSigned(0)).toBe('%0')
  })
  // Vienna Life gönüllü BES sektör payı %0,027 → "%0" (hiç fonu yok gibi) okunuyordu.
  it('formatShareTR — sıfır olmayan küçük pay "<%0,1", tam 0 ve normal paylar değişmez', () => {
    expect(formatShareTR(0.027)).toBe('<%0,1')
    expect(formatShareTR(0.0001)).toBe('<%0,1')
    expect(formatShareTR(0.0499)).toBe('<%0,1')
    expect(formatShareTR(0.05)).toBe('%0,1') // 1 ondalık yuvarlama eşiği: artık 0 değil
    expect(formatShareTR(0.06)).toBe('%0,1')
    expect(formatShareTR(21.43)).toBe('%21,4')
    expect(formatShareTR(100)).toBe('%100')
    expect(formatShareTR(0)).toBe('%0')
    expect(formatShareTR(-0)).toBe('%0')
    expect(formatShareTR(-0.027)).toBe('-<%0,1')
    expect(formatShareTR(-1.24)).toBe('-%1,2')
    expect(formatShareTR(null)).toBe('—')
    expect(formatShareTR(Number.NaN)).toBe('—')
  })
  it('formatPercentTR / formatPercentSigned küçük değer biçimi DEĞİŞMEDİ (getiri semantiği)', () => {
    expect(formatPercentTR(0.027)).toBe('%0')
    expect(formatPercentSigned(0.027)).toBe('+%0')
    expect(formatPercentSigned(-0.027)).toBe('-%0')
  })
})

describe('TEFAS fon yardımcıları', () => {
  const funds = [
    { code: 'A', slug: 'anadolu-hayat', r1y: 40, r3y: 300, r5y: 600 },
    { code: 'B', slug: 'anadolu-hayat', r1y: 50, r3y: null, r5y: 700 },
    { code: 'C', slug: 'agesa', r1y: 30, r3y: 250, r5y: null },
    { code: 'D', slug: null, r1y: 99, r3y: 999, r5y: 999 },
  ]
  it('bestFundReturn — null atlar', () => {
    expect(bestFundReturn(funds, 'r1y')).toBe(99)
    expect(bestFundReturn([{ r1y: null }], 'r1y')).toBeNull()
  })
  it('medianReturn — null atlar, tek/çift', () => {
    expect(medianReturn(funds, 'r1y')).toBe(45) // [30,40,50,99] → (40+50)/2
    expect(medianReturn([{ r1y: 10 }, { r1y: 20 }, { r1y: 30 }], 'r1y')).toBe(20)
    expect(medianReturn([{ r1y: null }], 'r1y')).toBeNull()
  })
  it('groupFundsByInsurer — yalnız eşleşen slug; null hariç', () => {
    const g = groupFundsByInsurer(funds)
    expect(Object.keys(g).sort()).toEqual(['agesa', 'anadolu-hayat'])
    expect(g['anadolu-hayat'].fundCount).toBe(2)
    expect(g['anadolu-hayat'].bestR1y).toBe(50)
  })
  it('groupFundsByInsurer — fon büyüklüğü/yatırımcı toplanır', () => {
    const sized = [
      { slug: 'agesa', r1y: 1, fundSize: 100, investors: 10 },
      { slug: 'agesa', r1y: 2, fundSize: 200, investors: 30 },
    ]
    const g = groupFundsByInsurer(sized)
    expect(g['agesa'].fundSize).toBe(300)
    expect(g['agesa'].investors).toBe(40)
  })
  it('sortFundsByReturn — azalan, null sona, kararlı', () => {
    const sorted = sortFundsByReturn(funds, 'r1y')
    expect(sorted.map((f) => f.code)).toEqual(['D', 'B', 'A', 'C'])
  })
})

describe('companyRows — byInsurer → UI satırları', () => {
  const TRK = [
    { slug: 'a', name: 'A AŞ', short: 'A' },
    { slug: 'b', name: 'B AŞ', short: 'B' },
  ]
  const byInsurer = {
    a: { fundCount: 3, fundSize: 300, investors: 1000, bestR1y: 50 },
    b: { fundCount: 1, fundSize: 100, investors: 200, bestR1y: 80 },
  }
  it('fon büyüklüğüne göre azalan; share = size/total', () => {
    const rows = companyRows(byInsurer, TRK, 400)
    expect(rows.map((r) => r.slug)).toEqual(['a', 'b'])
    expect(rows[0].share).toBe(75)
    expect(rows[1].share).toBe(25)
    expect(rows[0].short).toBe('A')
  })
  it('total yoksa/0 ise share null (bölme yok)', () => {
    expect(companyRows(byInsurer, TRK, null)[0].share).toBeNull()
    expect(companyRows(byInsurer, TRK, 0)[0].share).toBeNull()
  })
  it('boş byInsurer → []', () => {
    expect(companyRows({}, TRK, 100)).toEqual([])
  })
})

describe('mergeCompanyRows — EGM katılımcı + TEFAS fon büyüklüğü', () => {
  const TRK = [
    { slug: 'a', name: 'A AŞ', short: 'A' },
    { slug: 'b', name: 'B AŞ', short: 'B' },
  ]
  const companyStats = [
    { slug: 'a', participants: 1000, oksParticipants: 500, retirees: 50 },
    { slug: 'b', participants: 200, oksParticipants: 80, retirees: 10 },
  ]
  const byInsurer = {
    a: { fundCount: 3, fundSize: 300, bestR1y: 50 },
    b: { fundCount: 1, fundSize: 100, bestR1y: 80 },
  }
  it('slug ile birleştirir: EGM katılımcı + TEFAS fon', () => {
    const rows = mergeCompanyRows(companyStats, byInsurer, TRK, 400)
    const a = rows.find((r) => r.slug === 'a')
    expect(a.participants).toBe(1000)
    expect(a.oksParticipants).toBe(500)
    expect(a.fundSize).toBe(300)
    expect(a.share).toBe(75)
    expect(a.bestR1y).toBe(50)
    expect(a.short).toBe('A')
  })
  it('yalnız EGM (TEFAS yok) ya da yalnız TEFAS satırları da gelir', () => {
    const rows = mergeCompanyRows([{ slug: 'a', participants: 5 }], {}, TRK, null)
    expect(rows[0].participants).toBe(5)
    expect(rows[0].fundSize).toBeNull()
    expect(rows[0].share).toBeNull()
  })
  it('boş → []', () => {
    expect(mergeCompanyRows([], {}, TRK, 100)).toEqual([])
  })
})

describe('parseEgmCompanyReport / parseEgmOksReport — EGM RPC XmlData', () => {
  const besJson = {
    XmlData: `
      <ROW><ACIKLAMA>AgeSA Hayat ve Emeklilik A.Ş.</ACIKLAMA><TUR>01_katilimci</TUR><DEGER>1113823</DEGER></ROW>
      <ROW><ACIKLAMA>AgeSA Hayat ve Emeklilik A.Ş.</ACIKLAMA><TUR>05_emekli</TUR><DEGER>79077</DEGER></ROW>
      <ROW><ACIKLAMA>AgeSA Hayat ve Emeklilik A.Ş.</ACIKLAMA><TUR>03_dk_fon</TUR><DEGER>51714354985</DEGER></ROW>
    `,
  }
  const oksJson = {
    XmlData: `
      <ROW><SIRKETADI>AgeSA Hayat ve Emeklilik A.Ş.</SIRKETADI><TOPLAMFONTUTARI>12703691426.89</TOPLAMFONTUTARI><CALISANSAYISI>1153921</CALISANSAYISI><ISVERENSAYISI>40799</ISVERENSAYISI></ROW>
      <ROW><SIRKETADI>Allianz Hayat ve Emeklilik A.Ş.</SIRKETADI></ROW>
    `,
  }
  it('BES: şirket → {TUR: değer} (katılımcı/emekli/devlet katkısı)', () => {
    const m = parseEgmCompanyReport(besJson)
    const a = m.get('AgeSA Hayat ve Emeklilik A.Ş.')
    expect(a['01_katilimci']).toBe(1113823)
    expect(a['05_emekli']).toBe(79077)
    expect(a['03_dk_fon']).toBe(51714354985)
  })
  it('OKS: geniş format → fon/çalışan/işveren', () => {
    const m = parseEgmOksReport(oksJson)
    const a = m.get('AgeSA Hayat ve Emeklilik A.Ş.')
    expect(a.oksParticipants).toBe(1153921)
    expect(Math.round(a.oksFund)).toBe(12703691427)
    expect(a.oksEmployers).toBe(40799)
    // Boş satır (Allianz) → tüm alanlar null
    expect(m.get('Allianz Hayat ve Emeklilik A.Ş.').oksParticipants).toBeNull()
  })
  it('boş/yanıtsız → boş Map', () => {
    expect(parseEgmCompanyReport({}).size).toBe(0)
    expect(parseEgmOksReport(null).size).toBe(0)
  })
})

describe('parseEgmKeyValue / parseEgmContributions — ek şirket raporları', () => {
  it('parseEgmKeyValue — ACIKLAMA/DEGER (gönüllü fon)', () => {
    const m = parseEgmKeyValue({
      XmlData:
        '<ROW><ACIKLAMA>AgeSA Hayat ve Emeklilik A.Ş.</ACIKLAMA><DEGER>399986886590</DEGER></ROW>',
    })
    expect(m.get('AgeSA Hayat ve Emeklilik A.Ş.')).toBe(399986886590)
  })
  it('parseEgmContributions — yalnız "Katkı Payı" satırlarını toplar', () => {
    const m = parseEgmContributions({
      XmlData: `
        <ROW><SIRKET>X A.Ş.</SIRKET><ANA_TUR>Katkı Payı Tutarı (TL)</ANA_TUR><TUR>BAS_KP</TUR><DEGER>100</DEGER></ROW>
        <ROW><SIRKET>X A.Ş.</SIRKET><ANA_TUR>Katkı Payı Tutarı (TL)</ANA_TUR><TUR>DUZENLI_KP</TUR><DEGER>250</DEGER></ROW>
        <ROW><SIRKET>X A.Ş.</SIRKET><ANA_TUR>Dış Aktarım</ANA_TUR><TUR>DIS_AKTARIM_HAYAT</TUR><DEGER>999</DEGER></ROW>
      `,
    })
    expect(m.get('X A.Ş.')).toBe(350) // dış aktarım hariç
  })
})

describe('parseEgmFundMeta / parseEgmFundFigk — fon-bazlı EGM raporları', () => {
  it('parseEgmFundMeta — kod → kurucu/portföy/faiz/segment', () => {
    const m = parseEgmFundMeta({
      XmlData:
        '<ROW><SPKFONKOD>EAE</SPKFONKOD><KURUCU_UNVAN>AGESA</KURUCU_UNVAN><PORTFOY_TICARET_UNVAN>AK PORTFÖY</PORTFOY_TICARET_UNVAN><FAIZ>Faizli</FAIZ><FON_SEGMENT>Gönüllü BES</FON_SEGMENT></ROW>',
    })
    const e = m.get('EAE')
    expect(e.segment).toBe('Gönüllü BES')
    expect(e.faiz).toBe('Faizli')
    expect(e.founder).toBe('AGESA')
    expect(e.portfolioManager).toBe('AK PORTFÖY')
  })
  it('parseEgmFundFigk — kod → gider oranı', () => {
    const m = parseEgmFundFigk({
      XmlData: '<ROW><SPKFONKOD>EAE</SPKFONKOD><FIGK>2.74</FIGK></ROW>',
    })
    expect(m.get('EAE')).toBe(2.74)
  })
})

describe('parseEgmStats — EGM ana sayfası (çift-değer DOM)', () => {
  // EGM her değeri iki kez (masaüstü + mobil) ardışık basar — boşluklu + boşluksuz.
  const html = `<body>
    <p>(17 Haziran 2026)</p>
    <div>Gönüllü</div>
    <span>10,30 Milyon Kişi</span><span>10,30Milyon Kişi</span>
    <span>2,33 Trilyon TL</span><span>2,33 Trilyon TL</span>
    <div>Otomatik Katılım</div>
    <span>7,80 Milyon Kişi</span><span>7,80Milyon Kişi</span>
    <span>0,15 Trilyon TL</span><span>0,15 Trilyon TL</span>
    <div>Toplam</div>
    <span>18,10 Milyon Kişi</span><span>18,10Milyon Kişi</span>
    <span>2,48 Trilyon TL</span><span>2,48 Trilyon TL</span>
  </body>`
  it('ardışık tekrarı söker, 6 değeri doğru eşler', () => {
    const s = parseEgmStats(html)
    expect(s.asOf).toBe('2026-06-17')
    expect(s.voluntaryParticipants).toBe(10_300_000)
    expect(s.voluntaryAssets).toBe(2_330_000_000_000)
    expect(s.oksParticipants).toBe(7_800_000)
    expect(s.participants).toBe(18_100_000)
    expect(s.totalAssets).toBe(2_480_000_000_000)
  })
  it('boş/eksik HTML → null alanlar (uydurma yok)', () => {
    expect(parseEgmStats('').participants).toBeNull()
    expect(parseEgmStats('<body><p>(17 Haziran 2026)</p></body>').participants).toBeNull()
  })
})

describe('parseSeddkCompanies — emeklilik tablosu süzme', () => {
  const html = `<table>
    <tr><td>Allianz Hayat ve Emeklilik AŞ</td><td><a href="x">allianz.com.tr</a></td></tr>
    <tr><td>Anadolu Hayat Emeklilik AŞ</td><td><a href="x">anadoluhayat.com.tr</a></td></tr>
    <tr><td>Hayat Grubu Sigorta Branşı İle Emeklilik Branşında Faaliyet Gösteren Şirketler</td></tr>
    <tr><td>Demir Sağlık ve Hayat Sigorta AŞ</td></tr>
    <tr><td>garantibbvaemeklilik.com.tr</td></tr>
  </table>`
  it('yalnız ada "Emeklilik" geçen + AŞ ile biten şirketleri tutar', () => {
    const out = parseSeddkCompanies(html)
    expect(out.map((c) => c.name)).toEqual([
      'Allianz Hayat ve Emeklilik AŞ',
      'Anadolu Hayat Emeklilik AŞ',
    ])
  })
  it('açıklayıcı başlık / sigorta-only / alan adı elenir', () => {
    const names = parseSeddkCompanies(html).map((c) => c.name)
    expect(names).not.toContain('Demir Sağlık ve Hayat Sigorta AŞ')
    expect(names.some((n) => /Faaliyet Gösteren/.test(n))).toBe(false)
    expect(names.some((n) => /\.com/.test(n))).toBe(false)
  })
})
