import { accountOrigins, projectSite } from '../src/account-types.ts'
import { readBuild } from '../src/build.ts'
import { roomCode } from '../src/room-code.ts'
import { apiMethods, serveApi } from './api.ts'
import { secure, serveAsset } from './assets.ts'
import { WorkerAuth } from './auth.ts'
import { database, type DatabaseEnv } from './db.ts'
import type { FishSettings } from './fish-access.ts'
import { D1History } from './history.ts'
import { publicJson } from './public-cache.ts'
import { release } from './release.ts'
import { serveSpeech } from './tts.ts'
import { ipKey, locationHint } from './visitors.ts'
import { call, deny, fault, privateRequest, service, type Client, type RoomServices, type Route } from './transport.ts'

interface Env extends RoomServices, FishSettings, DatabaseEnv {
  ASSETS: Fetcher
  LOBBY: Fetcher
  BUCKET: R2Bucket
  STAGE: string
  TRAFFIC: RateLimit
  API_TRAFFIC: RateLimit
  ADMISSION: RateLimit
  SPEECH: RateLimit
  FISH_AUDIO_API_KEY?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
}

type Incoming = Request<unknown, IncomingRequestCfProperties>

const pages = new URL(projectSite).origin
const local = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/

async function openSocket(req: Incoming, url: URL, env: Env, ip: string, network: string, auth: WorkerAuth) {
  const origin = req.headers.get('Origin')
  if (req.method !== 'GET' || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return deny(426)
  const code = url.searchParams.get('room')
  const create = url.search === '?create=1'
  const join = roomCode(code) && url.search === '?room=' + code
  if (!origin || (url.search && !create && !join && url.search !== '?queue=1')) return deny(403)
  const identity = await auth.socket(req)
  if (!identity) return deny(401)
  // Keep the exact address for the room's spectator grant. Only quotas group addresses.
  const client: Client = {
    id: crypto.randomUUID(),
    ip,
    origin,
    locationHint: locationHint(req.cf),
    fishAllowed: false,
    ...identity,
  }
  if (create || code) {
    const route = await call<Route | null>(env.LOBBY, '/route', create ? { ip: network } : { code })
    if (route) return service(env, route).fetch(privateRequest('/ws', { client, create }, route, true))
    if (create) return deny(429)
    // Preserve a protocol-level error for an expired join or resume.
  }
  return env.LOBBY.fetch(privateRequest('/ws', { client }, undefined, true))
}

async function markerInfo(url: URL, env: Env) {
  const marker = await env.ASSETS.fetch(new URL('/version.json', url))
  const build = marker.ok ? readBuild(await marker.json()) : undefined
  return build && { buildVersion: build.version, buildFingerprint: build.fingerprint }
}

async function discovery(url: URL, env: Env) {
  if (url.pathname === '/lan') {
    const [info, rooms] = await Promise.all([markerInfo(url, env), call(env.LOBBY, '/directory', {})])
    return Response.json(
      {
        ...info,
        public: true,
        primary: url.hostname,
        hostname: url.hostname,
        port: Number(url.port) || 443,
        urls: [url.origin + '/'],
        rooms,
      },
      { headers: { 'Content-Type': 'application/json; charset=utf-8' }, status: info ? 200 : 503 },
    )
  }
  const [info, lobby, a, b] = await Promise.all([
    markerInfo(url, env),
    call<{ active: string }>(env.LOBBY, '/health', {}),
    call<{ slot: string }>(env.ROOMS_A, '/health', {}),
    call<{ slot: string }>(env.ROOMS_B, '/health', {}),
  ])
  const ok = !!info && (lobby.active === 'a' || lobby.active === 'b') && a.slot === 'a' && b.slot === 'b'
  return Response.json({ ok, ...info, edge: release, lobby, rooms: { a, b } }, { status: ok ? 200 : 503 })
}

// Keep the same session for identity checks, mutations and subsequent reads.
function requestEnv(env: Env) {
  const DB = database(env)
  return DB === env.DB ? env : { ...env, DB }
}

async function route(req: Incoming, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const { pathname: path, origin } = url
  const remote = req.headers.get('Origin')
  const ip = req.headers.get('CF-Connecting-IP') ?? 'local'
  if (remote !== null && remote !== origin && remote !== pages) return deny()
  if (path !== '/ws' && path !== '/tts/live' && req.headers.has('Upgrade')) return deny(400)
  const network = ipKey(ip)
  if (path === '/ws' || path === '/tts/live' || path.startsWith('/auth/')) {
    if (!(await env.ADMISSION.limit({ key: network })).success) return deny(429)
  } else if (path.startsWith('/api/')) {
    if (!(await env.API_TRAFFIC.limit({ key: network })).success) return deny(429)
  } else if (
    path === '/history' ||
    path === '/leaderboard' ||
    path === '/lan' ||
    path === '/health' ||
    path === '/tts'
  ) {
    if (!(await env.TRAFFIC.limit({ key: network })).success) return deny(429)
  }
  if (path === '/ws') return openSocket(req, url, env, ip, network, new WorkerAuth(requestEnv(env), origin))
  if (path.startsWith('/auth/')) {
    const auth = new WorkerAuth(requestEnv(env), origin)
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
    // The API supplies only a verified account. Never derive this key from a claimed header.
    const scoped = requestEnv(env)
    return serveApi(
      req,
      scoped,
      new WorkerAuth(scoped, origin),
      ctx,
      async (id) => (await env.TRAFFIC.limit({ key: id ? 'account:' + id : network })).success,
    )
  }
  if (path === '/tts' || path === '/tts/live') return url.search ? deny(400) : serveSpeech(req, env, ctx, ip, network)
  if (path === '/history' || path === '/leaderboard') return new D1History(database(env), env.BUCKET).serve(req, ctx)
  if (path === '/lan' || path === '/health') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return deny(405)
    const response =
      path === '/lan'
        ? await publicJson(ctx, origin, `/lan/${release.revision}`, () => discovery(url, env))
        : await discovery(url, env)
    if (req.method === 'HEAD') return new Response(null, response)
    return response
  }
  return serveAsset(req, env.ASSETS)
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url)
    if (!accountOrigins.includes(url.origin) && !(env.STAGE === 'local' && local.test(url.origin)))
      return secure(deny())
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
