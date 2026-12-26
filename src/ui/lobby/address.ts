export function isPages(page: URL) {
  return page.hostname === 'www.stmharry.io' || page.hostname === 'github.io' || page.hostname.endsWith('.github.io')
}

export function roomCode(value: string) {
  return /^\d{4}$/.test(value)
}

/** null means the game server that served this page. Custom hosts may omit the scheme. */
export function endpoint(page: URL, address: string | null): string {
  const secure = page.protocol === 'https:' || isPages(page)
  const scheme = secure ? 'wss:' : 'ws:'
  if (address === null) {
    if (isPages(page) || !page.host) throw Error('address')
    return scheme + '//' + page.host + '/ws'
  }

  const value = address.trim()
  // Invite links and saved addresses must never carry credentials or query tokens.
  if (!value || /[\s\\?#@]/.test(value) || /^\//.test(value)) throw Error('address')
  if (/^ws:\/\//i.test(value) && secure) throw Error('secure')
  if (/^(?:wss?|https?):(?!\/\/)/i.test(value)) throw Error('address')
  if (value.includes('://') && !/^wss?:\/\/[^/]/i.test(value)) throw Error('address')
  let url: URL
  try {
    url = new URL(value.includes('://') ? value : scheme + '//' + value)
  } catch {
    throw Error('address')
  }
  if (!url.hostname || url.port === '0' || !/^wss?:$/.test(url.protocol)) throw Error('address')
  if (url.pathname === '/') url.pathname = '/ws'
  return url.href
}

export function inviteLink(page: URL, code: string, server: string | null) {
  const url = new URL(page.href)
  url.hash = ''
  url.search = ''
  url.searchParams.set('room', code)
  if (server !== null) url.searchParams.set('server', endpoint(page, server))
  return url.href
}
