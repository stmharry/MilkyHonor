import { accountOrigins, projectSite, type AccountUser } from '../src/account-types.ts'
import { masteryLevel } from '../src/career.ts'
import { parseHandle } from '../src/handle.ts'
import { isPremium } from '../src/meta/cosmetics.ts'
import { challenge, GoogleLogin } from '../server/google.ts'
import { sessionLifetime } from '../server/session-store.ts'
import { fishPolicy, type FishSettings } from './fish-access.ts'
import { D1Accounts } from './accounts.ts'
import { D1Grants, D1Sessions, equalSecrets, keyPattern, randomKey } from './sessions.ts'
import type { Client } from './transport.ts'
import type { D1Connection } from './db.ts'

interface AuthEnv extends FishSettings {
  DB: D1Connection
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
}

interface Active {
  signing: string
  google: GoogleLogin
  sessions: D1Sessions
  grants: D1Grants
}

type SocketIdentity = Pick<Client, 'accountId' | 'handle' | 'sessionKey' | 'expires' | 'protocol' | 'owned' | 'tiers' | 'fishAllowed' | 'fishPolicy'>

const pages = new URL(projectSite).origin
const loginCookie = '__Host-mh_login'
const sessionCookie = '__Host-mh_session'
const methods = new Map([
  ['/auth/status', 'GET'],
  ['/auth/google', 'GET'],
  ['/auth/google/callback', 'GET'],
  ['/auth/exchange', 'POST'],
  ['/auth/logout', 'POST'],
  ['/auth/room', 'POST'],
])

function cookie(name: string, value = '', seconds = 0) {
  return name + '=' + value + '; Path=/; Max-Age=' + seconds + '; HttpOnly; Secure; SameSite=Lax'
}

function getCookie(request: Request, name: string) {
  const entries = request.headers.get('cookie')?.split(';').map((v) => v.trim())
    .filter((v) => v.startsWith(name + '='))
  if (entries?.length === 1) return entries[0].slice(name.length + 1)
}

function reply(data: object, status = 200) {
  return Response.json(data, { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })
}

function fail(status: number) {
  return reply({ ok: false }, status)
}

function redirect(location: string, ...cookies: string[]) {
  const headers = new Headers({ Location: location })
  for (const value of cookies) headers.append('Set-Cookie', value)
  return new Response(null, { status: 302, headers })
}

// workerd rejects fetch's "error" redirect mode. Never forward a token
// request or follow a redirect to a provider-selected key server.
const providerFetch: typeof fetch = async (url, init) => {
  const response = await fetch(url, { ...init, redirect: 'manual' })
  if (response.status >= 300 && response.status < 400) throw Error('Unexpected provider redirect')
  return response
}

// Accept an empty POST stream on hosts that supply one for Content-Length: 0.
// The single deadline covers the entire body, including chunked exchanges.
async function readBody(request: Request, max: number): Promise<string | number> {
  if (Number(request.headers.get('content-length')) > max) return 413
  if (!request.body) return ''
  const reader = request.body.getReader()
  const bytes = new Uint8Array(max)
  let offset = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), 5000)
  })
  try {
    while (true) {
      const part = await Promise.race([reader.read(), timeout])
      if (!part) return 408
      if (part.done) return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset))
      if (part.value.byteLength > max - offset) return 413
      bytes.set(part.value, offset)
      offset += part.value.byteLength
    }
  } catch {
    return 400
  } finally {
    clearTimeout(timer)
    await reader.cancel().catch(() => {})
  }
}

async function exchangeBody(request: Request): Promise<{ code: string; verifier?: unknown } | number> {
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') ?? '') ||
    request.headers.get('content-encoding')
  ) return 415
  const raw = await readBody(request, 1024)
  if (typeof raw === 'number') return raw
  try {
    const data = JSON.parse(raw)
    if (
      data && typeof data === 'object' && !Array.isArray(data) &&
      Object.keys(data).every((key) => key === 'code' || key === 'verifier') &&
      typeof data.code === 'string' && keyPattern.test(data.code)
    ) return data
  } catch {
    // Incomplete JSON is a client error.
  }
  return 400
}

export class WorkerAuth {
  readonly enabled: boolean
  private active?: Active
  private db: D1Connection

  constructor(private env: AuthEnv, private origin: string) {
    this.db = env.DB
    const id = env.GOOGLE_CLIENT_ID?.trim()
    const secret = env.GOOGLE_CLIENT_SECRET?.trim()
    const signing = env.AUTH_SESSION_SECRET?.trim()
    const local = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin)
    if ((accountOrigins.includes(origin) || local) && id && secret && signing) {
      this.active = {
        signing,
        google: new GoogleLogin(id, secret, origin + '/auth/google/callback', providerFetch),
        sessions: new D1Sessions(env.DB, signing),
        grants: new D1Grants(env.DB, signing, origin),
      }
    }
    this.enabled = !!this.active
  }

  private allowed(origin: string | null) {
    return origin === this.origin || origin === pages
  }

  private target(value: string) {
    return [this.origin + '/', projectSite].some((base) =>
      value === base || value === base + 'play.html' || value === base + 'index.html')
  }

  private async handle(id: string) {
    const name = await this.db.prepare('SELECT name FROM handles WHERE account_id = ?')
      .bind(id).first<string>('name')
    if (name && parseHandle(name) === name) return name
  }

  private async signedIn({ id, name, picture }: AccountUser) {
    const handle = await this.handle(id) ?? null
    return { user: { id, name: handle ?? name, picture }, handle, needsHandle: handle === null }
  }

  private token(request: Request) {
    // Never fall back to a different account after a failed bearer.
    const header = request.headers.get('authorization')
    if (header !== null) return /^Bearer ([\w.-]+)$/.exec(header)?.[1]
    const origin = request.headers.get('origin')
    const expected = request.headers.get('x-milky-account')
    if (origin === null || origin === this.origin || (expected && /^[a-f0-9]{24}$/.test(expected)))
      return getCookie(request, sessionCookie)
  }

  async user(request: Request): Promise<AccountUser | undefined> {
    const origin = request.headers.get('origin')
    if (new URL(request.url).origin !== this.origin) return
    if (origin === null ? request.method !== 'GET' : !this.allowed(origin)) return
    const user = await this.active?.sessions.lookup(this.token(request))
    const expected = request.headers.get('x-milky-account')
    if (expected === null || expected === user?.id) return user
  }

  async socket(request: Request): Promise<SocketIdentity | false> {
    const origin = request.headers.get('origin')
    const protocol = request.headers.get('sec-websocket-protocol')
    const auth = this.active
    if (!auth || !this.allowed(origin) || new URL(request.url).origin !== this.origin)
      return protocol === null ? {} : false
    let token: string | undefined
    if (protocol !== null) {
      const code = /^milky,\s*mh\.([\w-]{43})$/.exec(protocol)?.[1]
      if (!code) return false
      const ticket = await auth.grants.take('room', code)
      if (!ticket || ticket.origin !== origin) return false
      token = ticket.token
    } else if (origin === this.origin) {
      token = getCookie(request, sessionCookie)
    }
    const session = await auth.sessions.inspectSocket(token)
    if (!session) return protocol === null ? {} : false
    const accountId = session.user.id
    const policy = fishPolicy(this.env)
    const { handle, profile, career } = await new D1Accounts(this.db).readJoined(accountId, session.row)
    return {
      accountId, sessionKey: session.key, expires: session.row.expires,
      ...(policy && { fishAllowed: policy.allows(accountId, session.emailDigest), fishPolicy: policy.version }),
      ...(handle && { handle }),
      owned: profile?.owned.filter(isPremium),
      tiers: Object.fromEntries(Object.entries(career?.mastery ?? {}).map(([hero, xp]) => [hero, masteryLevel(xp)])),
      ...(protocol !== null && { protocol: 'milky' }),
    }
  }

  async serve(request: Request): Promise<Response> {
    let response: Response
    try {
      response = await this.route(request)
    } catch {
      response = fail(503)
    }
    response.headers.set('Cache-Control', 'no-store')
    response.headers.set('Vary', 'Origin, Cookie, Authorization')
    return response
  }

  private async route(request: Request) {
    const url = new URL(request.url)
    const path = url.pathname
    const allow = methods.get(path)
    if (!allow) return fail(404)
    const { headers, method } = request
    if (method !== 'PUT' && !(method === 'POST' && path === '/auth/exchange')) {
      if (headers.has('transfer-encoding') || Number(headers.get('content-length')) !== 0) return fail(413)
      const empty = await readBody(request, 0)
      if (typeof empty === 'number') return fail(empty)
    }
    const origin = headers.get('origin')
    if (origin !== null && !this.allowed(origin)) return fail(403)
    if (method === 'OPTIONS') {
      if (!origin || headers.get('access-control-request-method') !== allow) return fail(403)
      return new Response(null, { status: 204, headers: {
        'Access-Control-Allow-Methods': allow,
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Milky-Account',
        'Access-Control-Max-Age': '600',
      } })
    }
    if (method !== allow) {
      const response = fail(405)
      response.headers.set('Allow', allow)
      return response
    }
    const auth = this.active
    if (!auth || url.origin !== this.origin)
      return path === '/auth/status' ? reply({ enabled: false, user: null }) : fail(404)
    if (method !== 'GET' && !origin) return fail(403)
    if (path === '/auth/google' || path === '/auth/google/callback') {
      if (url.href.length - url.origin.length > 8192) return fail(400)
      return path === '/auth/google'
        ? this.start(url.searchParams, auth)
        : this.callback(request, url.searchParams, auth)
    }
    if (url.href !== this.origin + path) return fail(400)
    if (path === '/auth/exchange') return this.exchange(request, origin!, auth)

    const token = this.token(request)
    const user = await auth.sessions.lookup(token)
    const expected = headers.get('x-milky-account')
    if (path === '/auth/status') {
      if (!user || (origin && origin !== this.origin && expected && expected !== user.id))
        return reply({ enabled: true, user: null })
      return reply({ enabled: true, ...await this.signedIn(user) })
    }
    if (user && expected !== null && expected !== user.id) return fail(401)
    if (path === '/auth/logout') {
      if (origin !== this.origin && !token) return fail(401)
      if (token) await auth.sessions.revoke(token)
      const response = reply({ ok: true })
      const current = getCookie(request, sessionCookie)
      if (!headers.get('authorization') || (current && token && await equalSecrets(current, token)))
        response.headers.set('Set-Cookie', cookie(sessionCookie))
      return response
    }
    if (!user || !token) return fail(401)
    const ticket = await auth.grants.issue('room', { token, origin: origin! })
    return ticket ? reply({ ticket }) : fail(503)
  }

  private async start(query: URLSearchParams, auth: Active) {
    const target = query.get('return') ?? this.origin + '/'
    const proof = query.get('challenge') ?? undefined
    const standalone = query.get('standalone')
    if (
      [...query.keys()].some(
        (name) => !['return', 'standalone', 'challenge'].includes(name) || query.getAll(name).length !== 1,
      ) ||
      !this.target(target) ||
      (proof !== undefined && !keyPattern.test(proof)) ||
      (standalone !== null && standalone !== '1')
    ) return fail(400)
    const binder = randomKey()
    const nonce = randomKey()
    const verifier = randomKey()
    const handoff = !!standalone || new URL(target).origin !== this.origin
    const state = await auth.grants.issue('oauth', { target, proof, binder, nonce, verifier, handoff })
    if (!state) return fail(503)
    return redirect(auth.google.authorize(state, nonce, verifier), cookie(loginCookie, binder, 600))
  }

  private async callback(request: Request, query: URLSearchParams, auth: Active) {
    const states = query.getAll('state')
    const attempt = states.length === 1 && await auth.grants.take('oauth', states[0])
    const binder = getCookie(request, loginCookie)
    if (!attempt || !binder || !(await equalSecrets(attempt.binder, binder)) || !this.target(attempt.target))
      return fail(400)
    const { target, proof, nonce, verifier, handoff } = attempt
    const codes = query.getAll('code')
    const clear = cookie(loginCookie)
    const failed = () => redirect(target + '#auth=failed', clear)
    if (query.has('error') || codes.length !== 1 || !codes[0] || codes[0].length > 4096) return failed()
    let token: string | undefined
    try {
      token = await auth.sessions.issue(await auth.google.exchange(codes[0], nonce, verifier, auth.signing))
      const result = handoff
        ? await auth.grants.issue('handoff', { token, proof, origin: new URL(target).origin })
        : 'done'
      if (result)
        return redirect(target + '#auth=' + result, clear, cookie(sessionCookie, token, sessionLifetime / 1000))
    } catch {
      // Keep the callback's parameters and provider errors private.
    }
    if (token) await auth.sessions.revoke(token)
    return failed()
  }

  private async exchange(request: Request, origin: string, auth: Active) {
    const body = await exchangeBody(request)
    if (typeof body === 'number') return fail(body)
    const { code, verifier } = body
    const grant = await auth.grants.take('handoff', code)
    if (!grant || grant.origin !== origin) return fail(403)
    if (
      grant.proof === undefined
        ? verifier !== undefined
        : typeof verifier !== 'string' ||
          !keyPattern.test(verifier) ||
          !(await equalSecrets(challenge(verifier), grant.proof))
    ) return fail(403)
    const user = await auth.sessions.lookup(grant.token)
    if (!user) return fail(401)
    const response = reply({ token: grant.token, ...await this.signedIn(user) })
    if (grant.proof) response.headers.set('Set-Cookie', cookie(sessionCookie, grant.token, sessionLifetime / 1000))
    return response
  }
}
