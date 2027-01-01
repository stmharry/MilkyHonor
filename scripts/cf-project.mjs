import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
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
for (const key of ['AUTH_SESSION_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'FISH_AUDIO_API_KEY'])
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
export function verifyAssets(directory, revision) {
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
