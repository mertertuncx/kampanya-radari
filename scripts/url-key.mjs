const TRACKING_PARAM = /^(utm_|gclid$|fbclid$|yclid$|mc_|_ga$|igshid$)/i
const ESCAPED_ASCII = /%[0-7][0-9a-f]/gi
const UNRESERVED = /^[a-z0-9._~-]$/i

function decodeUnreserved(pathname) {
  try {
    if (decodeURI(pathname) === pathname) return pathname
    return pathname.replace(ESCAPED_ASCII, (escape) => {
      const decoded = decodeURI(escape)
      return UNRESERVED.test(decoded) ? decoded : escape
    })
  } catch {
    // A malformed escape anywhere in the path keeps the entire raw path.
    return pathname
  }
}

export function sourceUrlKey(url) {
  const input = String(url ?? '').trim()
  if (!URL.canParse(input)) return input

  const parsed = new URL(input)
  const protocol = parsed.protocol.toLowerCase()
  const scheme = protocol === 'http:' || protocol === 'https:' ? '' : protocol
  const host = parsed.host.toLowerCase().replace(/^www\./, '')
  const path = parsed.pathname === '/' ? '/' : parsed.pathname.replace(/\/$/, '')
  const params = new URLSearchParams([...parsed.searchParams].filter(([name]) => !TRACKING_PARAM.test(name)))
  params.sort()
  const query = params.size ? `?${params}` : ''
  const hash = parsed.hash || (parsed.href.endsWith('#') ? '#' : '')
  return `${scheme}${host}${decodeUnreserved(path)}${query}${hash}`
}
