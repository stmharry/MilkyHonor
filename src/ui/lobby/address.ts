import { accountOrigins } from '../../account-types.ts'
import type { Channel } from '../../broadcast/types.ts'
import type { RoomRoute } from '../../net/api.ts'
import { partyCode, roomCode } from '../../room-code.ts'

export { partyCode, roomCode }

export function isPages(page: URL) {
  return (
    page.hostname === 'www.stmharry.io' ||
    page.hostname === 'github.io' ||
    page.hostname.endsWith('.github.io')
  )
}

/** Only manual entry folds ASCII case. Links and server data must already be canonical. */
export function bindRoomCode(input: HTMLInputElement, update?: (code: string) => void) {
  input.inputMode = 'text'
  input.autocapitalize = 'characters'
  input.setAttribute('autocorrect', 'off')
  input.enterKeyHint = 'go'
  input.maxLength = 6
  input.dir = 'ltr'
  input.placeholder = '0000'

  function commit() {
    const code = input.value.replace(/[a-z]/g, (letter) => letter.toUpperCase())
    if (code !== input.value) {
      const { selectionStart, selectionEnd, selectionDirection } = input
      input.value = code
      input.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined)
    }
    update?.(code)
  }
  input.addEventListener('compositionend', commit)
  input.addEventListener('input', (event) => {
    if (!event.isComposing) commit()
  })
}

const routedSockets = accountOrigins.map((origin) => origin.replace(/^https:/, 'wss:') + '/ws')

/** Add only public routing hints at upgrade time. Account and speech use the base address. */
export function routedSocket(socket: string, route?: RoomRoute) {
  if (!route || !routedSockets.includes(socket)) return socket
  if (route === 'create' || route === 'queue') return socket + '?' + route + '=1'
  if (!roomCode(route.room)) throw Error('Invalid room')
  return socket + '?room=' + route.room
}

/** TV only. An invalid explicit destination leaves the confirmation field blank. */
export function suppliedServer(page: URL): string | undefined {
  const values = page.searchParams.getAll('server')
  if (!values.length) return undefined
  if (values.length !== 1) return ''
  try {
    return endpoint(page, values[0])
  } catch {
    return ''
  }
}

export function lobbyEntry(page: URL) {
  const rooms = page.searchParams.getAll('room')
  return { code: rooms.length === 1 && roomCode(rooms[0]) ? rooms[0] : '' }
}

export function nickname(value: unknown) {
  if (typeof value !== 'string') return ''
  const name = value.trim()
  if (
    !/[^\p{Cf}\s]/u.test(name) ||
    [...name].length > 24 ||
    /[<>&\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}\u200b\ufeff]/u.test(name)
  )
    return ''
  return name
}

/** TV only. null selects the serving host. Custom hosts may omit the scheme. */
export function endpoint(page: URL, address: string | null): string {
  const secure = page.protocol === 'https:' || isPages(page)
  const scheme = secure ? 'wss:' : 'ws:'
  if (address === null) {
    if (isPages(page) || !page.host) throw Error('address')
    return scheme + '//' + page.host + '/ws'
  }

  if (address.length > 2048 || /[\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(address)) throw Error('address')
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
  if (url.username || url.password || url.href.length > 2048) throw Error('address')
  return url.href
}

export interface Lan {
  /** Only a LAN server can suggest a phone-reachable HTTP address. */
  host?: string
  rooms: Channel[]
}

function validPrimary(name: string, isPublic: boolean) {
  if (isPublic && !/^[\d.]+$/.test(name)) {
    return (
      name.length <= 253 &&
      name.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
    )
  }
  return (
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(name) &&
    name.split('.').every((part) => Number(part) <= 255 && String(Number(part)) === part)
  )
}

/** Reconstruct the address from validated fields. Never embed server-supplied URLs. */
export function parseLan(data: unknown): Lan | undefined {
  if (!data || typeof data !== 'object') return
  const { primary, port, rooms, public: isPublic, hostname } = data as Record<string, unknown>
  if (
    typeof primary !== 'string' ||
    (isPublic !== undefined && typeof isPublic !== 'boolean') ||
    !validPrimary(primary, isPublic === true) ||
    (isPublic && (hostname !== primary || port !== 443 || !Array.isArray(rooms))) ||
    typeof port !== 'number' ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    return
  const available: Channel[] = []
  if (Array.isArray(rooms)) {
    // Match the host's 64-room limit before creating any DOM controls.
    for (const room of rooms.slice(0, 64)) {
      if (
        !roomCode(room?.code) ||
        room.phase !== 'lobby' ||
        room.locked === true ||
        (room.mode !== 'duel' && room.mode !== 'classic' && room.mode !== 'aram') ||
        !Number.isInteger(room.players) ||
        room.players < 1 ||
        room.players >= (room.mode === 'duel' ? 2 : 10)
      )
        continue
      available.push({ code: room.code, mode: room.mode, phase: 'lobby', players: room.players })
    }
  }
  return isPublic ? { rooms: available } : { host: primary + ':' + port, rooms: available }
}

export function localMachine(page: URL) {
  return (
    page.hostname === 'localhost' ||
    page.hostname === '[::1]' ||
    page.hostname === '0.0.0.0' ||
    /^127\.\d+\.\d+\.\d+$/.test(page.hostname)
  )
}

export function lanHost(page: URL, lan?: Lan) {
  if (!lan?.host || page.protocol !== 'http:' || isPages(page)) return
  const host = page.hostname
  // Preserve remote routes, including MagicDNS and Tailscale's 100.64.0.0/10.
  if (
    localMachine(page) ||
    host.endsWith('.local') ||
    (/^[\d.]+$/.test(host) && /^(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01])|169\.254)\./.test(host)) ||
    page.host === lan.host
  )
    return lan.host
}

export function inviteLink(page: URL, code: string, lan?: Lan) {
  if (!roomCode(code)) throw Error('code')
  if (!['http:', 'https:'].includes(page.protocol)) throw Error('address')
  const host = lanHost(page, lan)
  const url = new URL(host ? `http://${host}/` : page.href)
  url.username = url.password = ''
  url.hash = ''
  url.search = '?room=' + code
  return url.href
}
