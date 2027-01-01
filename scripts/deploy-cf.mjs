import { join } from 'node:path'
import {
  account,
  cf,
  database,
  domain,
  git,
  health,
  json,
  lobbyReady,
  localProtocol,
  prefix,
  project,
  query,
  read,
  requireValue,
  rollForward,
  root,
  stagingDomain,
  stagingInventory,
  updateMode,
  verifyAssets,
  version,
  withDeploymentLock,
} from './cf-project.mjs'

const usage = 'node scripts/deploy-cf.mjs (--all|--edge|--lobby|--rooms) [--dry-run]'
const args = process.argv.slice(2)
const dry = args.includes('--dry-run')
const targets = args.filter((a) => a !== '--dry-run')
const [target] = targets
const all = target === '--all'
const frontend = all || target === '--edge'
const rotating = all || target === '--rooms'
const output = join(project, '.cloudflare/output/v1')
let revision
let mode
let build

async function bundle(next) {
  if (next === mode) return
  console.log('Building ' + next + ' Workers')
  await cf(['build', '--mode', next], { print: true })
  const config = read(join(output, 'config.json'))
  requireValue(config.settings.accountId === account && config.buildContext.mode === next, 'Unexpected build target')
  mode = next
}

async function deploy(unit, fence) {
  const name = prefix + unit
  const base = join(output, 'workers', unit === 'edge' ? 'default' : name)
  const config = read(join(base, 'worker.config.json'))
  requireValue(
    config.name === name &&
      !config.workersDev &&
      !config.previewUrls &&
      !config.routes?.length &&
      config.env.DB.id === database &&
      (!config.env.BUCKET || config.env.BUCKET.name === 'milky-assets') &&
      JSON.stringify(config.domains ?? []) === JSON.stringify(unit === 'edge' ? [domain, stagingDomain] : []) &&
      (unit !== 'edge' || config.env.STAGE?.value === 'production') &&
      config.observability.enabled &&
      config.observability.traces.enabled,
    'Refusing a different Worker, binding or route',
  )
  if (unit === 'lobby') {
    requireValue(
      config.exports?.QueueDO?.storage === 'sqlite' &&
        config.env.QUEUE_MODE?.value === (process.env.QUEUE_MODE === 'regional' ? 'regional' : 'global'),
      'Missing queue storage or unexpected matchmaking mode',
    )
  }
  if (unit === 'edge') {
    const { tsImport } = await import('tsx/esm/api')
    const { assetHeaders, workerRoutes } = await tsImport('../workers/asset-policy.ts', import.meta.url)
    requireValue(JSON.stringify(config.assets?.runWorkerFirst) === JSON.stringify(workerRoutes), 'Wrong assets routing')
    const staged = verifyAssets(join(base, 'assets'), revision, assetHeaders(build))
    requireValue(staged.fingerprint === build.fingerprint, 'Wrong staged assets')
  }
  if (!dry) await fence.renew()
  const start = performance.now()
  await cf(
    [
      'deploy',
      '--mode',
      mode,
      '--prebuilt',
      '--worker',
      name,
      '--no-provision',
      ...updateMode(unit),
      '--message',
      'v' + version + ' ' + revision.slice(0, 12),
      ...(dry ? ['--dry-run'] : []),
    ],
    { print: true },
  )
  console.log(name, dry ? 'dry run' : 'uploaded', Math.round(performance.now() - start), 'ms')
}

async function migrate() {
  await cf(['d1', 'migrations', 'apply', database, '--dir', 'migrations', ...(dry ? ['--dry-run'] : [])], {
    print: true,
  })
}

const isNew = (status) => status.version === version && status.revision === revision
async function activeSlot() {
  const [row] = await query("SELECT value FROM runtime_state WHERE key='ACTIVE_ROOM_SLOT'")
  requireValue(['a', 'b'].includes(row?.value), 'Unknown active room slot')
  return row.value
}

async function leases(slot) {
  const [row] = await query(`SELECT count(*) AS n FROM room_leases
    WHERE slot='${slot}' AND expires > unixepoch()*1000`)
  return row.n
}

async function flip(active, spare, lock) {
  const flipped = await query(`UPDATE runtime_state SET value='${spare}'
    WHERE key='ACTIVE_ROOM_SLOT' AND value='${active}'
    AND EXISTS (SELECT 1 FROM runtime_state WHERE ${lock})
    AND NOT EXISTS (SELECT 1 FROM room_leases WHERE slot='${spare}' AND expires > unixepoch()*1000)
    RETURNING value`)
  requireValue(flipped[0]?.value === spare, 'Lost deployment lock or standby is busy')
  console.log('New rooms now use slot ' + spare.toUpperCase() + '. Existing allocations are unchanged.')
}

async function rollout({ bootstrap, hasLobby }, protocol, fence) {
  const upload = (unit) => deploy(unit, fence)
  const active = await activeSlot()
  if (!bootstrap) {
    await bundle(target === '--edge' ? 'edge' : 'production')
    return rollForward(
      { target, active, revision, protocol, fingerprint: build?.fingerprint },
      { probe: health, leases, upload, flip: (from, to) => flip(from, to, fence.lock) },
    )
  }
  const [row] = await query('SELECT count(*) AS n FROM room_leases WHERE expires > unixepoch()*1000')
  requireValue(row.n === 0, 'Cannot bootstrap with live rooms')
  // Only a brand-new site lacks the public edge needed to verify private
  // services separately. Establish the binding graph before exposing HTTP.
  if (!hasLobby) {
    await bundle('bootstrap')
    await upload('lobby')
  }
  await bundle('production')
  for (const slot of ['a', 'b']) await upload('rooms-' + slot)
  await upload('lobby')
  await upload('edge')
  await health(
    (h) =>
      [h.edge, h.lobby, h.rooms.a, h.rooms.b].every((unit) => isNew(unit) && unit.protocol === protocol) &&
      h.buildFingerprint === build.fingerprint &&
      lobbyReady(h.lobby, revision) &&
      h.lobby.active === active,
    900_000,
  )
}

async function main() {
  if (args.length === 1 && target === '--help') return console.log(usage)
  requireValue(
    targets.length === 1 &&
      new Set(args).size === args.length &&
      ['--all', '--edge', '--rooms', '--lobby'].includes(target),
    usage,
  )
  requireValue((await cf(['--version'])) === '1.4.0', 'Run npm ci for cf 1.4.0')
  const protocol = localProtocol()
  revision = await git('rev-parse', 'HEAD')
  if (frontend) build = verifyAssets(join(root, 'dist'), revision)
  if (dry) {
    await migrate()
    if (all) {
      await bundle('bootstrap')
      await deploy('lobby')
    }
    await bundle(target === '--edge' ? 'edge' : 'production')
    if (rotating) for (const slot of ['a', 'b']) await deploy('rooms-' + slot)
    if (all || target === '--lobby') await deploy('lobby')
    if (frontend) await deploy('edge')
    return
  }
  requireValue(!(await git('status', '--porcelain')), 'Commit changes before deployment')
  const info = await json('d1', 'get', database)
  requireValue(info.uuid === database && info.name === 'milky-db', 'Wrong Cloudflare database')
  const inspect = async () =>
    stagingInventory(await json('workers', 'scripts', 'search', '--name', prefix, '--per-page', '100'))
  const inventory = await inspect()
  if (inventory.bootstrap) {
    requireValue(all, 'Use --all for the first deployment')
    // The mutex must exist even on an empty database. This idempotent DDL
    // creates no application data. Migration 0001 seeds the active slot.
    await query('CREATE TABLE IF NOT EXISTS runtime_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)')
  }
  await withDeploymentLock(query, migrate, async (fence) => {
    // A concurrent bootstrap may have completed between inspection and lock.
    await rollout(inventory.bootstrap ? await inspect() : inventory, protocol, fence)
  })
  console.log('Verified ' + domain + ' v' + version + ' ' + revision.slice(0, 12))
}

main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
