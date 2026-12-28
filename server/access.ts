import { randomBytes } from 'node:crypto'
import type { IncomingHttpHeaders } from 'node:http'
import { isIP } from 'node:net'
import { hostname } from 'node:os'

export const pages = new Set(['https://www.stmharry.io', 'https://stmharry.github.io'])
const local = new Set(['localhost', '127.0.0.1', '[::1]'])
const machine = hostname().toLowerCase()

// Read this once for each listening host. An invalid public configuration
// must never silently turn LAN hostname discovery back on.
export function hostPolicy(env = process.env) {
  const app = env.FLY_APP_NAME?.trim()
  const fly = !!env.FLY_APP_NAME
  const isPublic = fly || env.MILKY_PUBLIC === '1'
  const hosts = new Set<string>()
  for (const raw of env.MILKY_HOSTS?.split(',') ?? []) {
    const name = raw.trim().toLowerCase().replace(/\.$/, '')
    if (
      name &&
      name.length <= 253 &&
      name.split('.').every((s) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))
    )
      hosts.add(name)
  }
  if (isPublic && !hosts.size && !env.MILKY_HOSTS?.trim()) {
    if (app && /^[a-z0-9-]+$/i.test(app)) hosts.add(app.toLowerCase() + '.fly.dev')
    for (const name of local) hosts.add(name)
  }
  const rooms = env.MILKY_MAX_ROOMS?.trim() ?? ''
  // A room needs a creator socket. Keep the limit within the host socket capacity.
  const maxRooms = /^\d+$/.test(rooms) && +rooms >= 1 && +rooms <= 128 ? +rooms : isPublic ? 12 : 64
  return { fly, isPublic, hosts, primary: hosts.values().next().value ?? 'localhost', maxRooms }
}
type Policy = ReturnType<typeof hostPolicy>

// Only Fly's edge sets a trusted client address. A directly connected
// LAN/Tailscale host must ignore all client-supplied forwarding headers.
export function clientIp(
  req: { headers: IncomingHttpHeaders; socket: { remoteAddress?: string } },
  fly = !!process.env.FLY_APP_NAME,
) {
  const forwarded = req.headers['fly-client-ip']
  const address = fly && typeof forwarded === 'string' ? forwarded.trim() : ''
  if (address && !address.includes('%')) {
    const family = isIP(address)
    if (family === 4) return address
    if (family === 6) {
      const canonical = new URL('http://[' + address + ']').hostname.slice(1, -1)
      const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(canonical)
      if (!mapped) return canonical
      const hi = parseInt(mapped[1], 16)
      const lo = parseInt(mapped[2], 16)
      return [hi >>> 8, hi & 255, lo >>> 8, lo & 255].join('.')
    }
  }
  return req.socket.remoteAddress ?? ''
}

export function allowedHost(host: string | undefined, policy = hostPolicy()) {
  if (!host || !/^(?:[a-z0-9.-]+|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i.test(host)) return false
  try {
    const name = new URL('http://' + host).hostname.replace(/\.$/, '')
    if (policy.hosts.has(name)) return true
    if (policy.isPublic) return false
    if (isIP(name.startsWith('[') ? name.slice(1, -1) : name) || name === machine) return true
    return /^[a-z0-9-]+$/.test(name) || /\.(?:local|lan|home\.arpa|ts\.net)$/.test(name)
  } catch {
    return false
  }
}

export function allowedOrigin(
  origin: string | undefined,
  host: string | undefined,
  policy: Policy = hostPolicy(),
) {
  if (!host || !allowedHost(host, policy)) return false
  if (origin === undefined || pages.has(origin)) return true
  try {
    const from = new URL(origin)
    if (from.origin !== origin || !['https:', 'http:'].includes(from.protocol)) return false
    const to = new URL(from.protocol + '//' + host)
    return from.host === to.host || (!policy.isPublic && local.has(from.hostname) && local.has(to.hostname))
  } catch {
    return false
  }
}

interface SpeechBinding {
  ip: string
  origin: string
}

// The existing hello reaches the TV before its first watch packet. Check live
// membership on use so neither the pending handshake nor a player seat grants
// speech. A closing TV retains only its binding, never the socket or room.
export class SpeechTokens {
  private active = new Map<string, SpeechBinding & { watching: () => boolean }>()
  private ended = new Map<string, SpeechBinding & { expires: number }>()

  issue(ip: string, origin: string, watching: () => boolean) {
    const token = randomBytes(24).toString('base64url')
    this.active.set(token, { ip, origin, watching })
    return token
  }
  close(token: string, now: number) {
    const grant = this.active.get(token)
    this.active.delete(token)
    if (!grant?.watching()) return
    if (this.ended.size >= 2048) this.ended.delete(this.ended.keys().next().value!)
    this.ended.set(token, { ip: grant.ip, origin: grant.origin, expires: now + 60_000 })
  }
  allows(token: string | string[] | undefined, ip: string, origin: string | undefined, now: number) {
    if (typeof token !== 'string' || token.length !== 32 || !origin) return false
    const grant = this.active.get(token) ?? this.ended.get(token)
    if (!grant || grant.ip !== ip || grant.origin !== origin) return false
    return 'watching' in grant ? grant.watching() : grant.expires > now
  }
  prune(now: number) {
    for (const [key, grant] of this.ended) {
      if (grant.expires > now) break
      this.ended.delete(key)
    }
  }
}
