import { Fragment, useId, useMemo, useState } from 'react'
import { carriedInfo } from '../../lib/official.js'
import { formatDate } from '../../lib/campaigns.js'
import { onScrollBoxFocus } from './table-focus.js'

const TXT = (v) => (v == null || v === '' ? '—' : String(v))

/** Satırı tanıtan "baş" kolon: ilk sticky kolon (şirket kısa adı / fon kodu). */
function leadKeyOf(columns) {
  return (columns.find((c) => c.sticky) ?? columns[0])?.key
}

/**
 * Başlık etiketini mobil kısa biçim için parçalara böler. `shortLabel` tam
 * etiketin (TR büyük/küçük harf duyarsız) bir alt dizesiyse: kısa kısım her
 * ekranda görünür, kalanı (`drop`) yalnız dar ekranda görsel olarak gizlenir —
 * erişilebilir ad her zaman TAM etikettir ve görünen metin onun içinde kalır
 * (WCAG 2.5.3 "Label in Name"). Alt dize değilse null (çağıran yedeğe düşer).
 */
function splitLabel(label, shortLabel) {
  const at = label.toLocaleLowerCase('tr').indexOf(shortLabel.toLocaleLowerCase('tr'))
  if (at < 0) return null
  const end = at + shortLabel.length
  return [
    { text: label.slice(0, at), drop: true },
    { text: label.slice(at, end), drop: false },
    { text: label.slice(end), drop: true },
  ].filter((p) => p.text)
}

function HeaderLabel({ column }) {
  const { label, shortLabel } = column
  const parts = shortLabel ? splitLabel(label, shortLabel) : null
  if (!shortLabel) return <span className="dtable__lbl">{label}</span>
  if (!parts) {
    // Yedek: kısa metin yalnız görsel (aria-hidden); ekran okuyucu tam adı okur.
    return (
      <span className="dtable__lbl">
        <span className="dtable__lbl-full">{label}</span>
        <span className="dtable__lbl-short" aria-hidden="true">
          {shortLabel}
        </span>
      </span>
    )
  }
  return (
    <span className="dtable__lbl">
      {parts.map((p, i) =>
        p.drop ? (
          <span key={i} className="dtable__lbl-drop">
            {p.text}
          </span>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </span>
  )
}

/**
 * Hücre içeriği. `carried` kolonlarda değer önceki bir TEFAS yayınından taşındıysa
 * görünür "*" işareti + ekran okuyucu için açık metin (güncel tarihin altında
 * işaretsiz eski değer gösterilmez).
 */
function CellValue({ column, row }) {
  const value = column.fmt ? column.fmt(row[column.key], row) : TXT(row[column.key])
  const carried = column.carried ? carriedInfo(row, column.key) : null
  if (!carried) return value
  const when = carried.from ? `${formatDate(carried.from)} verisi` : 'önceki gün verisi'
  return (
    <>
      {value}
      <span className="dtable__carried" aria-hidden="true" title={when}>
        *
      </span>
      <span className="visually-hidden"> ({when})</span>
    </>
  )
}

function SortHeader({ column, sort, onToggle, isPriority }) {
  const active = sort?.key === column.key
  return (
    <th
      data-sticky={column.sticky || undefined}
      data-num={column.numeric || undefined}
      data-priority={isPriority ? '1' : undefined}
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button type="button" className="dtable__sort" onClick={() => onToggle(column.key)}>
        <HeaderLabel column={column} />
        <span className="dtable__arrow" aria-hidden="true">
          {active ? (sort.dir === 'desc' ? '↓' : '↑') : ''}
        </span>
      </button>
    </th>
  )
}

/**
 * Mobil detay açıcısı — baş (sticky) hücrenin İÇİNDE durur, böylece dar ekranda
 * yatay kaydırma gerekmeden hep görünür. Ad satırı tanıtır (ekran okuyucu düğme
 * listesinde 14 eş "13 alan daha" yerine "AgeSA — 13 alan daha").
 */
function ExpandButton({ name, count, open, controls, onToggle }) {
  return (
    <button
      type="button"
      className="dtable__exp-btn"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={`${name} — ${count} alan daha`}
      onClick={onToggle}
    >
      {open ? '−' : `+${count}`}
    </button>
  )
}

/** Açılır detay: kaydırma kutusunun görünür genişliğine yapışık etiket/değer listesi. */
function DetailList({ row, secondaryCols }) {
  return (
    <dl className="dtable__dl">
      {secondaryCols.map((c) => (
        <div key={c.key} className="dtable__pair">
          <dt>{c.label}</dt>
          <dd className={c.numeric ? 'tabular' : undefined}>
            <CellValue column={c} row={row} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

function cellClass(c) {
  return [c.numeric ? 'tabular' : '', c.wide ? 'dtable__wide' : ''].filter(Boolean).join(' ')
}

/** Veri satırı + (mobilde) açılır detay satırı. */
function BodyRow({ row, columns, secondaryCols, isPriority, open, onToggle }) {
  const detailId = useId()
  const hasSecondary = secondaryCols.length > 0
  const leadKey = leadKeyOf(columns)
  return (
    <>
      <tr>
        {columns.map((c) => (
          <td
            key={c.key}
            data-sticky={c.sticky || undefined}
            data-num={c.numeric || undefined}
            data-priority={isPriority(c) ? '1' : undefined}
            className={cellClass(c) || undefined}
            title={c.wide ? String(row[c.key] ?? '') : undefined}
          >
            {hasSecondary && c.key === leadKey ? (
              <span className="dtable__lead">
                <span className="dtable__lead-txt">
                  <CellValue column={c} row={row} />
                </span>
                <ExpandButton
                  name={TXT(row[leadKey])}
                  count={secondaryCols.length}
                  open={open}
                  controls={detailId}
                  onToggle={() => onToggle(row._key)}
                />
              </span>
            ) : (
              <CellValue column={c} row={row} />
            )}
          </td>
        ))}
      </tr>
      {hasSecondary && (
        // Satır hep DOM'da (aria-controls hedefi); içerik yalnız açıkken çizilir —
        // 399 fonluk sekmede ~14 bin gizli düğümü önler.
        <tr id={detailId} className="dtable__detail" data-open={open ? '1' : undefined}>
          {open && (
            <td colSpan={columns.length}>
              <DetailList row={row} secondaryCols={secondaryCols} />
            </td>
          )}
        </tr>
      )}
    </>
  )
}

/** İlk tıklamanın yönü: sayılar büyükten küçüğe (en büyük üstte), metin A→Z (Türkçe
 *  harmanlama) — eskiden metin de azalan başlıyordu ("Şirket" → Zurich ilk). */
function firstSortDir(column) {
  return column?.numeric ? 'desc' : 'asc'
}

function useSortedRows(rows, columns, initialSort) {
  const [sort, setSort] = useState(initialSort || null)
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
      s?.key === key
        ? { key, dir: s.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: firstSortDir(columns.find((c) => c.key === key)) },
    )
  return [sorted, sort, toggle]
}

function useExpandedRows() {
  const [expanded, setExpanded] = useState(() => new Set())
  const toggleRow = (key) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  return [expanded, toggleRow]
}

/**
 * Sıralanabilir, sticky-başlıklı genel tablo. numeric kolonlar sayısal sıralanır.
 * Mobilde (≤600px, CSS) yalnız `priority` kolonlar gösterilir; gerisi satır başına
 * baş (sticky) hücredeki "+N" düğmesiyle açılan detay satırında (etiket: değer)
 * listelenir. Bir tabloda hiç `priority` yoksa (ör. Sektör) tüm kolonlar mobilde
 * de gösterilir. `shortLabel` (tam etiketin alt dizesi) dar ekranda başlıkta
 * yalnız o kısmı gösterir. `csvOnly` kolonlar tabloda çizilmez (yalnız CSV).
 * Satır yoksa başlık altında `emptyText` satırı gösterilir.
 */
export default function SortableTable({ columns: allColumns, rows, initialSort, label, emptyText }) {
  const columns = useMemo(() => allColumns.filter((c) => !c.csvOnly), [allColumns])
  const [sorted, sort, toggle] = useSortedRows(rows, columns, initialSort)
  const [expanded, toggleRow] = useExpandedRows()

  // Öncelik şeması: en az bir kolon `priority` ise mobilde diğerleri gizlenir.
  const hasScheme = columns.some((c) => c.priority)
  const isPriority = (c) => !hasScheme || c.priority
  const secondaryCols = columns.filter((c) => hasScheme && !c.priority)

  return (
    // Kaydırılabilir bölge klavyeyle odaklanır (tabIndex) → adı olmalı (region).
    // data-lenis-prevent: Lenis yumuşak kaydırması tablonun kendi tekerini yutmasın.
    <div
      className="dtable__scroll"
      tabIndex={0}
      role="region"
      aria-label={label}
      data-lenis-prevent=""
      onFocus={onScrollBoxFocus}
    >
      <table className="dtable">
        <thead>
          <tr>
            {columns.map((c) => (
              <SortHeader
                key={c.key}
                column={c}
                sort={sort}
                onToggle={toggle}
                isPriority={isPriority(c)}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 && emptyText && (
            <tr>
              {/* data-priority: mobil kolon gizleme kuralından muaf */}
              <td className="dtable__empty" colSpan={columns.length} data-priority="1">
                {emptyText}
              </td>
            </tr>
          )}
          {sorted.map((r) => (
            <BodyRow
              key={r._key}
              row={r}
              columns={columns}
              secondaryCols={secondaryCols}
              isPriority={isPriority}
              open={expanded.has(r._key)}
              onToggle={toggleRow}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
