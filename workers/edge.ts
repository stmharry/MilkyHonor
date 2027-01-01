import { accountOrigins, projectSite } from '../src/account-types.ts'
import { readBuild } from '../src/build.ts'
import { masteryLevel } from '../src/career.ts'
import { isPremium } from '../src/meta/cosmetics.ts'
import { D1Accounts } from './accounts.ts'
import { apiMethods, serveApi } from './api.ts'
import { secure, serveAsset } from './assets.ts'
import { WorkerAuth } from './auth.ts'
import { D1History } from './history.ts'
import { release } from './release.ts'
import { serveSpeech } from './tts.ts'
import { call, deny, fault, privateRequest, service, type Client, type RoomServices, type Route } from './transport.ts'

interface Env extends RoomServices {
  ASSETS: Fetcher
  LOBBY: Fetcher
  DB: D1Database
  BUCKET: R2Bucket
  STAGE: string
  TRAFFIC: RateLimit
  ADMISSION: RateLimit
  SPEECH: RateLimit
  FISH_AUDIO_API_KEY?: string
  AUTH_SESSION_SECRET?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
}

const pages = new URL(projectSite).origin
const local = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/

async function openSocket(req: Request, url: URL, env: Env, ip: string, auth: WorkerAuth) {
  const origin = req.headers.get('Origin')
  if (req.method !== 'GET' || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return deny(426)
  if (!origin || (url.search && !/^\?(?:room=\d{4}|create=1|queue=1)$/.test(url.search))) return deny(403)
  const identity = await auth.socket(req)
  if (!identity) return deny(401)
  const client: Client = { id: crypto.randomUUID(), ip, origin, ...identity }
  if (client.accountId) {
    const snapshot = await new D1Accounts(env.DB).read(client.accountId)
    client.owned = snapshot.profile?.owned.filter(isPremium)
    client.tiers = Object.fromEntries(
      Object.entries(snapshot.career?.mastery ?? {}).map(([hero, xp]) => [hero, masteryLevel(xp)]),
    )
  }
  const create = url.search === '?create=1'
  const code = url.searchParams.get('room')
  if (create || code) {
    const route = await call<Route | null>(env.LOBBY, '/route', create ? { ip } : { code })
    if (route) return service(env, route).fetch(privateRequest('/ws', { client, create }, route, true))
    if (create) return deny(429)
    // Preserve a protocol-level error for an expired join or resume.
  }
  return env.LOBBY.fetch(privateRequest('/ws', { client }, undefined, true))
}

async function discovery(url: URL, env: Env) {
  const marker = await env.ASSETS.fetch(new URL('/version.json', url))
  const build = marker.ok ? readBuild(await marker.json()) : undefined
  const info = build && { buildVersion: build.version, buildFingerprint: build.fingerprint }
  if (url.pathname === '/lan') {
    const rooms = await call(env.LOBBY, '/directory', {})
    return Response.json({
      ...info,
      public: true,
      primary: url.hostname,
      hostname: url.hostname,
      port: Number(url.port) || 443,
      urls: [url.origin + '/'],
      rooms,
    })
  }
  const [lobby, a, b] = await Promise.all([
    call<{ active: string }>(env.LOBBY, '/health', {}),
    call<{ slot: string }>(env.ROOMS_A, '/health', {}),
    call<{ slot: string }>(env.ROOMS_B, '/health', {}),
  ])
  const ok = !!build && (lobby.active === 'a' || lobby.active === 'b') && a.slot === 'a' && b.slot === 'b'
  return Response.json({ ok, ...info, edge: release, lobby, rooms: { a, b } }, { status: ok ? 200 : 503 })
}

async function route(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const { pathname: path, origin } = url
  const remote = req.headers.get('Origin')
  const ip = req.headers.get('CF-Connecting-IP') ?? 'local'
  if (remote !== null && remote !== origin && remote !== pages) return deny()
  if (path !== '/ws' && path !== '/tts/live' && req.headers.has('Upgrade')) return deny(400)
  if (path === '/ws' || path === '/tts/live' || path.startsWith('/auth/')) {
    if (!(await env.ADMISSION.limit({ key: ip })).success) return deny(429)
  } else if (
    path.startsWith('/api/') ||
    path === '/history' ||
    path === '/leaderboard' ||
    path === '/lan' ||
    path === '/health' ||
    path === '/tts'
  ) {
    if (!(await env.TRAFFIC.limit({ key: ip })).success) return deny(429)
  }
  if (path === '/ws') return openSocket(req, url, env, ip, new WorkerAuth(env, origin))
  if (path.startsWith('/auth/')) {
    const auth = new WorkerAuth(env, origin)
    const user = path === '/auth/logout' ? await auth.user(req) : undefined
    const response = await auth.serve(req)
    if (user && response.ok) await call(env.LOBBY, '/logout', { id: user.id })
    return response
  }
  if (path.startsWith('/api/')) {
    if (req.method === 'OPTIONS') {
      const methods = apiMethods.get(path)
      const method = req.headers.get('Access-Control-Request-Method')
      if (!remote || !method || !methods?.split(', ').includes(method)) return deny()
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Methods': methods,
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Milky-Account',
          'Access-Control-Max-Age': '600',
        },
      })
    }
    return serveApi(req, env, new WorkerAuth(env, origin))
  }
  if (path === '/tts' || path === '/tts/live') return url.search ? deny(400) : serveSpeech(req, env, ctx, ip)
  if (path === '/history' || path === '/leaderboard') return new D1History(env.DB, env.BUCKET).serve(req)
  if (path === '/lan' || path === '/health') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return deny(405)
    const response = await discovery(url, env)
    if (req.method === 'HEAD') return new Response(null, response)
    return response
  }
  return serveAsset(req, env.ASSETS)
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url)
    if (!accountOrigins.includes(url.origin) && !(env.STAGE === 'local' && local.test(url.origin))) return secure(deny())
    try {
      const result = secure(await route(req, env, ctx, url))
      const origin = req.headers.get('Origin')
      if (origin === pages || origin === url.origin) {
        result.headers.set('Access-Control-Allow-Origin', origin)
        if (origin === url.origin) result.headers.set('Access-Control-Allow-Credentials', 'true')
        if (!result.headers.get('Vary')?.includes('Origin')) result.headers.append('Vary', 'Origin')
      }
      if (/^\/(?:ws|auth|api|lan|health|tts|history|leaderboard)(?:\/|$)/.test(url.pathname)) {
        if (!result.headers.get('Cache-Control')?.includes('no-store')) result.headers.set('Cache-Control', 'no-store')
      }
      return result
    } catch {
      fault('edge.unavailable')
      return secure(deny(503))
    }
  },
} satisfies ExportedHandler<Env>
