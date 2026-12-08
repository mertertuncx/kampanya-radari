import { useMemo } from 'react'
import { TRACKED_INSURERS } from '../data/insurers.js'
import { CATEGORY_LABELS, daysLeft, formatDate, formatTRY } from '../lib/campaigns.js'
import { ENDING_SOON_DAYS } from '../lib/card-status.js'
import { canCountRecentStarts, topRewardLabel } from '../lib/live-model.js'
import {
  finalCallCampaigns,
  findTopRewardCampaign,
  newestCampaigns,
} from '../lib/front-page.js'
import { safeHttpUrl } from '../lib/safe-url.js'
import Pictogram from './Pictogram.jsx'
import SplitFlap from './SplitFlap.jsx'
import './Masthead.css'

const BOARD_LIMIT = 4
/** When nothing is in its final call, the newest list takes the whole board. */
const BOARD_LIMIT_SOLO = 7
/** Split-flap stagger: one board row every ROW_STEP_MS; the second block waits BOARD_OFFSET_MS more. */
const ROW_STEP_MS = 90
const BOARD_OFFSET_MS = 180
const shortDate = (iso) => formatDate(iso).replace(/\s\d{4}$/, '')

/**
 * The concourse readout: one sentence of real counts under the title. Category
 * counts are NOT repeated here — they live on the yellow filter sign, where
 * they are also the routes (a separate stat row would be the hero-metric template).
 */
function readout(stats, freshness) {
  const parts = [
    `${stats.companies} şirketten ${stats.active} canlı kampanya`,
    `${TRACKED_INSURERS.length} şirket izleniyor`,
  ]
  if (canCountRecentStarts(freshness) && stats.startedThisMonth > 0) parts.push(`bu ay ${stats.startedThisMonth} yeni başladı`)
  else if (stats.endingSoon) parts.push(`${stats.endingSoon} tanesi ${ENDING_SOON_DAYS} gün içinde bitiyor`)
  return parts.join(' · ')
}

/**
 * The gate sign: the single highest ₺ reward (overviewFacts.topReward), set as
 * the monumental number a passenger reads from across the hall. The label
 * comes from topRewardLabel (same source as the PDF report): a fixed reward is
 * never presented as a jackpot, a raffle says so.
 */
function GateSign({ topReward, campaign }) {
  const href = safeHttpUrl(campaign?.sourceUrl)
  const isChance = topReward.type === 'cekilis'
  return (
    <article className="gate" aria-labelledby="gate-title">
      <p className="gate__route">
        <Pictogram name="arrow" className="gate__arrow" />
        <span className="gate__label">{topRewardLabel(topReward)}</span>
      </p>
      <p className="gate__amount tabular">
        <SplitFlap key={topReward.amount} text={formatTRY(topReward.amount)} step={55} />
        {isChance && <span className="gate__chance">çekilişle</span>}
      </p>
      <h3 id="gate-title" className="gate__name">
        <span className="gate__insurer">{topReward.insurer}</span>
        <span className="gate__campaign">{topReward.name}</span>
      </h3>
      {topReward.reward && <p className="gate__reward">{topReward.reward}</p>}
      <footer className="gate__foot">
        {campaign?.endDate && (
          <span className="gate__deadline">
            Son gün <time dateTime={campaign.endDate}>{formatDate(campaign.endDate)}</time>
          </span>
        )}
        {href && (
          <a className="exit-link" href={href} target="_blank" rel="noopener noreferrer">
            <Pictogram name="exit" className="exit-link__picto" />
            Kampanya sayfası
            <span className="visually-hidden"> — {topReward.name} (yeni sekme)</span>
          </a>
        )}
      </footer>
    </article>
  )
}

/** "Bugün" / "3 gün" — the board's time column for the final-call list. */
function callLabel(c, now) {
  const left = daysLeft(c, now)
  return left === 0 ? 'Bugün' : `${left} gün`
}

/** One block of the departures board (a titled list of linked rows). With no
 *  rows it says so in one line (`empty`) or is left out entirely. */
function BoardBlock({ id, title, picto, items, timeOf, isCall = false, empty = null, rowOffset = 0 }) {
  if (!items.length && !empty) return null
  return (
    <div className="board__block" data-call={isCall || undefined}>
      <h3 id={id} className="board__title">
        <Pictogram name={picto} className="board__title-picto" />
        {title}
      </h3>
      {!items.length && <p className="board__empty">{empty}</p>}
      {items.length > 0 && (
      <ol className="board__list">
        {items.map((c, i) => {
          const href = safeHttpUrl(c.sourceUrl)
          const name = c.name || c.title
          const Row = href ? 'a' : 'div'
          const t = timeOf(c)
          return (
            <li
              key={c.id}
              className="board__item"
              style={{ '--row-delay': `${rowOffset + i * ROW_STEP_MS}ms` }}
            >
              <Row
                className="board__row"
                {...(href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                <time className="board__time mono" dateTime={t.dateTime}>
                  {t.text}
                </time>
                <span className="board__text">
                  <span className="board__insurer">{c.insurer}</span>
                  <span className="board__name">{name}</span>
                </span>
                <span className="board__cat">
                  <Pictogram
                    name={c.category}
                    className="board__cat-picto"
                    title={CATEGORY_LABELS[c.category] ?? 'Kampanya'}
                  />
                </span>
                {href && <span className="visually-hidden"> (kaynak, yeni sekme)</span>}
              </Row>
            </li>
          )
        })}
      </ol>
      )}
    </div>
  )
}

/**
 * Page head — the concourse view: the gate sign (largest ₺ reward) beside a
 * departures board (final call = ending within ENDING_SOON_DAYS; new
 * departures = most recently started). Counts are one sentence under the title. Nothing is
 * invented: every number comes from the live set, every row links to its source.
 * @param {{
 *   stats: { active:number, startedThisMonth:number, endingSoon?:number, companies:number,
 *     bes:number, hayat:number, marka:number, topReward:object|null },
 *   live?: Array, now?: Date,
 *   isSampleData: boolean,
 *   freshness?: { isStale:boolean, ageDays:number|null },
 *   generatedAt?: string|null,
 * }} props
 */
export default function Masthead({
  stats,
  live = [],
  now = new Date(),
  isSampleData,
  freshness = null,
  generatedAt = null,
}) {
  const isStale = Boolean(freshness?.isStale && generatedAt)
  const calls = useMemo(() => finalCallCampaigns(live, BOARD_LIMIT, now), [live, now])
  const newest = useMemo(
    () => {
      const onCall = new Set(calls.map((c) => c.id))
      const pool = live.filter((c) => !onCall.has(c.id))
      return newestCampaigns(pool, calls.length ? BOARD_LIMIT : BOARD_LIMIT_SOLO, now)
    },
    [live, now, calls],
  )
  const topCampaign = useMemo(
    () => findTopRewardCampaign(live, stats.topReward),
    [live, stats.topReward],
  )
  const status = isSampleData
    ? 'Örnek veri'
    : isStale
      ? `Veri ${formatDate(generatedAt)} tarihli`
      : generatedAt
        ? `Derleme ${formatDate(generatedAt)}`
        : 'Güncel veri'
  const hasBoard = newest.length > 0 || calls.length > 0

  return (
    <section className="masthead" aria-labelledby="masthead-title">
      <div className="container masthead__inner">
        <div className="masthead__top">
          {/* The page h1 lives in App (visually hidden); this is the section title. */}
          <h2 id="masthead-title" className="masthead__title">
            BES ve hayat sigortası kampanyaları
          </h2>
          <p className="masthead__status">
            <span className="masthead__stamp" data-stale={isSampleData || isStale}>
              {status}
            </span>
            {' · '}
            {readout(stats, isStale ? freshness : null)}
          </p>
        </div>

        <div
          className="masthead__stage"
          data-has-top={Boolean(stats.topReward)}
          data-has-board={hasBoard}
        >
          {stats.topReward && <GateSign topReward={stats.topReward} campaign={topCampaign} />}
          {hasBoard && (
            <div className="board">
              <BoardBlock
                id="board-call"
                title="Son çağrı"
                picto="clock"
                items={calls}
                isCall
                empty={`Önümüzdeki ${ENDING_SOON_DAYS} günde biten kampanya yok.`}
                timeOf={(c) => ({ text: callLabel(c, now), dateTime: c.endDate })}
              />
              <BoardBlock
                id="board-new"
                title={isSampleData || isStale ? 'Son başlayanlar' : 'Yeni başlayanlar'}
                picto="arrow"
                items={newest}
                rowOffset={calls.length * ROW_STEP_MS + BOARD_OFFSET_MS}
                timeOf={(c) => ({ text: shortDate(c.startDate), dateTime: c.startDate })}
              />
            </div>
          )}
        </div>

        {isSampleData && (
          <p className="masthead__notice" role="status">
            Örnek veriler gösteriliyor. Gerçek kampanyalar, ilgili şirket sayfalarının
            bağlantıları eklenip <code>npm run fetch:campaigns</code> çalıştırıldığında yüklenir.
          </p>
        )}
      </div>
    </section>
  )
}
