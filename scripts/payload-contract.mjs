import { TYPES } from './llm-validate.mjs'

const REQUIRED_TEXT = ['id', 'insurer', 'insurerSlug', 'title', 'sourceUrl', 'sourceName']
const OPTIONAL_TEXT = ['name', 'product', 'reward', 'action', 'summary', 'metric']
const DATE_FIELDS = ['startDate', 'endDate', 'firstSeen']
const CATEGORIES = new Set(['bes', 'hayat', 'marka'])
const LISTS = ['campaigns', 'archived', 'pendingArchive']
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const ISO_TIMESTAMP = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/
// eslint-disable-next-line no-control-regex -- Publication rejects C0 controls and DEL.
const FORBIDDEN_CHARS = /[\u0000-\u001f\u007f\u200b-\u200d\ufeff]/

const nonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0

function isCalendarDate(value) {
  if (typeof value !== 'string' || value.length !== 10) return false
  const match = ISO_DATE.exec(value)
  if (!match) return false
  const [year, month, day] = match.slice(1).map(Number)
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return day >= 1 && day <= daysInMonth[month - 1]
}

function isIsoTimestamp(value) {
  if (typeof value !== 'string') return false
  const match = ISO_TIMESTAMP.exec(value)
  return match?.[0] === value && isCalendarDate(match[1]) && Number.isFinite(Date.parse(value))
}

function isHttpUrl(value) {
  if (!URL.canParse(value)) return false
  const { protocol } = new URL(value)
  return protocol === 'http:' || protocol === 'https:'
}

function characterIssues(c) {
  const fields = Object.entries(c)
  const highlights = Array.isArray(c.highlights)
    ? Array.from(c.highlights, (value, index) => [`highlights[${index}]`, value])
    : []
  return [...fields, ...highlights]
    .filter(([, value]) => typeof value === 'string' && FORBIDDEN_CHARS.test(value))
    .map(([field]) => `${field} contains control or zero-width characters`)
}

export function campaignIssues(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return ['campaign must be an object']
  const issues = []
  for (const field of REQUIRED_TEXT) {
    if (!nonEmptyString(c[field])) issues.push(`${field} must be a non-empty string`)
  }
  if (!CATEGORIES.has(c.category)) issues.push('category must be bes, hayat, or marka')
  if (c.type !== undefined && !TYPES.has(c.type)) issues.push('type must be a supported campaign type')
  for (const field of DATE_FIELDS) {
    if (c[field] !== undefined && !isCalendarDate(c[field])) issues.push(`${field} must be a valid YYYY-MM-DD date`)
  }
  if (isCalendarDate(c.startDate) && isCalendarDate(c.endDate) && c.startDate > c.endDate) {
    issues.push('startDate must be on or before endDate')
  }
  if (nonEmptyString(c.sourceUrl) && !isHttpUrl(c.sourceUrl)) {
    issues.push('sourceUrl must be a valid HTTP or HTTPS URL')
  }
  for (const field of OPTIONAL_TEXT) {
    if (c[field] !== undefined && !nonEmptyString(c[field])) issues.push(`${field} must be a non-empty string`)
  }
  if (c.highlights !== undefined && (!Array.isArray(c.highlights) || !Array.from(c.highlights).every(nonEmptyString))) {
    issues.push('highlights must be an array of non-empty strings')
  }
  return [...issues, ...characterIssues(c)]
}

function duplicateIdIssues(list, entries) {
  const seen = new Set()
  const duplicates = new Set()
  for (const c of entries) {
    const id = c?.id
    if (!nonEmptyString(id)) continue
    if (seen.has(id)) duplicates.add(id)
    seen.add(id)
  }
  return [...duplicates].map((id) => `${list} contains duplicate id: ${id}`)
}

export function payloadIssues(p) {
  const fatal = []
  const records = []
  if (!Array.isArray(p?.campaigns)) fatal.push('campaigns must be an array')
  else if (p.count !== p.campaigns.length) fatal.push('count must match campaigns.length')
  if (!isIsoTimestamp(p?.generatedAt)) fatal.push('generatedAt must be a valid ISO timestamp')

  for (const list of LISTS) {
    const entries = p?.[list]
    if (!Array.isArray(entries)) continue
    if (list !== 'pendingArchive') fatal.push(...duplicateIdIssues(list, entries))
    for (const c of entries) {
      const issues = campaignIssues(c)
      if (issues.length) records.push({ list, id: c?.id, issues })
    }
  }
  return { fatal, records }
}
