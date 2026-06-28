import { Fragment, useMemo, useState } from 'react'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import { officialSector, companyStats } from '../../data/official.js'
import { fundsByInsurer, fundsTotals } from '../../data/funds.js'
import { allFunds } from '../../data/funds-table.js'
import {
  mergeCompanyRows,
  formatCountTR,
  formatTRYCompact,
  formatPercentTR,
  formatPercentSigned,
} from '../../lib/official.js'
import './datatable.css'

const fc = formatCountTR
const ftc = formatTRYCompact
const fp = (v) => formatPercentTR(v)
const fps = formatPercentSigned
const TXT = (v) => (v == null || v === '' ? '—' : String(v))

/* `priority: true` → mobilde (≤600px) görünür kalan çekirdek kolonlar; gerisi
 * satır-içi açılır detayda gösterilir. CSV her zaman TÜM kolonları dışa aktarır. */
const COMPANY_COLS = [
  { key: 'short', label: 'Şirket', sticky: true, priority: true, csv: (v, r) => r.name },
  { key: 'participants', label: 'Katılımcı', numeric: true, priority: true, fmt: fc },
  { key: 'retirees', label: 'Emekli', numeric: true, fmt: fc },
  { key: 'contracts', label: 'Sözleşme', numeric: true, fmt: fc },
  { key: 'voluntaryFund', label: 'Gönüllü BES fonu', numeric: true, fmt: ftc },
  { key: 'contributions', label: 'Katkı payı', numeric: true, fmt: ftc },
  { key: 'stateContribution', label: 'Devlet katkısı', numeric: true, fmt: ftc },
  { key: 'oksParticipants', label: 'OKS çalışan', numeric: true, fmt: fc },
  { key: 'oksCertificates', label: 'OKS sertifika', numeric: true, fmt: fc },
  { key: 'oksEmployers', label: 'OKS işveren', numeric: true, fmt: fc },
  { key: 'oksFund', label: 'OKS fonu', numeric: true, fmt: ftc },
  { key: 'oksStateFund', label: 'OKS devlet katkısı', numeric: true, fmt: ftc },
  { key: 'fundSize', label: 'Toplam fon (TEFAS)', numeric: true, priority: true, fmt: ftc },
  { key: 'fundCount', label: 'Fon', numeric: true, fmt: fc },
  { key: 'share', label: 'Sektör payı', numeric: true, priority: true, fmt: fp },
  { key: 'bestR1y', label: 'En iyi 1Y', numeric: true, fmt: fps },
]

const FUND_COLS = [
  { key: 'code', label: 'Kod', sticky: true, priority: true },
  { key: 'name', label: 'Fon adı', wide: true, priority: true },
  { key: 'insurer', label: 'Şirket', priority: true },
  { key: 'segment', label: 'Segment' },
  { key: 'faiz', label: 'Faiz' },
  { key: 'category', label: 'Kategori' },
  { key: 'risk', label: 'Risk', numeric: true },
  { key: 'fundSize', label: 'Büyüklük', numeric: true, fmt: ftc },
  { key: 'investors', label: 'Yatırımcı', numeric: true, fmt: fc },
  { key: 'expenseRatio', label: 'Gider %', numeric: true, fmt: fp },
  { key: 'r1a', label: '1A', numeric: true, fmt: fps },
  { key: 'r3a', label: '3A', numeric: true, fmt: fps },
  { key: 'r6a', label: '6A', numeric: true, fmt: fps },
  { key: 'ytd', label: 'Yılbaşı', numeric: true, fmt: fps },
  { key: 'r1y', label: '1Y', numeric: true, priority: true, fmt: fps },
  { key: 'r3y', label: '3Y', numeric: true, fmt: fps },
  { key: 'r5y', label: '5Y', numeric: true, fmt: fps },
  { key: 'founder', label: 'Kurucu', wide: true },
  { key: 'portfolioManager', label: 'Portföy yön.', wide: true },
]

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`
}
function buildCsv(columns, rows) {
  const head = columns.map((c) => csvCell(c.label)).join(',')
  const body = rows
    .map((r) =>
      columns.map((c) => csvCell(c.csv ? c.csv(r[c.key], r) : r[c.key])).join(','),
    )
    .join('\n')
  return `${head}\n${body}`
}
function downloadCsv(filename, columns, rows) {
  if (typeof document === 'undefined') return
  // BOM → Excel'de Türkçe karakterler bozulmaz.
  const blob = new Blob(['﻿' + buildCsv(columns, rows)], {
    type: 'text/csv;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/**
 * Sıralanabilir, sticky-başlıklı genel tablo. numeric kolonlar sayısal sıralanır.
 * Mobilde (≤600px, CSS) yalnız `priority` kolonlar gösterilir; gerisi satır başına
 * "+N alan" düğmesiyle açılan detay satırında (etiket: değer) listelenir. Bir
 * tabloda hiç `priority` yoksa (ör. Sektör) tüm kolonlar mobilde de gösterilir.
 */
function SortableTable({ columns, rows, initialSort }) {
  const [sort, setSort] = useState(initialSort || null)
  const [expanded, setExpanded] = useState(() => new Set())
  const sorted = useMemo(() => {
    if (!sort?.key) return rows
    const col = columns.find((c) => c.key === sort.key)
    const dir = sort.dir === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => {
      if (col?.numeric) {
        const an = Number(a[sort.key])
        const bn = Number(b[sort.key])
        const av = Number.isFinite(an) ? an : -Infinity
        const bv = Number.isFinite(bn) ? bn : -Infinity
        return (av - bv) * dir
      }
      return String(a[sort.key] ?? '').localeCompare(String(b[sort.key] ?? ''), 'tr') * dir
    })
  }, [rows, sort, columns])

  const toggle = (key) =>
    setSort((s) =>
      s?.key === key ? { key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' },
    )

  // Öncelik şeması: en az bir kolon `priority` ise mobilde diğerleri gizlenir.
  const hasScheme = columns.some((c) => c.priority)
  const isPriority = (c) => !hasScheme || c.priority
  const secondaryCols = columns.filter((c) => hasScheme && !c.priority)
  const hasSecondary = secondaryCols.length > 0
  const colSpanAll = columns.length + (hasSecondary ? 1 : 0)
  const toggleRow = (key) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const cellVal = (c, r) => (c.fmt ? c.fmt(r[c.key], r) : TXT(r[c.key]))

  return (
    <div className="dtable__scroll" tabIndex={0}>
      <table className="dtable">
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                data-sticky={c.sticky || undefined}
                data-num={c.numeric || undefined}
                data-priority={isPriority(c) ? '1' : undefined}
                aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
              >
                <button type="button" className="dtable__sort" onClick={() => toggle(c.key)}>
                  {c.label}
                  <span className="dtable__arrow" aria-hidden="true">
                    {sort?.key === c.key ? (sort.dir === 'desc' ? '↓' : '↑') : ''}
                  </span>
                </button>
              </th>
            ))}
            {hasSecondary && <th className="dtable__exp-h" aria-label="Detay" />}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const open = expanded.has(r._key)
            return (
              <Fragment key={r._key}>
                <tr>
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      data-sticky={c.sticky || undefined}
                      data-num={c.numeric || undefined}
                      data-priority={isPriority(c) ? '1' : undefined}
                      className={[c.numeric ? 'tabular' : '', c.wide ? 'dtable__wide' : '']
                        .filter(Boolean)
                        .join(' ')}
                      title={c.wide ? String(r[c.key] ?? '') : undefined}
                    >
                      {cellVal(c, r)}
                    </td>
                  ))}
                  {hasSecondary && (
                    <td className="dtable__exp">
                      <button
                        type="button"
                        className="dtable__exp-btn"
                        aria-expanded={open}
                        aria-label={`${secondaryCols.length} alan daha`}
                        onClick={() => toggleRow(r._key)}
                      >
                        {open ? '−' : `+${secondaryCols.length}`}
                      </button>
                    </td>
                  )}
                </tr>
                {hasSecondary && (
                  <tr className="dtable__detail" data-open={open ? '1' : undefined}>
                    <td colSpan={colSpanAll}>
                      <dl className="dtable__dl">
                        {secondaryCols.map((c) => (
                          <Fragment key={c.key}>
                            <dt>{c.label}</dt>
                            <dd className={c.numeric ? 'tabular' : undefined}>{cellVal(c, r)}</dd>
                          </Fragment>
                        ))}
                      </dl>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const TABS = [
  { id: 'company', label: 'Şirketler' },
  { id: 'fund', label: 'Fonlar' },
  { id: 'sector', label: 'Sektör' },
]

/**
 * "Tüm resmî veri" tablosu — EGM şirket-bazlı (katılımcı/emekli/sözleşme/devlet
 * katkısı/OKS) + TEFAS fon büyüklüğü/getiri + her fon (399) tüm dönem getirileri.
 * Lazy yüklenir; sıralanabilir, aranabilir, CSV indirilebilir. Tüm sayılar tr-TR.
 */
export default function DataTable() {
  const [tab, setTab] = useState('company')
  const [q, setQ] = useState('')
  const shortBySlug = useMemo(
    () => new Map(TRACKED_INSURERS.map((i) => [i.slug, i.short])),
    [],
  )

  const companyRows = useMemo(
    () =>
      mergeCompanyRows(
        companyStats,
        fundsByInsurer,
        TRACKED_INSURERS,
        fundsTotals?.fundSize ?? null,
      ).map((r) => ({ ...r, _key: r.slug })),
    [],
  )

  const fundRows = useMemo(
    () =>
      allFunds.map((f) => ({
        ...f,
        insurer: f.slug ? shortBySlug.get(f.slug) || f.slug : '—',
        _key: f.code,
      })),
    [shortBySlug],
  )
  const filteredFunds = useMemo(() => {
    const s = q.trim().toLocaleLowerCase('tr')
    if (!s) return fundRows
    return fundRows.filter((f) =>
      `${f.code} ${f.name} ${f.insurer}`.toLocaleLowerCase('tr').includes(s),
    )
  }, [fundRows, q])

  const sectorRows = useMemo(() => {
    const s = officialSector || {}
    const t = fundsTotals || {}
    const defs = [
      ['Toplam katılımcı (BES + OKS)', s.participants, fc],
      ['Gönüllü BES katılımcı', s.voluntaryParticipants, fc],
      ['Otomatik Katılım (OKS) katılımcı', s.oksParticipants, fc],
      ['Toplam fon büyüklüğü', s.totalAssets, ftc],
      ['Gönüllü BES fon büyüklüğü', s.voluntaryAssets, ftc],
      ['OKS fon büyüklüğü', s.oksAssets, ftc],
      ['TEFAS toplam emeklilik fonu büyüklüğü', t.fundSize, ftc],
      ['TEFAS toplam fon yatırımcı (fon-bazlı)', t.investors, fc],
    ]
    return defs
      .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
      .map(([label, v, f], i) => ({ _key: `s${i}`, label, value: f(v), raw: v }))
  }, [])

  const SECTOR_COLS = [
    { key: 'label', label: 'Gösterge', sticky: true },
    { key: 'value', label: 'Değer', numeric: false, csv: (v, r) => r.raw },
  ]

  const exportCurrent = () => {
    if (tab === 'company') downloadCsv('resmi-sirket-verisi.csv', COMPANY_COLS, companyRows)
    else if (tab === 'fund') downloadCsv('resmi-fon-verisi.csv', FUND_COLS, filteredFunds)
    else downloadCsv('resmi-sektor-verisi.csv', SECTOR_COLS, sectorRows)
  }

  return (
    <div className="dtable-wrap">
      <div className="dtable-wrap__bar">
        <div className="dtable-wrap__tabs" role="tablist" aria-label="Veri kümesi">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className="dtable-wrap__tab"
              onClick={() => setTab(t.id)}
            >
              {t.label}
              <span className="dtable-wrap__tab-n tabular" aria-hidden="true">
                {t.id === 'company'
                  ? companyRows.length
                  : t.id === 'fund'
                    ? fundRows.length
                    : sectorRows.length}
              </span>
            </button>
          ))}
        </div>
        <div className="dtable-wrap__actions">
          {tab === 'fund' && (
            <input
              type="search"
              className="dtable-wrap__search"
              placeholder="Fon ara (kod / ad / şirket)"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Fon ara"
            />
          )}
          <span className="dtable-wrap__count mono">
            {tab === 'company'
              ? `${companyRows.length} şirket`
              : tab === 'fund'
                ? `${filteredFunds.length} / ${fundRows.length} fon`
                : `${sectorRows.length} gösterge`}
          </span>
          <button type="button" className="dtable-wrap__csv" onClick={exportCurrent}>
            CSV indir
          </button>
        </div>
      </div>

      {tab === 'company' && (
        <SortableTable columns={COMPANY_COLS} rows={companyRows} initialSort={{ key: 'participants', dir: 'desc' }} />
      )}
      {tab === 'fund' && (
        <SortableTable columns={FUND_COLS} rows={filteredFunds} initialSort={{ key: 'fundSize', dir: 'desc' }} />
      )}
      {tab === 'sector' && <SortableTable columns={SECTOR_COLS} rows={sectorRows} />}

      <p className="dtable-wrap__note mono">
        Kaynak: EGM (şirket-bazlı katılımcı/OKS/emekli) · TEFAS — Takasbank (fon
        büyüklüğü/getiri). Bilgilendirme amaçlıdır, yatırım tavsiyesi değildir.
      </p>
    </div>
  )
}
