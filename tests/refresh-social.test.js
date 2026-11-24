import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  parsePorcelainZ,
  foreignDirty,
  planOriginSync,
  entryMode,
  fetchFailureHint,
} from '../scripts/refresh-social.mjs'
import { EXIT_ANALYSIS_GATE, EXIT_GATE } from '../scripts/social-merge.mjs'

const DATA = 'src/data/social.generated.json'

describe('parsePorcelainZ / foreignDirty — veri dosyası istisnası (bulgu #25)', () => {
  it('veri dosyası TEK kirli dosyayken (" M yol") istisna çalışır — baştaki boşluk korunur', () => {
    const entries = parsePorcelainZ(` M ${DATA}\0`)
    expect(entries).toEqual([{ xy: ' M', path: DATA }])
    expect(foreignDirty(entries, DATA)).toEqual([])
  })
  it('başka kirli/izlenmeyen dosyalar yabancı sayılır; boşluklu yol ham kalır', () => {
    const out = ` M ${DATA}\0 M src/App.jsx\0?? src/yeni dosya.jsx\0`
    expect(foreignDirty(parsePorcelainZ(out), DATA).map((e) => e.path)).toEqual(['src/App.jsx', 'src/yeni dosya.jsx'])
  })
  it('yeniden adlandırmada iki taraf da denetlenir', () => {
    const toData = parsePorcelainZ(`R  ${DATA}\0src/other.json\0`)
    expect(toData).toEqual([{ xy: 'R ', path: DATA, orig: 'src/other.json' }])
    expect(foreignDirty(toData, DATA)).toHaveLength(1)
    expect(foreignDirty(parsePorcelainZ(`R  src/x.json\0${DATA}\0`), DATA)).toHaveLength(1)
  })
  it('allowed=null → veri dosyası dahil her kirli girdi yabancıdır (build öncesi/sonrası denetim)', () => {
    expect(foreignDirty(parsePorcelainZ(` M ${DATA}\0`), null)).toHaveLength(1)
    expect(foreignDirty(parsePorcelainZ(''), null)).toEqual([])
  })
})

describe('planOriginSync — origin ile senkron (bulgu #27)', () => {
  it('geride ve ileride değil → hızlı-ileri (prod eski yerel veriyle geri alınmaz)', () => {
    expect(planOriginSync({ ahead: 0, behind: 2, aheadFiles: [''], allowed: DATA })).toEqual({ action: 'ff' })
  })
  it('senkron → işlem yok; yalnız veri commit’i ileride → serbest (push eder)', () => {
    expect(planOriginSync({ ahead: 0, behind: 0, aheadFiles: [], allowed: DATA }).action).toBe('none')
    expect(planOriginSync({ ahead: 1, behind: 0, aheadFiles: [DATA, ''], allowed: DATA }).action).toBe('none')
  })
  it('itilmemiş KOD commit’i → dur (push/deploy onu yayınlamasın)', () => {
    const p = planOriginSync({ ahead: 1, behind: 0, aheadFiles: ['src/App.jsx', DATA], allowed: DATA })
    expect(p.action).toBe('block')
    expect(p.reason).toMatch(/src\/App\.jsx/)
  })
  it('ayrışmış dal + ileri commit’ler YALNIZ veri → rebase (eskiden her koşu kalıcı olarak dururdu; inceleme #4)', () => {
    expect(planOriginSync({ ahead: 1, behind: 1, aheadFiles: [DATA], allowed: DATA })).toEqual({ action: 'rebase' })
    expect(planOriginSync({ ahead: 3, behind: 2, aheadFiles: [DATA, ''], allowed: DATA }).action).toBe('rebase')
  })
  it('ayrışmış dal + KOD commit’i → yine dur (rebase kodu yayınlamaz)', () => {
    const p = planOriginSync({ ahead: 2, behind: 1, aheadFiles: [DATA, 'scripts/x.mjs'], allowed: DATA })
    expect(p.action).toBe('block')
    expect(p.reason).toMatch(/scripts\/x\.mjs/)
  })
})

describe('foreignDirty — veri dosyası istisnası yalnız DEĞİŞTİRİLMİŞ durumlar (inceleme #5)', () => {
  it.each(['UU', 'AA', 'DU', 'UD', 'AU', 'UA', 'DD'])('çakışmalı (%s) veri dosyası istisna DEĞİL → ön koşul durur', (xy) => {
    expect(foreignDirty(parsePorcelainZ(`${xy} ${DATA}\0`), DATA)).toHaveLength(1)
  })
  it('silinmiş / izlenmeyen veri dosyası da istisna değil', () => {
    expect(foreignDirty(parsePorcelainZ(` D ${DATA}\0`), DATA)).toHaveLength(1)
    expect(foreignDirty(parsePorcelainZ(`?? ${DATA}\0`), DATA)).toHaveLength(1)
  })
  it.each([' M', 'M ', 'MM'])('regresyon kilidi: değiştirilmiş (%s) veri dosyası hâlâ serbest', (xy) => {
    expect(foreignDirty(parsePorcelainZ(`${xy} ${DATA}\0`), DATA)).toEqual([])
  })
})

describe('entryMode — junction/symlink üzerinden zamanlanmış çağrı main()’i atlamaz (inceleme #3)', () => {
  const SELF = fileURLToPath(new URL('../scripts/refresh-social.mjs', import.meta.url))
  let tmp
  afterEach(() => {
    if (tmp) rmSync(tmp, { recursive: true, force: true })
    tmp = null
  })

  it('inceleyicinin girdisi: NTFS junction / dizin symlink’i üzerinden argv → run', () => {
    tmp = mkdtempSync(join(tmpdir(), 'kr-entry-'))
    const link = join(tmp, 'scripts-link')
    symlinkSync(dirname(SELF), link, 'junction')
    const viaLink = join(link, 'refresh-social.mjs')
    expect(resolve(viaLink)).not.toBe(SELF) // eski kıyas (realpath'siz) bunu kaçırıyordu
    expect(entryMode(viaLink, pathToFileURL(SELF).href)).toBe('run')
  })
  it('regresyon kilidi: doğrudan yol (ve win32 büyük/küçük harf farkı) → run', () => {
    expect(entryMode(SELF, pathToFileURL(SELF).href)).toBe('run')
    expect(entryMode(SELF.toUpperCase(), pathToFileURL(SELF).href, { realpath: (p) => p, platform: 'win32' })).toBe('run')
  })
  it('aynı adlı ama tanınmayan betik → unrecognized (sessiz no-op yerine YÜKSEK SESLE); test içe aktarması → import', () => {
    expect(entryMode('/baska/yer/refresh-social.mjs', pathToFileURL(SELF).href, { realpath: (p) => p })).toBe('unrecognized')
    expect(entryMode('/x/node_modules/vitest/vitest.mjs', pathToFileURL(SELF).href)).toBe('import')
    expect(entryMode(undefined, pathToFileURL(SELF).href)).toBe('import')
  })
})

describe('fetchFailureHint — doğru ipucu (inceleme #7)', () => {
  it('analiz kapısı çıkış kodu → LLM anahtarı/kredisi; IG oturumu DEĞİL', () => {
    const hint = fetchFailureHint(EXIT_ANALYSIS_GATE)
    expect(hint).toMatch(/OPENROUTER_API_KEY/)
    expect(hint).toMatch(/--allow-downgrade/)
    expect(hint).not.toMatch(/social:chrome/)
  })
  it('regresyon kilidi: diğer başarısızlıklar (oturum/çekim kapısı) → IG oturumu ipucu', () => {
    for (const code of [EXIT_GATE, 2, 137]) expect(fetchFailureHint(code)).toMatch(/social:chrome/)
  })
})
