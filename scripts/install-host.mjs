// Linux user service for the optional always-on host. The MacBook launcher
// doesn't require systemd, Tailscale, git credentials or administrator access.
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { setTimeout as wait } from 'node:timers/promises'

const call = (file, ...args) => execFileSync(file, args, { encoding: 'utf8', timeout: 30000 }).trim()
const ctl = (...args) => call('systemctl', '--user', ...args)
const serve = () => JSON.parse(call('tailscale', 'serve', 'status', '--json') || '{}')
const service = 'milky-honor.service'
const marker = '# Managed by MilkyHonor scripts/install-host.mjs'
const text = (file) => readFileSync(file, 'utf8')
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const portOf = (value) => {
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error('Choose a port between 1024 and 65535')
  return port
}
const literal = (path) =>
  '"' + path.replaceAll('%', '%%').replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"'
export const serviceUnit = (port) => `${marker}
[Unit]
Description=Honor of Milky private LAN rooms
After=network.target

[Service]
Type=simple
WorkingDirectory=%h/.local/share/milky-honor/host/current
ExecStart=${literal(process.execPath)} server.mjs
Environment=HOST=0.0.0.0 PORT=${port} DIST=dist QR=0 NODE_ENV=production UV_THREADPOOL_SIZE=3
Restart=on-failure
RestartSec=3
TimeoutStopSec=12
NoNewPrivileges=true
RestrictSUIDSGID=true
LockPersonality=true
RestrictRealtime=true
UMask=0077
MemoryHigh=768M
MemoryMax=1G

[Install]
WantedBy=default.target
`

async function check(base, revision, fingerprint) {
  const request = async (path) => {
    const r = await fetch(new URL(path, base), {
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    })
    if (r.status !== 200) throw Error('HTTP ' + r.status)
    return r.json()
  }
  const [health, inventory] = await Promise.all([request('/health'), request('/build.json')])
  if (!health.ok || inventory.revision !== revision || inventory.fingerprint !== fingerprint)
    throw Error('Wrong build on ' + base)
}
async function health(base, inventory) {
  let last
  for (let i = 0; i < 25; i++) {
    try {
      await check(base, inventory.revision, inventory.fingerprint)
      return
    } catch (e) {
      last = e
      await wait(300)
    }
  }
  throw last
}
async function vacant(port) {
  const probe = createServer()
  probe.listen(port, '0.0.0.0')
  await once(probe, 'listening')
  await new Promise((ok) => probe.close(ok))
}
function switchLink(file, value) {
  const staged = file + '-' + randomUUID()
  symlinkSync(value, staged)
  renameSync(staged, file)
}
function replace(file, value) {
  const staged = file + '-' + randomUUID()
  writeFileSync(staged, value, { flag: 'wx', mode: 0o600 })
  renameSync(staged, file)
}

// Never reset Serve or change another service. Compare the entire configuration
// around the one new listener and reject existing or public Funnel routes.
export function tailPlan(config, name, port, target) {
  const key = name + ':' + port
  const route = config.Web?.[key]
  const occupied = Object.keys(config.Web ?? {}).filter((s) => s.endsWith(':' + port))
  if (config.AllowFunnel?.[key]) throw Error('Target listener is public. Choose a different TAILSCALE_PORT.')
  const expected = { Handlers: { '/': { Proxy: target } } }
  const exact =
    occupied.length === 1 &&
    isDeepStrictEqual(config.TCP?.[port], { HTTPS: true }) &&
    isDeepStrictEqual(route, expected)
  if (!exact && (occupied.length || config.TCP?.[port]))
    throw Error('Tailscale listener already occupied. Choose a different TAILSCALE_PORT.')
  const next = structuredClone(config)
  ;(next.TCP ??= {})[port] = { HTTPS: true }
  ;(next.Web ??= {})[key] = expected
  return { key, exact, next }
}

export async function install(withTailnet) {
  if (process.platform !== 'linux')
    throw Error('Use npm run lan on a Mac. Persistent installation requires Linux systemd.')
  const port = portOf(process.env.PORT ?? 7865)
  const tlsPort = portOf(process.env.TAILSCALE_PORT ?? 9445)
  const target = 'http://127.0.0.1:' + port
  const data = join(homedir(), '.local', 'share', 'milky-honor', 'host')
  const current = join(data, 'current')
  const unitDir = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'systemd', 'user')
  const file = join(unitDir, service)
  const oldUnit = existsSync(file) ? text(file) : null
  const oldLink = lstatSync(current, { throwIfNoEntry: false }) ? readlinkSync(current) : null
  const oldState = ctl('show', service, '--property=LoadState', '--value')
  if (
    (oldUnit !== null && (!oldUnit.startsWith(marker + '\n') || !lstatSync(file).isFile())) ||
    (oldUnit === null && oldState !== 'not-found')
  )
    throw Error('Refusing to replace an unmanaged systemd service')
  if (oldLink && !resolve(data, oldLink).startsWith(data + '/releases/'))
    throw Error('Unexpected host symlink')
  const name = withTailnet
    ? JSON.parse(call('tailscale', 'status', '--json')).Self.DNSName.replace(/\.$/, '')
    : ''
  if (withTailnet && (!name || tlsPort === port))
    throw Error('Tailscale needs a local DNS name and a separate HTTPS port')
  const plan = withTailnet ? tailPlan(serve(), name, tlsPort, target) : undefined
  const inventory = JSON.parse(text('dist/build.json'))
  const release = hash('dist-server/server.mjs')
  if (release !== text('dist-server/server.sha256').trim() || hash('dist/sw.js') !== inventory.worker)
    throw Error('Build changed. Rebuild before deploying.')
  for (const a of inventory.assets)
    if (hash('dist/' + a.path) !== a.sha256) throw Error('Bad asset ' + a.path)
  const id = hash('dist/build.json').slice(0, 20) + '-' + release.slice(0, 16)
  const dest = join(data, 'releases', id)
  const spec = serviceUnit(port)
  const active = ctl('show', service, '--property=ActiveState', '--value') === 'active'
  const enabled =
    oldUnit !== null && ctl('show', service, '--property=UnitFileState', '--value') === 'enabled'
  if (!active || !oldUnit?.includes('PORT=' + port + ' ')) await vacant(port)
  if (!existsSync(dest)) {
    const staged = dest + '.new-' + randomUUID()
    mkdirSync(staged, { recursive: true, mode: 0o700 })
    cpSync('dist', join(staged, 'dist'), { recursive: true })
    for (const path of ['server.mjs', 'server.sha256', 'LICENSE.ws', 'LICENSE.uqr', 'NOTICES.txt'])
      copyFileSync('dist-server/' + path, join(staged, path))
    const { createGameServer } = await import(join(staged, 'server.mjs'))
    const candidate = createGameServer(join(staged, 'dist'))
    try {
      candidate.server.listen(0, '127.0.0.1')
      await once(candidate.server, 'listening')
      await check(
        'http://127.0.0.1:' + candidate.server.address().port,
        inventory.revision,
        inventory.fingerprint,
      )
    } finally {
      await candidate.close()
    }
    renameSync(staged, dest)
  }
  if (
    hash(join(dest, 'server.mjs')) !== release ||
    hash(join(dest, 'dist/build.json')) !== hash('dist/build.json')
  )
    throw Error('Corrupted installed release')
  if (oldLink !== dest || spec !== oldUnit || !active || !enabled) {
    if (active) {
      const previous = Number(oldUnit?.match(/ PORT=(\d+) /)?.[1])
      if (!previous) throw Error('Unknown service port')
      const r = await fetch('http://127.0.0.1:' + previous + '/lan', { signal: AbortSignal.timeout(3000) })
      const { rooms } = await r.json()
      if (rooms.some((room) => room.phase !== 'finished' || room.players > 0))
        throw Error('Active rooms detected. Wait for them to end before deploying.')
    }
    mkdirSync(unitDir, { recursive: true })
    chmodSync(data, 0o700)
    try {
      switchLink(current, dest)
      replace(file, spec)
      ctl('daemon-reload')
      ctl('enable', service)
      ctl('restart', service)
      await health(target, inventory)
    } catch (e) {
      console.error('Startup failed. Restoring previous service.')
      // A malformed candidate may never have loaded. Its failed stop must
      // not prevent the files and symlink from being restored.
      if (!enabled && ctl('show', service, '--property=UnitFileState', '--value') === 'enabled')
        ctl('disable', service)
      if (ctl('show', service, '--property=ActiveState', '--value') !== 'inactive') ctl('stop', service)
      if (oldLink) switchLink(current, oldLink)
      else if (existsSync(current)) unlinkSync(current)
      if (oldUnit !== null) replace(file, oldUnit)
      else if (existsSync(file)) unlinkSync(file)
      ctl('daemon-reload')
      if (active) ctl('start', service)
      throw e
    }
  }
  await check(target, inventory.revision, inventory.fingerprint)
  console.log('Ready', service, 'v' + inventory.version, inventory.revision)
  const lan = await (await fetch(target + '/lan')).json()
  console.log('LAN', lan.urls[0], lan.urls[0] + '?spectate=1')
  if (plan) {
    if (!plan.exact) {
      if (!isDeepStrictEqual(plan, tailPlan(serve(), name, tlsPort, target)))
        throw Error('Serve routes changed. Retry.')
      console.log(call('tailscale', 'serve', '--bg', '--https=' + tlsPort, target))
      if (!isDeepStrictEqual(serve(), plan.next))
        throw Error('Unexpected Tailscale configuration after publish. Inspect tailscale serve status.')
    }
    const site = 'https://' + plan.key + '/'
    await health(site, inventory)
    console.log('Tailnet', site, site + '?spectate=1', 'wss://' + plan.key + '/ws')
  }
}
