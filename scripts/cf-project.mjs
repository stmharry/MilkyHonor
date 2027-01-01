import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'

export const root = resolve(import.meta.dirname, '..')
export const project = join(root, 'workers')
export const account = 'd2e1417019e0884cb2f611132d348c6f'
export const database = '1be9bde9-a247-4553-90e0-07934d72035f'
export const domain = 'honor-of-naiwa.stmharry.io'
export const stagingDomain = 'cf.honor-of-naiwa.stmharry.io'
export const origin = 'https://' + domain
export const stagingOrigin = 'https://' + stagingDomain
export const prefix = 'honor-of-naiwa-'
export const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
export const version = read(join(root, 'package.json')).version
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const requireValue = (ok, message) => {
  if (!ok) throw Error(message)
}

// Read the same constant bundled into the services without requiring Node
// to execute client TypeScript on older supported releases.
export function localProtocol(source = readFileSync(join(root, 'src/net/protocol.ts'), 'utf8')) {
  const match = /^export const VERSION = (\d+)\s*;?$/m.exec(source)
  const protocol = Number(match?.[1])
  requireValue(Number.isSafeInteger(protocol) && protocol > 0, 'Unknown local protocol')
  return protocol
}

// Use the same D1 mutex as earlier releases, including on the first
// migration. Owner tokens are generated internally, never from CLI input.
export async function withDeploymentLock(sql, migrate, deploy) {
  const owner = randomUUID()
  const owned = "key='WORKER_DEPLOY' AND value LIKE '" + owner + ":%'"
  const lock = owned + ' AND cast(substr(value,38) AS integer) > unixepoch()'
  const locked = await sql(`INSERT INTO runtime_state(key,value)
    VALUES ('WORKER_DEPLOY','${owner}:' || (unixepoch()+3600))
    ON CONFLICT(key) DO UPDATE SET value=excluded.value
    WHERE cast(substr(value,38) AS integer) <= unixepoch() RETURNING key`)
  requireValue(locked.length === 1, 'Another Cloudflare rollout holds the lock')
  const renew = async () => {
    const renewed = await sql(`UPDATE runtime_state SET value='${owner}:' || (unixepoch()+3600)
      WHERE ${lock} RETURNING key`)
    requireValue(renewed.length === 1, 'Lost deployment lock')
  }
  try {
    await migrate()
    await deploy({ lock, renew })
  } finally {
    await sql('DELETE FROM runtime_state WHERE ' + owned)
  }
}

export const deferSeconds = 300
export function updateMode(unit) {
  const flag = '--durable-objects-code-update-mode'
  if (unit === 'lobby') return [flag, 'deferred', '--durable-objects-code-update-max-delay', String(deferSeconds)]
  return unit === 'rooms-a' || unit === 'rooms-b' ? [flag, 'immediate'] : []
}

export function lobbyReady(lobby, revision) {
  return (
    Boolean(revision) &&
    lobby.revision === revision &&
    lobby.budgetRevision === revision &&
    lobby.queueRevision === revision
  )
}

// The old edge reports each private service's independent version, so it
// can confirm a protocol bump BEFORE clients are sent the new bundle.
export async function rollForward(
  { target, active, revision, fingerprint, protocol },
  { probe, leases, upload, flip },
) {
  const all = target === '--all'
  const rotating = all || target === '--rooms'
  const spare = active === 'a' ? 'b' : 'a'
  const current = (unit) => unit.version === version && unit.revision === revision && unit.protocol === protocol
  const coordinatorReady = (h) => current(h.lobby) && lobbyReady(h.lobby, revision)
  const inactive = (h) => h.lobby.active === active && h.lobby.allocations?.[spare] === 0
  const [status, count] = await Promise.all([probe(), rotating ? leases(spare) : 0])
  requireValue(status.lobby.active === active, 'Allocation state changed')
  if (!all) {
    const others =
      target === '--rooms'
        ? [status.edge, status.lobby]
        : [status.rooms[active], target === '--edge' ? status.lobby : status.edge]
    requireValue(
      others.every((unit) => unit.protocol === protocol),
      'Protocol mismatch. Use --all for a protocol change.',
    )
  }
  if (rotating) {
    requireValue(inactive(status) && count === 0, 'Standby has not drained. No Worker replaced.')
    await upload('rooms-' + spare)
    await probe((h) => inactive(h) && current(h.rooms[spare]), 90_000)
  }
  if (all || target === '--lobby') {
    await upload('lobby')
    await probe((h) => h.lobby.active === active && coordinatorReady(h), (deferSeconds + 120) * 1000)
  }
  if (all || target === '--edge') {
    await upload('edge')
    await probe((h) => current(h.edge) && h.buildFingerprint === fingerprint && h.lobby.active === active, 180_000)
  }
  if (!rotating) return
  // Recheck the whole graph together. D1 also fences the switch against a
  // lost lock, a competing flip or a new lease after this final read.
  const ready = (h) =>
    current(h.rooms[spare]) &&
    h.edge.protocol === protocol &&
    h.lobby.protocol === protocol &&
    (all
      ? coordinatorReady(h) && current(h.edge) && h.buildFingerprint === fingerprint
      : lobbyReady(h.lobby, status.lobby.revision))
  await probe((h) => inactive(h) && ready(h), 30_000)
  await flip(active, spare)
  await probe((h) => h.lobby.active === spare && ready(h), 30_000)
}
// cf 1.4 scripts search returns script_name and an opaque id. A schema
// change or a truncated page must never turn a rolling deploy into bootstrap.
export function stagingInventory(workers) {
  requireValue(
    Array.isArray(workers) &&
      workers.length < 100 &&
      workers.every((w) => typeof w?.script_name === 'string' && w.script_name.length > 0),
    'Unknown or incomplete Worker inventory',
  )
  const names = new Set(workers.map((w) => w.script_name))
  const exists = (unit) => names.has(prefix + unit)
  const bootstrap = !exists('edge')
  if (!bootstrap) requireValue(['rooms-a', 'rooms-b', 'lobby'].every(exists), 'Incomplete existing Worker deployment')
  return { bootstrap, hasLobby: exists('lobby') }
}
const run = promisify(execFile)
const cli = join(root, 'node_modules/.bin/cf')
const env = { ...process.env, CLOUDFLARE_ACCOUNT_ID: account, CI: 'true' }
// Provider keys belong on the edge. Never inherit them into a Vite build.
for (const key of [
  'AUTH_SESSION_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
  'FISH_AUDIO_API_KEY', 'FISH_AUDIO_ALLOWED_EMAILS', 'FISH_AUDIO_ALLOWED_ACCOUNTS',
])
  delete env[key]
export async function cf(args, { print = false } = {}) {
  try {
    const { stdout, stderr } = await run(cli, args, {
      cwd: project,
      env,
      encoding: 'utf8',
      timeout: 360000,
      maxBuffer: 10 * 1024 * 1024,
    })
    if (print) process.stdout.write(stdout + stderr)
    return stdout.trim()
  } catch (e) {
    // Query arguments, authentication payloads and the environment are private.
    if (print) process.stderr.write([e.stdout, e.stderr].filter(Boolean).join('\n').slice(-2400))
    throw Error('cf ' + args.slice(0, args[0] === 'd1' ? 2 : 1).join(' ') + ' failed')
  }
}
export const json = async (...args) => JSON.parse(await cf(args))
export async function query(sql) {
  const [result] = await json('d1', 'query', database, '--sql', sql)
  requireValue(result?.success && Array.isArray(result.results), 'Invalid D1 reply')
  return result.results
}
export async function git(...args) {
  return (await run('git', args, { cwd: root, encoding: 'utf8' })).stdout.trim()
}
export function verifyAssets(directory, revision, headers) {
  const build = read(join(directory, 'build.json'))
  const marker = read(join(directory, 'version.json'))
  requireValue(
    build.version === version &&
      build.revision === revision &&
      marker.version === version &&
      marker.fingerprint === build.fingerprint,
    'Run npm run build at the release commit',
  )
  const expected = new Map(build.assets.map((a) => [a.path, a.sha256]))
  expected.set('sw.js', build.worker)
  if (headers !== undefined) {
    requireValue(resolve(directory) === join(project, '.cloudflare/output/v1/workers/default/assets'), 'Wrong asset stage')
    expected.set('_headers', sha(headers))
  }
  for (const path of readdirSync(directory, { recursive: true })) {
    const file = join(directory, path)
    const stat = lstatSync(file)
    if (stat.isDirectory()) continue
    requireValue(stat.isFile(), 'Non-regular file in staging assets')
    if (path === 'build.json' || (path === '.nojekyll' && stat.size === 0)) continue
    requireValue(expected.get(path) === sha(readFileSync(file)), 'Unexpected or changed staging asset')
    expected.delete(path)
  }
  requireValue(expected.size === 0, 'Missing staging assets')
  return build
}
// Keep all probes on the selected host, including health checks during a slot change.
export function cfTarget(target = origin) {
  requireValue(target === origin || target === stagingOrigin, 'Expected production or staging origin')
  async function request(path, options = {}) {
    const url = new URL(path, target)
    requireValue(url.origin === target && !url.username && !url.password, 'Unexpected verification origin')
    return fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(10000) })
  }
  return {
    domain: new URL(target).hostname,
    origin: target,
    request,
    health: (ready, timeout) => checkHealth(request, ready, timeout),
  }
}
export const { request, health } = cfTarget()
async function checkHealth(request, ready = () => true, timeout = 0) {
  const until = Date.now() + timeout
  let reason = 'no response'
  do {
    try {
      const res = await request('/health')
      reason = 'HTTP ' + res.status
      const status = await res.json()
      const { lobby, rooms } = status
      if (
        res.ok &&
        status.ok &&
        lobby.ok &&
        ['a', 'b'].includes(lobby.active) &&
        ['a', 'b'].every((k) => rooms[k].slot === k && rooms[k].ok) &&
        ready(status)
      )
        return status
      if (res.ok) reason = 'service versions or slot state did not match'
    } catch (error) {
      // DNS, TLS and service bindings can finish propagating separately.
      const code = error.cause?.code
      if (typeof code === 'string' && /^[A-Z0-9_/]+$/.test(code)) reason = code
    }
    if (Date.now() >= until) break
    await delay(timeout > 180000 ? 5000 : 1500)
  } while (true)
  throw Error('Cloudflare health did not confirm the requested release (' + reason + ')')
}
