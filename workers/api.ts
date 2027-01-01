import { validClaim, validOutfit, type AccountSnapshot } from '../server/account-rules.ts'
import { parseSocial } from '../server/social-rules.ts'
import { projectSite, type AccountUser } from '../src/account-types.ts'
import { isMissionId } from '../src/career.ts'
import { parseHandle } from '../src/handle.ts'
import { decode, MAX_BYTES } from '../src/meta/profile.ts'
import { validMatchId } from '../src/net/wire.ts'
import { HERO_IDS, type HeroId } from '../src/sim/types.ts'
import type { SocialAction } from '../src/social.ts'
import { D1Accounts } from './accounts.ts'
import type { WorkerAuth } from './auth.ts'
import { publicJson, type CacheContext } from './public-cache.ts'
import type { D1Connection } from './db.ts'

interface ApiEnv {
  DB: D1Connection
  LOBBY: Fetcher
}

type Allow = (accountId?: string) => Promise<boolean>

export const apiMethods: ReadonlyMap<string, string> = new Map([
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

const pages = new URL(projectSite).origin
const json = { 'Content-Type': 'application/json; charset=utf-8' }
const reply = (data: object, status = 200) => Response.json(data, { status, headers: json })
const fail = (status: number) => Response.json({ ok: false }, { status })
const invalid = () => reply({ ok: false, error: 'invalid' }, 400)

function exact(data: Record<string, unknown>, ...keys: string[]) {
  return Object.keys(data).length === keys.length && keys.every((key) => Object.hasOwn(data, key))
}

async function body(request: Request, limit: number): Promise<Record<string, unknown> | number> {
  const { headers } = request
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(headers.get('content-type') ?? '') ||
    headers.get('content-encoding')
  ) return 415
  if (Number(headers.get('content-length')) > limit) return 413
  if (!request.body) return 400

  // The byte limit and the deadline also cover chunked bodies with no declared length.
  const reader = request.body.getReader()
  const bytes = new Uint8Array(limit)
  async function read(): Promise<Record<string, unknown> | number> {
    let length = 0
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (chunk.value.byteLength > limit - length) return 413
      bytes.set(chunk.value, length)
      length += chunk.value.byteLength
    }
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length))
    const data = JSON.parse(raw)
    return data && typeof data === 'object' && !Array.isArray(data) ? data : 400
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<number>((resolve) => {
    timer = setTimeout(() => resolve(408), 5000)
  })
  try {
    return await Promise.race([read(), timeout])
  } catch {
    return 400
  } finally {
    clearTimeout(timer)
    await reader.cancel().catch(() => {})
  }
}

type FriendAction = { remove: string } | { match: string; seat?: number }

function friendAction(data: Record<string, unknown>): FriendAction | undefined {
  const { remove, match, seat } = data
  if (exact(data, 'remove') && typeof remove === 'string' && remove && parseHandle(remove) === remove)
    return { remove }
  if (typeof match !== 'string' || !validMatchId(match)) return
  if (exact(data, 'match')) return { match }
  if (exact(data, 'match', 'seat') && typeof seat === 'number' && Number.isSafeInteger(seat) && seat > 0)
    return { match, seat }
}

async function lobby(
  env: ApiEnv, endpoint: 'social' | 'friends' | 'ranked', id?: string, action?: SocialAction | FriendAction,
) {
  // Never forward client headers, cookies, or the caller's URL to the private service.
  const result = await env.LOBBY.fetch('https://internal/' + endpoint, {
    method: 'POST', body: JSON.stringify({ id, action }),
  })
  // A platform failure can carry diagnostic text instead of a public JSON reply.
  if (result.status >= 500 && !result.headers.get('content-type')?.startsWith('application/json')) {
    await result.body?.cancel()
    return fail(result.status)
  }
  return new Response(result.body, { status: result.status, headers: json })
}

function profileReply(
  { id, name, picture }: AccountUser, snapshot: AccountSnapshot & { welcomeCoins?: number }, conflict = false,
) {
  const handle = snapshot.handle ?? null
  const user = { id, name: handle ?? name, picture }
  return reply({ ...snapshot, user, handle, needsHandle: handle === null }, conflict ? 409 : 200)
}

async function route(request: Request, env: ApiEnv, auth: WorkerAuth, ctx?: CacheContext, allow?: Allow) {
  const url = new URL(request.url)
  const path = url.pathname
  const methods = apiMethods.get(path)
  if (!methods) return fail(404)
  const { method, headers } = request
  if (method !== 'POST' && method !== 'PUT') {
    if (request.body || headers.has('transfer-encoding') || Number(headers.get('content-length')) !== 0)
      return fail(413)
  }
  const origin = headers.get('origin')
  if (origin !== null && origin !== url.origin && origin !== pages) return fail(403)
  if (!methods.split(', ').includes(method)) {
    const response = fail(405)
    response.headers.set('Allow', methods)
    return response
  }
  const write = method !== 'GET'
  if (write && !origin) return fail(403)
  const nameRoute = path === '/api/account/name'
  // Comparing the full target also catches an empty trailing '?'.
  const target = request.url.slice(url.origin.length)
  if (target !== path && !(nameRoute && !write && target.startsWith(path + '?') && !target.includes('#')))
    return fail(400)
  const authorization = headers.get('authorization')
  if (auth.enabled && write && origin !== url.origin && !/^Bearer [\w.-]+$/.test(authorization ?? '')) return fail(401)
  const user = auth.enabled ? await auth.user(request) : undefined
  if (allow && !(await allow(user?.id))) return fail(429)
  if (!auth.enabled) {
    if (path === '/api/ranked/status') return lobby(env, 'ranked')
    if (path === '/api/ranked/leaderboard') return reply({ season: 1, top: [] })
    return fail(path === '/api/profile' ? 401 : 404)
  }

  const expected = headers.get('x-milky-account')
  if (expected !== null && expected !== user?.id) return fail(401)
  if (!user && authorization !== null) return fail(401)
  if (path === '/api/ranked/status') return lobby(env, 'ranked', user?.id)
  const accounts = new D1Accounts(env.DB)
  if (path === '/api/ranked/leaderboard') {
    if (user) return reply(await accounts.leaderboard(user.id))
    return publicJson(ctx, url.origin, path, async () => {
      const { season, top } = await accounts.leaderboard()
      return reply({ season, top })
    })
  }
  if (!user) return fail(401)
  const { id } = user
  const social = path === '/api/account/social'
  const friends = path === '/api/account/friends'
  if ((social || friends) && expected !== id) return fail(401)
  if (!write) {
    if (social || friends) return lobby(env, social ? 'social' : 'friends', id)
    if (nameRoute) {
      if (target.length > 1024) return fail(400)
      const query = url.searchParams
      if (query.size !== 1 || !query.has('value')) return fail(400)
      return reply(await accounts.checkHandle(id, query.get('value')))
    }
    return profileReply(user, await accounts.read(id))
  }

  const migrate = path === '/api/profile/migrate'
  const data = await body(request, path === '/api/profile' || migrate ? MAX_BYTES : friends ? 512 : 1024)
  if (nameRoute && data === 400) return invalid()
  if (typeof data === 'number') return fail(data)
  // Reject a pending write if the session changed during the upload.
  if ((await auth.user(request))?.id !== id) return fail(401)
  if (social) {
    const action = parseSocial(data)
    return action ? lobby(env, 'social', id, action) : invalid()
  }
  if (friends) {
    const action = friendAction(data)
    return action ? lobby(env, 'friends', id, action) : fail(400)
  }
  if (nameRoute) {
    if (!exact(data, 'name') || typeof data.name !== 'string') return invalid()
    const result = await accounts.claimHandle(id, data.name)
    if ('error' in result) return result.error === 'taken' ? reply({ ok: false, error: 'taken' }, 409) : invalid()
    const { handle } = result
    try {
      const notice = await env.LOBBY.fetch('https://internal/rename', {
        method: 'POST', body: JSON.stringify({ id, handle }),
      })
      await notice.body?.cancel()
    } catch {
      // As on LAN, an observer failure cannot undo a committed claim.
    }
    return reply({ handle })
  }
  if (path === '/api/rewards/daily') {
    const { day, id: mission } = data
    if (!exact(data, 'day', 'id') || !isMissionId(mission) || typeof day !== 'number' ||
      !Number.isInteger(day) || day < 0 || day > 100_000_000) return fail(400)
    return profileReply(user, await accounts.claimDaily(id, day, mission))
  }
  if (path === '/api/rewards/claim') {
    if (!validClaim(data, Date.now())) return fail(400)
    const { limited, ...snapshot } = await accounts.claim(id, data)
    return limited ? fail(429) : profileReply(user, snapshot)
  }
  const { baseRevision, profile } = data
  if (typeof baseRevision !== 'number' || !Number.isSafeInteger(baseRevision) || baseRevision < 0)
    return fail(400)
  if (path === '/api/wardrobe/unlock') {
    const { hero, look } = data
    if (!exact(data, 'baseRevision', 'hero', 'look') || !HERO_IDS.includes(hero as HeroId) ||
      !validOutfit(look, hero as HeroId)) return fail(400)
    const { insufficient, conflict, ...snapshot } = await accounts.unlock(id, hero as HeroId, look, baseRevision)
    return insufficient ? fail(422) : profileReply(user, snapshot, conflict)
  }
  if (!exact(data, 'baseRevision', 'profile') || (migrate && baseRevision !== 0)) return fail(400)
  const save = decode(JSON.stringify(profile))
  if (!save) return fail(400)
  const { conflict, ...snapshot } = await accounts.write(id, save, baseRevision, migrate)
  if (baseRevision === 0 && !conflict) return profileReply(user, { ...snapshot, welcomeCoins: 300 })
  return profileReply(user, snapshot, conflict)
}

export async function serveApi(
  request: Request, env: ApiEnv, auth: WorkerAuth, ctx?: CacheContext, allow?: Allow,
): Promise<Response> {
  let response: Response
  try {
    response = await route(request, env, auth, ctx, allow)
  } catch {
    response = fail(503)
  }
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Vary', 'Origin, Cookie, Authorization')
  return response
}
