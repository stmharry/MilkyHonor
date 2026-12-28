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
    if (family === 6) return new URL('http://[' + address + ']').hostname.slice(1, -1)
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

// Active tokens are bounded by the socket limit. Keep a separate, bounded
// grace list for the closing report so reconnect churn cannot evict a live TV.
export class SpeechTokens {
  private active = new Set<string>()
  private ended = new Map<string, number>()

  issue() {
    const token = randomBytes(24).toString('base64url')
    this.active.add(token)
    return token
  }
  close(token: string, now: number) {
    if (!this.active.delete(token)) return
    if (this.ended.size >= 2048) this.ended.delete(this.ended.keys().next().value!)
    this.ended.set(token, now + 60_000)
  }
  allows(token: string | string[] | undefined, now: number) {
    return typeof token === 'string' && (this.active.has(token) || (this.ended.get(token) ?? 0) > now)
  }
  prune(now: number) {
    for (const [key, expires] of this.ended) {
      if (expires > now) break
      this.ended.delete(key)
    }
  }
}
