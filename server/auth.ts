import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join, resolve, sep } from 'node:path'
import { accountHost, projectSite, type AccountUser } from '../src/account-types.ts'
import { isMissionId } from '../src/career.ts'
import { decode, MAX_BYTES } from '../src/meta/profile.ts'
import { HERO_IDS, type HeroId } from '../src/sim/types.ts'
import { clientIp, type hostPolicy } from './access.ts'
import { Accounts, validClaim, validOutfit, type AccountSnapshot } from './accounts.ts'
import type { Online } from './online.ts'
import { challenge, GoogleLogin } from './google.ts'
import { RequestLimits } from './limits.ts'
import { Sessions } from './sessions.ts'
import { readTextBody } from './speech-body.ts'
import { parseHandle } from '../src/handle.ts'
import { validMatchId } from '../src/net/wire.ts'
import type { SocialAction } from '../src/social.ts'
import { friendNames, removeFriend } from './friends.ts'

const loginCookie = '__Host-mh_login'
const sessionCookie = '__Host-mh_session'
const random = () => randomBytes(32).toString('base64url')
const keyPattern = /^[\w-]{43}$/
const methods = new Map([
  ['/auth/status', 'GET'],
  ['/auth/google', 'GET'],
  ['/auth/google/callback', 'GET'],
  ['/auth/exchange', 'POST'],
  ['/auth/logout', 'POST'],
  ['/auth/room', 'POST'],
  ['/api/account/name', 'GET, POST'],
  ['/api/account/friends', 'GET, POST'],
  ['/api/account/social', 'GET, POST'],
  ['/api/profile', 'GET, PUT'],
  ['/api/profile/migrate', 'POST'],
  ['/api/rewards/claim', 'POST'],
  ['/api/rewards/daily', 'POST'],
  ['/api/wardrobe/unlock', 'POST'],
  ['/api/ranked/status', 'GET'],
  ['/api/ranked/leaderboard', 'GET'],
])

function cookie(name: string, value = '', seconds = 0) {
  return name + '=' + value + '; Path=/; Max-Age=' + seconds + '; HttpOnly; Secure; SameSite=Lax'
}

function getCookie(req: IncomingMessage, name: string) {
  const entries = req.headers.cookie
    ?.split(';')
    .map((v) => v.trim())
    .filter((v) => v.startsWith(name + '='))
  if (entries?.length === 1) return entries[0].slice(name.length + 1)
}

function reject(req: IncomingMessage, res: ServerResponse, status: number) {
  if (!req.complete) res.setHeader('Connection', 'close')
  res.writeHead(status, { 'Content-Type': 'application/json' }).end('{"ok":false}')
  req.resume()
}

function reply(res: ServerResponse, data: object, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data))
}

function signedIn({ id, name, picture }: AccountUser, accounts: Accounts) {
  const handle = accounts.handleFor(id) ?? null
  return { user: { id, name: handle ?? name, picture }, handle, needsHandle: handle === null }
}

function nameFailure(res: ServerResponse, error: 'invalid' | 'taken') {
  return reply(res, { ok: false, error }, error === 'taken' ? 409 : 400)
}

function redirect(res: ServerResponse, location: string, ...cookies: string[]) {
  res.writeHead(302, { Location: location, 'Set-Cookie': cookies }).end()
}

function exact(data: Record<string, unknown>, ...keys: string[]) {
  return keys.length === Object.keys(data).length && keys.every((key) => Object.hasOwn(data, key))
}

async function body(req: IncomingMessage, max: number): Promise<Record<string, unknown> | number> {
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? '') ||
    req.headers['content-encoding']
  )
    return 415
  if (Number(req.headers['content-length'] ?? 0) > max) return 413
  const raw = await readTextBody(req, max)
  if (typeof raw !== 'string') return raw
  try {
    const data = JSON.parse(raw)
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {
    /* Reject incomplete and non-JSON requests. */
  }
  return 400
}

// Each grant is consumed synchronously before any provider or file I/O.
// Bounded, oldest-first expiry keeps abandoned redirects from leaking memory.
class Grants<T> {
  private records = new Map<string, { expires: number; value: T }>()
  constructor(
    private clock: () => number,
    private lifetime: number,
  ) {}

  prune() {
    const now = this.clock()
    for (const [key, record] of this.records) {
      if (record.expires > now) break
      this.records.delete(key)
    }
  }

  issue(value: T) {
    this.prune()
    if (this.records.size >= 2048) return
    const key = random()
    this.records.set(key, { value, expires: this.clock() + this.lifetime })
    return key
  }

  take(key: string) {
    const record = this.records.get(key)
    this.records.delete(key)
    if (record && record.expires > this.clock()) return record.value
  }
}

interface Attempt {
  binder: string
  nonce: string
  verifier: string
  target: string
  handoff: boolean
  proof?: string
}

interface Ticket {
  token: string
  origin: string
  proof?: string
}

type Policy = ReturnType<typeof hostPolicy>

export class Auth {
  private attempts: Grants<Attempt>
  private handoffs: Grants<Ticket>
  private rooms: Grants<Ticket>
  private starts = new RequestLimits(10, 0.1)
  private traffic = new RequestLimits(60, 5)
  private changes = new RequestLimits(24, 2)
  private nameChecks = new RequestLimits(16, 3)
  private nameClaims = new RequestLimits(12, 0.5)
  private social = new RequestLimits(32, 2)
  private requests = new RequestLimits(10, 0.2)
  private friends = new RequestLimits(16, 1)
  private standings = new RequestLimits(8, 0.5)
  private origin: string
  private targets = new Set<string>([projectSite])
  private origins = new Set<string>()
  private dataDir: string
  private active?: { google: GoogleLogin; sessions: Sessions; accounts: Accounts }

  constructor(
    private policy: Policy,
    env: NodeJS.ProcessEnv = process.env,
    request = fetch,
    readonly clock = Date.now,
  ) {
    this.attempts = new Grants(clock, 600_000)
    this.handoffs = new Grants(clock, 60_000)
    this.rooms = new Grants(clock, 20_000)
    this.origin = policy.hosts.size ? 'https://' + policy.primary : accountHost
    for (const origin of [this.origin, accountHost, ...[...policy.hosts].map((host) => 'https://' + host)]) {
      this.targets.add(origin + '/')
    }
    for (const base of [...this.targets]) {
      this.origins.add(new URL(base).origin)
      this.targets.add(base + 'play.html')
      this.targets.add(base + 'index.html')
    }

    this.dataDir = resolve(env.AUTH_DATA_DIR?.trim() || join(env.HOME || '.', 'accounts'))
    const id = env.GOOGLE_CLIENT_ID?.trim()
    const secret = env.GOOGLE_CLIENT_SECRET?.trim()
    const signing = env.AUTH_SESSION_SECRET?.trim()
    if (!id || !secret || !signing) return
    const sessions = new Sessions(this.dataDir, signing, clock)
    const accounts = new Accounts(this.dataDir, clock)
    // Start hydration now. Requests await the same scan and can retry after a
    // transient read failure. No signed reply can use a partial index.
    void accounts.ready().catch(() => {})
    this.active = {
      google: new GoogleLogin(id, secret, this.origin + '/auth/google/callback', request, clock),
      sessions,
      accounts,
    }
  }

  // Apply this to the resolved file, even when a host has since disabled
  // login or an operator has placed a symlink in the web root.
  isPrivateFile(file: string) {
    return file === this.dataDir || file.startsWith(this.dataDir + sep)
  }

  prune(now: number) {
    for (const limit of [
      this.starts,
      this.traffic,
      this.changes,
      this.nameChecks,
      this.nameClaims,
      this.standings,
      this.friends,
      this.social,
      this.requests,
    ])
      limit.prune(now)
    for (const grants of [this.attempts, this.handoffs, this.rooms]) grants.prune()
  }

  private canonical(req: IncomingMessage) {
    const host = req.headers.host?.toLowerCase().replace(/:443$/, '')
    return (
      this.origin === 'https://' + host && (!this.policy.fly || req.headers['x-forwarded-proto'] === 'https')
    )
  }

  private token(req: IncomingMessage) {
    // A stale bearer cannot silently fall through to a different cookie account.
    const header = req.headers.authorization
    if (header !== undefined) return /^Bearer ([\w.-]+)$/.exec(header)?.[1]
    const id = req.headers['x-milky-account']
    if (
      !req.headers.origin ||
      req.headers.origin === this.origin ||
      (typeof id === 'string' && /^[a-f0-9]{24}$/.test(id))
    )
      return getCookie(req, sessionCookie)
  }

  /** No credentials in the WS URL, JSON command packets or client-chosen names. */
  socket(req: IncomingMessage): false | undefined | (() => string | undefined) {
    const origin = req.headers.origin
    const protocol = req.headers['sec-websocket-protocol']
    const auth = this.active
    if (!auth || !origin || !this.canonical(req) || !this.origins.has(origin))
      return protocol ? false : undefined
    let token: string | undefined
    if (protocol) {
      // The ws server selects only the first protocol, not the short-lived ticket.
      const id = /^milky,\s*mh\.([\w-]{43})$/.exec(protocol)?.[1]
      const ticket = id && this.rooms.take(id)
      if (!ticket || ticket.origin !== origin || !auth.sessions.lookup(ticket.token)) return false
      token = ticket.token
    } else if (origin === this.origin) {
      token = getCookie(req, sessionCookie)
    }
    if (token) return () => auth.sessions.lookup(token)?.id
  }

  get accounts() {
    return this.active?.accounts
  }

  async serve(req: IncomingMessage, res: ServerResponse, online?: Online) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Origin, Cookie, Authorization')
    const fail = (status: number) => reject(req, res, status)
    try {
      const path = req.url!.split('?')[0]
      const allow = methods.get(path)
      if (!allow) return fail(404)
      const { origin } = req.headers
      if (
        req.method !== 'PUT' &&
        !(req.method === 'POST' && (path === '/auth/exchange' || path.startsWith('/api/'))) &&
        (req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? 0) !== 0)
      )
        return fail(413)
      if (origin !== undefined) {
        if (!this.origins.has(origin)) return fail(403)
        res.setHeader('Access-Control-Allow-Origin', origin)
        res.setHeader('Access-Control-Allow-Credentials', 'true')
      }
      if (req.method === 'OPTIONS') {
        if (!origin || !allow.split(', ').includes(req.headers['access-control-request-method'] ?? ''))
          return fail(403)
        res
          .writeHead(204, {
            'Access-Control-Allow-Methods': allow,
            'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Milky-Account',
            'Access-Control-Max-Age': '600',
          })
          .end()
        return
      }
      if (!allow.split(', ').includes(req.method ?? '')) {
        res.setHeader('Allow', allow)
        return fail(405)
      }
      const auth = this.active
      const ip = clientIp(req, this.policy.fly)
      const limited = this.traffic.check(ip)
      if (limited) return fail(limited)
      if (!auth || !this.canonical(req)) {
        if (path === '/auth/status') return reply(res, { enabled: false, user: null })
        if (!auth && req.url === '/api/ranked/status' && online) return reply(res, await online.status())
        if (!auth && req.url === '/api/ranked/leaderboard') return reply(res, { season: 1, top: [] })
        return fail(404)
      }
      if (req.method !== 'GET' && !origin) return fail(403)
      if (path === '/auth/google' || path === '/auth/google/callback') {
        if (req.url!.length > 8192) return fail(400)
        const query = new URL(req.url!, this.origin).searchParams
        if (path === '/auth/google') {
          const status = this.starts.check(ip)
          return status ? fail(status) : this.start(req, res, query, auth.google)
        }
        return await this.callback(req, res, query, auth.google, auth.sessions)
      }
      const nameRoute = path === '/api/account/name'
      if (req.url !== path && !(nameRoute && req.method === 'GET')) return fail(400)
      if (path === '/auth/exchange') {
        const data = await body(req, 1024)
        if (typeof data === 'number') return fail(data)
        const { code, verifier } = data
        if (
          !(exact(data, 'code') || exact(data, 'code', 'verifier')) ||
          typeof code !== 'string' ||
          !keyPattern.test(code)
        )
          return fail(400)
        const grant = this.handoffs.take(code)
        if (!grant || grant.origin !== origin) return fail(403)
        // A code from a direct, unbound login must never be accepted by a
        // client presenting the independent proof for its own navigation.
        if (
          grant.proof === undefined
            ? verifier !== undefined
            : typeof verifier !== 'string' ||
              !keyPattern.test(verifier) ||
              challenge(verifier) !== grant.proof
        )
          return fail(403)
        await auth.accounts.ready()
        const user = auth.sessions.lookup(grant.token)
        if (!user) return fail(401)
        // The standalone application can have a different cookie jar from
        // the browser that received Google's callback.
        if (grant.proof) res.setHeader('Set-Cookie', cookie(sessionCookie, grant.token, 30 * 86400))
        return reply(res, { token: grant.token, ...signedIn(user, auth.accounts) })
      }

      const token = this.token(req)
      const user = auth.sessions.lookup(token)
      const expected = req.headers['x-milky-account']
      if (path === '/auth/status') {
        const sameSite = origin === undefined || origin === this.origin
        if (!user || (!sameSite && expected && user.id !== expected))
          return reply(res, { enabled: true, user: null })
        await auth.accounts.ready()
        return reply(res, { enabled: true, ...signedIn(user, auth.accounts) })
      }
      if (user && expected !== undefined && expected !== user.id) return fail(401)
      if (path.startsWith('/api/ranked/')) {
        if (!user && (expected !== undefined || req.headers.authorization !== undefined)) return fail(401)
        if (path === '/api/ranked/status')
          return online ? reply(res, await online.status(user?.id)) : fail(503)
        const limited = this.standings.check(ip)
        if (limited) return fail(limited)
        return reply(res, await auth.accounts.leaderboard(user?.id))
      }
      if (path === '/auth/logout') {
        if (origin !== this.origin && !token) return fail(401)
        if (token) await auth.sessions.revoke(token)
        if (user) online?.presence.forget(user.id)
        if (!req.headers.authorization || getCookie(req, sessionCookie) === token)
          res.setHeader('Set-Cookie', cookie(sessionCookie))
        return reply(res, { ok: true })
      }
      if (!user || !token) return fail(401)
      // If a different tab just switched the cookie, do not upload the first
      // player's outbox to the second player's save, even at the same revision.
      if (path === '/auth/room') {
        const ticket = this.rooms.issue({ token, origin: origin! })
        return ticket ? reply(res, { ticket }) : fail(503)
      }
      await auth.accounts.ready()
      if (path === '/api/account/social') {
        if (expected !== user.id) return fail(401)
        const throttled = () => reply(res, { ok: false, error: 'rate_limited' }, 429)
        if (this.social.check(user.id)) return throttled()
        const data = req.method === 'POST' ? await body(req, 1024) : undefined
        if (typeof data === 'number') return fail(data)
        if (!auth.sessions.lookup(token)) return fail(401)
        if (data?.kind === 'request' && this.requests.check(user.id)) return throttled()
        const result = await auth.accounts.social(user.id, data as SocialAction | undefined, online?.presence)
        const status = result.ok ? 200 : result.error === 'invalid' ? 400 : result.error === 'rate_limited' ? 429 : 200
        return reply(res, result, status)
      }
      if (path === '/api/account/friends') {
        if (expected !== user.id) return fail(401)
        const limited = this.friends.check(user.id)
        if (limited) return fail(limited)
        if (req.method === 'GET') return reply(res, { names: await friendNames(auth.accounts, user.id) })
        const data = await body(req, 512)
        if (typeof data === 'number') return fail(data)
        if (!auth.sessions.lookup(token)) return fail(401)
        if (exact(data, 'remove') && typeof data.remove === 'string' && data.remove && parseHandle(data.remove) === data.remove)
          return reply(res, { ok: await removeFriend(auth.accounts, user.id, data.remove, online?.presence) })
        if (!online || typeof data.match !== 'string' || !validMatchId(data.match)) return fail(400)
        if (exact(data, 'match'))
          return reply(res, { players: await online.teams.suggestions(auth.accounts, user.id, data.match) })
        if (!exact(data, 'match', 'seat') || typeof data.seat !== 'number' || !Number.isSafeInteger(data.seat) || data.seat <= 0)
          return fail(400)
        return reply(res, { ok: await online.teams.add(auth.accounts, user.id, data.match, data.seat) })
      }
      if (nameRoute && req.method === 'GET') {
        const status = this.nameChecks.check(user.id)
        if (status) return fail(status)
        if (req.url!.length > 1024) return fail(400)
        const query = new URL(req.url!, this.origin).searchParams
        if (query.size !== 1 || !query.has('value')) return fail(400)
        return reply(res, await auth.accounts.checkHandle(user.id, query.get('value')))
      }
      const profileReply = (snapshot: AccountSnapshot & { welcomeCoins?: number }, conflict = false) =>
        reply(res, { ...snapshot, ...signedIn(user, auth.accounts) }, conflict ? 409 : 200)
      if (req.method === 'GET') return profileReply(await auth.accounts.read(user.id))
      const status = (nameRoute ? this.nameClaims : this.changes).check(user.id)
      if (status) return fail(status)
      const migrate = path === '/api/profile/migrate'
      const data = await body(req, path === '/api/profile' || migrate ? MAX_BYTES : 1024)
      if (nameRoute && data === 400) return nameFailure(res, 'invalid')
      if (typeof data === 'number') return fail(data)
      if (!auth.sessions.lookup(token)) return fail(401)
      if (nameRoute) {
        if (!exact(data, 'name') || typeof data.name !== 'string') return nameFailure(res, 'invalid')
        const result = await auth.accounts.claimHandle(user.id, data.name)
        return 'error' in result ? nameFailure(res, result.error) : reply(res, { handle: result.handle })
      }
      if (path === '/api/rewards/daily') {
        const { day, id } = data
        if (!exact(data, 'day', 'id') || !isMissionId(id) || typeof day !== 'number' ||
          !Number.isInteger(day) || day < 0 || day > 100_000_000) return fail(400)
        return profileReply(await auth.accounts.claimDaily(user.id, day, id))
      }
      if (path === '/api/rewards/claim') {
        if (!validClaim(data, this.clock())) return fail(400)
        const { limited, ...snapshot } = await auth.accounts.claim(user.id, data)
        if (limited) return fail(429)
        return profileReply(snapshot)
      }
      const { baseRevision, profile } = data
      if (typeof baseRevision !== 'number' || !Number.isSafeInteger(baseRevision) || baseRevision < 0)
        return fail(400)
      if (path === '/api/wardrobe/unlock') {
        const { hero, look } = data
        if (
          !exact(data, 'baseRevision', 'hero', 'look') ||
          !HERO_IDS.includes(hero as HeroId) ||
          !validOutfit(look, hero as HeroId)
        )
          return fail(400)
        const { insufficient, conflict, ...snapshot } = await auth.accounts.unlock(
          user.id,
          hero as HeroId,
          look,
          baseRevision,
        )
        if (insufficient) return fail(422)
        return profileReply(snapshot, conflict)
      }
      // Only pre-signature items can transfer from a local v1 save, once.
      // No PUT can ever add an item or grant coins.
      if (!exact(data, 'baseRevision', 'profile') || (migrate && baseRevision !== 0)) return fail(400)
      const save = decode(JSON.stringify(profile))
      if (!save) return fail(400)
      const { conflict, ...snapshot } = await auth.accounts.write(user.id, save, baseRevision, migrate)
      if (baseRevision === 0 && !conflict) return profileReply({ ...snapshot, welcomeCoins: 300 })
      return profileReply(snapshot, conflict)
    } catch {
      if (!res.headersSent) fail(503)
      else res.end()
    }
  }

  private start(req: IncomingMessage, res: ServerResponse, query: URLSearchParams, google: GoogleLogin) {
    // Match literal entry points, not suffixes, nested redirects or arbitrary
    // paths on the user's other site that happens to host GitHub Pages.
    const target = query.get('return') ?? this.origin + '/'
    const proof = query.get('challenge') ?? undefined
    const standalone = query.get('standalone')
    if (
      [...query.keys()].some(
        (name) => !['return', 'standalone', 'challenge'].includes(name) || query.getAll(name).length !== 1,
      ) ||
      !this.targets.has(target) ||
      (proof !== undefined && !keyPattern.test(proof)) ||
      (standalone !== null && standalone !== '1')
    )
      return reject(req, res, 400)
    const binder = random()
    const nonce = random()
    const verifier = random()
    const handoff = !!standalone || new URL(target).origin !== this.origin
    const state = this.attempts.issue({ target, proof, binder, nonce, verifier, handoff })
    if (!state) return reject(req, res, 503)
    redirect(res, google.authorize(state, nonce, verifier), cookie(loginCookie, binder, 600))
  }

  private async callback(
    req: IncomingMessage,
    res: ServerResponse,
    query: URLSearchParams,
    google: GoogleLogin,
    sessions: Sessions,
  ) {
    const states = query.getAll('state')
    const attempt = states.length === 1 && this.attempts.take(states[0])
    if (!attempt || attempt.binder !== getCookie(req, loginCookie)) return reject(req, res, 400)
    const { target, proof, nonce, verifier, handoff } = attempt
    const codes = query.getAll('code')
    const clear = cookie(loginCookie)
    if (query.has('error') || codes.length !== 1 || !codes[0] || codes[0].length > 4096)
      return redirect(res, target + '#auth=failed', clear)
    let token: string
    try {
      const identity = await google.exchange(codes[0], nonce, verifier)
      token = await sessions.issue(identity)
    } catch {
      return redirect(res, target + '#auth=failed', clear)
    }
    let result = 'done'
    if (handoff) {
      const code = this.handoffs.issue({ token, proof, origin: new URL(target).origin })
      if (!code) {
        await sessions.revoke(token)
        return redirect(res, target + '#auth=failed', clear)
      }
      result = code
    }
    redirect(res, target + '#auth=' + result, clear, cookie(sessionCookie, token, 30 * 86400))
  }
}
