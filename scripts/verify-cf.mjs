import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { securityHeaders } from '../workers/asset-policy.ts'
import { csp, privacyCsp, staticCache } from '../server/static-headers.ts'
import { roomCode } from '../src/room-code.ts'
import { VERSION } from '../src/net/protocol.ts'
import { runRooms } from '../workers/tests/room-scenario.mjs'
import { cfTarget, git, lobbyReady, query, requireValue, root, sha, stagingOrigin, verifyAssets, version } from './cf-project.mjs'

const flags = new Set(process.argv.slice(2))
const usage = 'npm run verify:cf -- [--staging] [--assets] [--rooms | --flip]'
const { domain, origin, request, health } = cfTarget(flags.has('--staging') ? stagingOrigin : undefined)
const flip = flags.has('--flip')
const actual = async (path, status = 200) => {
  const res = await request(path)
  requireValue(res.status === status, path + ' failed with ' + res.status)
  securityHeaders((name, value) => requireValue(res.headers.get(name) === value, path + ' ' + name + ' differs'))
  return res
}
async function deployed(code) {
  requireValue(roomCode(code), 'Invalid room code')
  const [lease] = await query("SELECT slot FROM room_leases WHERE code='" + code + "' AND expires > unixepoch()*1000")
  return lease?.slot
}

async function verify() {
  if (flags.size === 1 && flags.has('--help')) return console.log(usage)
  requireValue(
    [...flags].every((f) => ['--staging', '--assets', '--rooms', '--flip'].includes(f)) &&
      !(flip && flags.has('--rooms')),
    usage,
  )
  const revision = await git('rev-parse', 'HEAD')
  const build = verifyAssets(join(root, 'dist'), revision)
  const initial = await health()
  const active = initial.lobby.active
  const next = active === 'a' ? 'b' : 'a'
  requireValue(
    initial.buildVersion === version &&
      initial.buildFingerprint === build.fingerprint &&
      initial.edge.revision === revision &&
      lobbyReady(initial.lobby, initial.lobby.revision) &&
      initial.edge.version === version &&
      [initial.edge, initial.lobby, initial.rooms[active]].every((v) => v.protocol === VERSION),
    'Wrong service release',
  )
  const report = {
    origin,
    version,
    revision,
    protocol: VERSION,
    fingerprint: build.fingerprint,
    active,
    statuses: { '/health': 200 },
  }
  for (const path of [
    '/version.json',
    '/build.json',
    '/lan',
    '/auth/status',
    '/api/ranked/status',
    '/api/ranked/leaderboard',
    '/api/profile',
    '/history',
    '/leaderboard',
  ]) {
    const res = await actual(path, path === '/api/profile' ? 401 : 200)
    requireValue(res.headers.get('Cache-Control')?.includes('no-store'), path + ' cache policy')
    const data = await res.json()
    if (path === '/lan')
      requireValue(
        data.public &&
          data.primary === domain &&
          data.port === 443 &&
          data.buildFingerprint === build.fingerprint &&
          Array.isArray(data.rooms),
        'Wrong discovery service',
      )
    if (path === '/auth/status') {
      requireValue(data.user === null && typeof data.enabled === 'boolean', 'Bad auth status')
      report.authEnabled = data.enabled
    }
    if (path === '/api/ranked/status')
      requireValue(Number.isInteger(data.queues?.ranked) && Number.isInteger(data.queues?.aram), 'Bad queue status')
    if (path === '/version.json')
      requireValue(data.version === version && data.fingerprint === build.fingerprint, 'Wrong marker')
    if (path === '/build.json') requireValue(JSON.stringify(data) === JSON.stringify(build), 'Build differs')
    report.statuses[path] = res.status
  }
  for (const path of ['/', '/play.html', '/privacy', '/sw.js']) {
    const res = await actual(path)
    const bytes = await res.bytes()
    if (path === '/sw.js') requireValue(sha(bytes) === build.worker, 'Service worker differs')
    else
      requireValue(
        res.headers.get('Content-Security-Policy') === (path === '/privacy' ? privacyCsp : csp),
        path + ' CSP differs',
      )
    report.statuses[path] = res.status
  }
  const files = flags.has('--assets')
    ? build.assets.slice()
    : ['index.html', 'play.html', 'assets/', 'models/', 'portraits/', 'voices/', 'audio/', 'fonts/'].map((p) =>
        build.assets.find((a) => a.path.startsWith(p)),
      )
  report.assets = files.length
  async function checkFiles() {
    while (files.length) {
      const { path, sha256 } = files.pop()
      const res = await actual('/' + path)
      requireValue(
        res.headers.get('Cache-Control') === staticCache('/' + path) && sha(await res.bytes()) === sha256,
        'Asset or cache mismatch at ' + path,
      )
    }
  }
  await Promise.all(Array.from({ length: 4 }, checkFiles))
  const partial = await request('/voices/bank.bin', { headers: { Range: 'bytes=0-7' } })
  requireValue(
    partial.status === 206 &&
      /^bytes 0-7\/\d+$/.test(partial.headers.get('Content-Range')) &&
      (await partial.bytes()).length === 8,
    'Media range unsupported',
  )
  console.log(JSON.stringify(report))
  if (!flip && !flags.has('--rooms')) return
  let original
  const hooks = {
    async flip(code) {
      original = code
      requireValue((await deployed(code)) === active, 'Original room lease missing')
      // Keep decoding each frame while the actual standby Worker deploys.
      const child = spawn(process.execPath, ['scripts/deploy-cf.mjs', '--rooms'], {
        cwd: root,
        stdio: ['ignore', 'inherit', 'inherit'],
      })
      const [exit] = await once(child, 'close')
      requireValue(exit === 0, 'Standby deployment failed')
    },
    async verifyNew(code) {
      const [a, b, state] = await Promise.all([deployed(original), deployed(code), health()])
      requireValue(
        a === active &&
          b === next &&
          state.lobby.active === next &&
          lobbyReady(state.lobby, initial.lobby.revision) &&
          state.rooms[next].revision === revision,
        'Allocation did not switch cleanly',
      )
    },
  }
  const rooms = await runRooms(origin, flip ? hooks : {})
  console.log(JSON.stringify({ ...rooms, active: (await health()).lobby.active }))
}
verify().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
