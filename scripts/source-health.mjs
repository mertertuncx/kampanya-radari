const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isCount = (value) => Number.isSafeInteger(value) && value >= 0
const isNullableString = (value) => value === null || typeof value === 'string'

function isSourceEntry(entry) {
  return isObject(entry)
    && typeof entry.url === 'string'
    && typeof entry.lastRunAt === 'string'
    && isNullableString(entry.lastOkAt)
    && isCount(entry.consecutiveFailures)
    && isNullableString(entry.lastError)
    && isCount(entry.lastCandidates)
    && isCount(entry.lastKept)
}

function previousSources(ledger) {
  if (!isObject(ledger) || typeof ledger.updatedAt !== 'string' || !isObject(ledger.sources)) return []
  const entries = Object.entries(ledger.sources)
  return entries.every(([, entry]) => isSourceEntry(entry)) ? entries : []
}

export function updateSourceHealth(prevLedger, sourceStats, nowIso) {
  const previous = new Map(previousSources(prevLedger))
  const current = sourceStats.map((stat) => {
    const old = previous.get(stat.insurer)
    const ok = stat.listOk && !stat.error
    return [stat.insurer, {
      url: stat.url,
      lastRunAt: nowIso,
      lastOkAt: ok ? nowIso : (old?.lastOkAt ?? null),
      consecutiveFailures: ok ? 0 : (old?.consecutiveFailures ?? 0) + 1,
      lastError: ok ? null : (stat.error ?? null),
      lastCandidates: stat.candidates,
      lastKept: stat.kept,
    }]
  })
  return { updatedAt: nowIso, sources: Object.fromEntries([...previous, ...current]) }
}

export function staleSources(ledger, threshold = 3) {
  return Object.entries(ledger.sources)
    .filter(([, source]) => source.consecutiveFailures >= threshold)
    .map(([name, { consecutiveFailures, lastOkAt, lastError }]) => ({
      name, consecutiveFailures, lastOkAt, lastError,
    }))
    .sort((a, b) => b.consecutiveFailures - a.consecutiveFailures)
}
