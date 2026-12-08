const NAMED_ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&nbsp;': '\u00a0',
}
const HTML_ENTITY = /&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#[xX][0-9a-fA-F]+);/g
// eslint-disable-next-line no-control-regex -- Match the publication contract's forbidden characters.
const FORBIDDEN_CHARS = /[\u0000-\u001f\u007f\u200b-\u200d\ufeff]/g

function decodeEntity(entity) {
  if (entity[1] !== '#') return NAMED_ENTITIES[entity]
  const hex = entity[2].toLowerCase() === 'x'
  const point = Number.parseInt(entity.slice(hex ? 3 : 2, -1), hex ? 16 : 10)
  if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return entity
  return String.fromCodePoint(point)
}

export function sanitizeText(value) {
  if (typeof value !== 'string') return value
  return value.normalize('NFC')
    .replace(HTML_ENTITY, decodeEntity)
    .replace(/\u00a0/g, ' ')
    .replace(FORBIDDEN_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function sanitizeField(field, value) {
  if (field === 'sourceUrl' && typeof value === 'string') return value.trim()
  if (field === 'highlights' && Array.isArray(value)) {
    return value.map(sanitizeText).filter((item) => item !== '')
  }
  return sanitizeText(value)
}

export function sanitizeRecord(c) {
  const record = Object.fromEntries(Object.entries(c)
    .map(([field, value]) => [field, sanitizeField(field, value)])
    .filter(([, value]) => value !== ''))
  const { startDate, endDate, ...withoutStartDate } = record
  if (typeof startDate === 'string' && typeof endDate === 'string' && startDate > endDate) {
    console.warn(`  ⚠ ters tarih aralığı: ${record.id || record.title} — startDate düşürüldü`)
    return { ...withoutStartDate, endDate }
  }
  return record
}
