import { useMemo, useState } from 'react'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import { officialSector, companyStats } from '../../data/official.js'
import { fundsByInsurer, fundsTotals } from '../../data/funds.js'
import { allFunds, allFundsAsOf } from '../../data/funds-table.js'
import {
  carriedInfo,
  mergeCompanyRows,
  oldestCarriedFrom,
  formatCountTR,
  formatTRYCompact,
  formatPercentTR,
  formatPercentSigned,
  formatShareTR,
} from '../../lib/official.js'
import { foldForSearch, formatDate } from '../../lib/campaigns.js'
import { buildCsv } from '../../lib/csv.js'
import SortableTable from './SortableTable.jsx'
import './datatable.css'

const fc = formatCountTR
const ftc = formatTRYCompact
const fp = (v) => formatPercentTR(v)
const fps = formatPercentSigned
// Pay sütunları: sıfır olmayan küçük pay "%0" değil "<%0,1" (formatShareTR).
const fsh = formatShareTR

/** Taşınabilen TEFAS alan grupları → CSV'de okunur ad. */
const CARRY_GROUPS = [
  ['r1y', 'getiri'],
  ['investors', 'yatırımcı'],
  ['fundSize', 'büyüklük'],
]

/** CSV: hangi alan(lar) hangi günden taşındı ("getiri, yatırımcı: 2026-07-06"). */
function carriedCsv(row) {
  const parts = CARRY_GROUPS.map(([field, name]) => {
    const info = carriedInfo(row, field)
    return info ? `${name}: ${info.from ?? 'önceki gün'}` : null
  }).filter(Boolean)
  return parts.join('; ')
}

/* `priority: true` → mobilde (≤600px) görünür kalan çekirdek kolonlar; gerisi
 * satır-içi açılır detayda gösterilir. CSV her zaman TÜM kolonları dışa aktarır.
 * "Fon büyüklüğü / Sektör payı" = EGM gönüllü BES (ekrandaki kırılım ve rapor ile
 * aynı ölçü); TEFAS fon toplamı (OKS dâhil) ve payı AYRI etiketle durur.
 * `shortLabel`: dar ekran başlığında görünen kısım — tam etiketin ALT DİZESİ olmalı
 * (erişilebilir ad tam etiket kalır, görünen metin onun içinde → WCAG 2.5.3). */
const COMPANY_COLS = [
  { key: 'short', label: 'Şirket', sticky: true, priority: true, csv: (v, r) => r.name },
  { key: 'participants', label: 'Katılımcı', numeric: true, priority: true, fmt: fc },
  { key: 'retirees', label: 'Emekli', numeric: true, fmt: fc },
  { key: 'contracts', label: 'Sözleşme', numeric: true, fmt: fc },
  {
    key: 'voluntaryFund',
    label: 'Gönüllü BES fonu (EGM)',
    shortLabel: 'BES fonu (EGM)',
    numeric: true,
    priority: true,
    fmt: ftc,
  },
  {
    key: 'voluntaryShare',
    label: 'Sektör payı (EGM)',
    shortLabel: 'payı (EGM)',
    numeric: true,
    priority: true,
    fmt: fsh,
  },
  { key: 'contributions', label: 'Katkı payı', numeric: true, fmt: ftc },
  { key: 'stateContribution', label: 'Devlet katkısı', numeric: true, fmt: ftc },
  { key: 'oksParticipants', label: 'OKS çalışan', numeric: true, fmt: fc },
  { key: 'oksCertificates', label: 'OKS sertifika', numeric: true, fmt: fc },
  { key: 'oksEmployers', label: 'OKS işveren', numeric: true, fmt: fc },
  { key: 'oksFund', label: 'OKS fonu', numeric: true, fmt: ftc },
  { key: 'oksStateFund', label: 'OKS devlet katkısı', numeric: true, fmt: ftc },
  { key: 'fundSize', label: 'TEFAS fon toplamı', numeric: true, fmt: ftc },
  { key: 'fundCount', label: 'Fon', numeric: true, fmt: fc },
  { key: 'share', label: 'TEFAS payı', numeric: true, fmt: fsh },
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
  // `carried`: değer önceki TEFAS yayınından taşındıysa hücre "*" ile işaretlenir.
  { key: 'fundSize', label: 'Büyüklük', numeric: true, carried: true, fmt: ftc },
  { key: 'investors', label: 'Yatırımcı', numeric: true, carried: true, fmt: fc },
  { key: 'expenseRatio', label: 'Gider %', numeric: true, fmt: fp },
  { key: 'r1a', label: '1A', numeric: true, carried: true, fmt: fps },
  { key: 'r3a', label: '3A', numeric: true, carried: true, fmt: fps },
  { key: 'r6a', label: '6A', numeric: true, carried: true, fmt: fps },
  { key: 'ytd', label: 'Yılbaşı', numeric: true, carried: true, fmt: fps },
  { key: 'r1y', label: '1Y', numeric: true, priority: true, carried: true, fmt: fps },
  { key: 'r3y', label: '3Y', numeric: true, carried: true, fmt: fps },
  { key: 'r5y', label: '5Y', numeric: true, carried: true, fmt: fps },
  { key: 'founder', label: 'Kurucu', wide: true },
  { key: 'portfolioManager', label: 'Portföy yön.', wide: true },
  { key: 'carriedNote', label: 'Önceki günden taşınan', csvOnly: true, csv: (v, r) => carriedCsv(r) },
]

/** Fon tablosunda taşınan herhangi bir alanın en eski kaynak günü (not için). */
const OLDEST_CARRIED = CARRY_GROUPS.map(([field]) => oldestCarriedFrom(allFunds, field))
  .filter(Boolean)
  .sort()[0] ?? null

const SECTOR_COLS = [
  { key: 'label', label: 'Gösterge', sticky: true },
  { key: 'value', label: 'Değer', numeric: false, csv: (v, r) => r.raw },
]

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

const TABS = [
  { id: 'company', label: 'Şirketler' },
  { id: 'fund', label: 'Fonlar' },
  { id: 'sector', label: 'Sektör' },
]

const SECTOR_DEFS = [
  ['Toplam katılımcı (BES + OKS)', 'participants', fc],
  ['Gönüllü BES katılımcı', 'voluntaryParticipants', fc],
  ['Otomatik Katılım (OKS) katılımcı', 'oksParticipants', fc],
  ['Toplam fon büyüklüğü', 'totalAssets', ftc],
  ['Gönüllü BES fon büyüklüğü', 'voluntaryAssets', ftc],
  ['OKS fon büyüklüğü', 'oksAssets', ftc],
]

/** Üç tablo kümesinin satırları (statik veri → bir kez kurulur) + fon araması. */
function useTableRows(query) {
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
  const fundRows = useMemo(() => {
    const shortBySlug = new Map(TRACKED_INSURERS.map((i) => [i.slug, i.short]))
    return allFunds.map((f) => ({
      ...f,
      insurer: f.slug ? shortBySlug.get(f.slug) || f.slug : '—',
      _key: f.code,
    }))
  }, [])
  // Türkçe/aksan katlamalı arama: "turkiye", "TURKIYE", "Türkiye" aynı sonucu verir.
  const filteredFunds = useMemo(() => {
    const s = foldForSearch(query).trim()
    if (!s) return fundRows
    return fundRows.filter((f) => foldForSearch(`${f.code} ${f.name} ${f.insurer}`).includes(s))
  }, [fundRows, query])
  const sectorRows = useMemo(() => {
    const s = officialSector || {}
    const t = fundsTotals || {}
    const defs = [
      ...SECTOR_DEFS.map(([label, key, f]) => [label, s[key], f]),
      ['TEFAS toplam emeklilik fonu büyüklüğü', t.fundSize, ftc],
      ['TEFAS toplam fon yatırımcı (fon-bazlı)', t.investors, fc],
    ]
    return defs
      .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
      .map(([label, v, f], i) => ({ _key: `s${i}`, label, value: f(v), raw: v }))
  }, [])
  return { companyRows, fundRows, filteredFunds, sectorRows }
}

/** Kaynak + tarih notu; fon sekmesinde taşınan değer açıklaması. */
function TableNotes({ tab }) {
  return (
    <>
      <p className="dtable-wrap__note mono">
        Kaynak: EGM (şirket-bazlı katılımcı/OKS/emekli, gönüllü BES fonu ve sektör
        payı) · TEFAS — Takasbank
        {allFundsAsOf && (
          <>
            {' '}
            (<time dateTime={allFundsAsOf}>{formatDate(allFundsAsOf)}</time> itibarıyla)
          </>
        )}{' '}
        (fon büyüklüğü/getiri, şirket başına TEFAS fon toplamı). Bilgilendirme
        amaçlıdır, yatırım tavsiyesi değildir.
      </p>
      {tab === 'fund' && OLDEST_CARRIED && (
        <p className="dtable-wrap__note mono">
          <span className="dtable__carried" aria-hidden="true">
            *
          </span>{' '}
          İşaretli değerler, TEFAS’ın yayın gününde boş döndürdüğü alanlar için
          önceki yayından taşındı (en eski:{' '}
          <time dateTime={OLDEST_CARRIED}>{formatDate(OLDEST_CARRIED)}</time>).
        </p>
      )}
    </>
  )
}

/**
 * "Tüm resmî veri" tablosu — EGM şirket-bazlı (katılımcı/emekli/sözleşme/devlet
 * katkısı/OKS/gönüllü BES fonu) + TEFAS fon büyüklüğü/getiri + her fon (399) tüm
 * dönem getirileri. Lazy yüklenir; sıralanabilir, aranabilir, CSV indirilebilir
 * (TR Excel biçimi). Tüm sayılar tr-TR.
 */
export default function DataTable() {
  const [tab, setTab] = useState('company')
  const [q, setQ] = useState('')
  const { companyRows, fundRows, filteredFunds, sectorRows } = useTableRows(q)
  const counts = { company: companyRows.length, fund: fundRows.length, sector: sectorRows.length }

  const exportCurrent = () => {
    if (tab === 'company') downloadCsv('resmi-sirket-verisi.csv', COMPANY_COLS, companyRows)
    else if (tab === 'fund') downloadCsv('resmi-fon-verisi.csv', FUND_COLS, filteredFunds)
    else downloadCsv('resmi-sektor-verisi.csv', SECTOR_COLS, sectorRows)
  }

  return (
    <div className="dtable-wrap">
      <div className="dtable-wrap__bar">
        {/* Segment düğme grubu (aria-pressed) — tam ARIA tabs deseni yerine:
            tek görünür tablo + düz Tab sırası, ok tuşu sözleşmesi gerekmez. */}
        <div className="dtable-wrap__tabs" role="group" aria-label="Veri kümesi">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              className="dtable-wrap__tab"
              onClick={() => setTab(t.id)}
            >
              {t.label}
              <span className="dtable-wrap__tab-n tabular" aria-hidden="true">
                {counts[t.id]}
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
          {/* role=status: arama sonucu sayısı ekran okuyucuya da duyurulur. */}
          <span className="dtable-wrap__count mono" role="status">
            {tab === 'company'
              ? `${counts.company} şirket`
              : tab === 'fund'
                ? `${filteredFunds.length} / ${counts.fund} fon`
                : `${counts.sector} gösterge`}
          </span>
          <button type="button" className="dtable-wrap__csv" onClick={exportCurrent}>
            CSV indir
          </button>
        </div>
      </div>

      {tab === 'company' && (
        <SortableTable
          columns={COMPANY_COLS}
          rows={companyRows}
          initialSort={{ key: 'participants', dir: 'desc' }}
          label="Şirket bazlı resmî veri tablosu"
        />
      )}
      {tab === 'fund' && (
        <SortableTable
          columns={FUND_COLS}
          rows={filteredFunds}
          initialSort={{ key: 'fundSize', dir: 'desc' }}
          label="Emeklilik fonları tablosu"
          emptyText={q.trim() ? `“${q.trim()}” ile eşleşen fon yok.` : 'Fon verisi yok.'}
        />
      )}
      {tab === 'sector' && (
        <SortableTable columns={SECTOR_COLS} rows={sectorRows} label="Sektör göstergeleri tablosu" />
      )}

      <TableNotes tab={tab} />
    </div>
  )
}
