import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import {
  account,
  cf,
  database,
  domain,
  git,
  health,
  json,
  prefix,
  project,
  query,
  read,
  requireValue,
  root,
  verifyAssets,
  version,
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
const owner = randomUUID()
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

async function deploy(unit) {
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
      JSON.stringify(config.domains ?? []) === JSON.stringify(unit === 'edge' ? [domain] : []) &&
      config.observability.enabled &&
      config.observability.traces.enabled,
    'Refusing a different Worker, binding or route',
  )
  if (unit === 'edge' && !dry) {
    const staged = verifyAssets(join(base, 'assets'), revision)
    requireValue(
      staged.fingerprint === build.fingerprint && config.env.STAGE.value === 'staging',
      'Wrong staged assets',
    )
  }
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
const lock = "key='WORKER_DEPLOY' AND value LIKE '" + owner + ":%'"
async function activeSlot() {
  const [row] = await query("SELECT value FROM runtime_state WHERE key='ACTIVE_ROOM_SLOT'")
  requireValue(['a', 'b'].includes(row?.value), 'Unknown active room slot')
  return row.value
}

async function rolling(active) {
  const spare = active === 'a' ? 'b' : 'a'
  const status = await health()
  const [leases] = await query(`SELECT count(*) AS n FROM room_leases
    WHERE slot='${spare}' AND expires > unixepoch()*1000`)
  requireValue(
    status.lobby.active === active && status.lobby.allocations?.[spare] === 0 && leases.n === 0,
    'Standby has not drained or allocation state changed. No Room Worker replaced.',
  )
  await deploy('rooms-' + spare)
  await health(
    (h) =>
      isNew(h.rooms[spare]) &&
      h.lobby.active === active &&
      h.rooms[spare].protocol === h.edge.protocol &&
      h.rooms[spare].protocol === h.lobby.protocol,
    90000,
  )
  const flipped = await query(`UPDATE runtime_state SET value='${spare}'
    WHERE key='ACTIVE_ROOM_SLOT' AND value='${active}'
    AND EXISTS (SELECT 1 FROM runtime_state WHERE ${lock})
    AND NOT EXISTS (SELECT 1 FROM room_leases WHERE slot='${spare}' AND expires > unixepoch()*1000)
    RETURNING value`)
  requireValue(flipped[0]?.value === spare, 'Lost deployment lock or standby is busy')
  await health((h) => h.lobby.active === spare && isNew(h.rooms[spare]), 30000)
  console.log('New rooms now use slot ' + spare.toUpperCase() + '. Existing allocations are unchanged.')
}

async function rollout() {
  const workers = await json('workers', 'scripts', 'search', '--name', prefix, '--per-page', '100')
  requireValue(Array.isArray(workers), 'Unknown Worker inventory')
  const exists = (unit) => workers.some((w) => w.name === prefix + unit)
  const bootstrap = !exists('edge')
  const active = await activeSlot()
  if (bootstrap) {
    requireValue(all, 'Use --all for the first deployment')
    const [row] = await query('SELECT count(*) AS n FROM room_leases WHERE expires > unixepoch()*1000')
    requireValue(!row.n, 'Cannot bootstrap with live rooms')
    // Establish the private binding graph before creating the sole HTTP route.
    if (!exists('lobby')) {
      await bundle('bootstrap')
      await deploy('lobby')
    }
    await bundle('staging')
    for (const slot of ['a', 'b']) await deploy('rooms-' + slot)
  } else {
    requireValue(['rooms-a', 'rooms-b', 'lobby'].every(exists), 'Incomplete existing Worker deployment')
    await bundle(target === '--edge' ? 'edge' : 'staging')
  }
  if (all || target === '--lobby') await deploy('lobby')
  if (frontend) await deploy('edge')
  if (frontend || target === '--lobby') {
    await health(
      (h) =>
        (!frontend || (isNew(h.edge) && h.buildFingerprint === build.fingerprint)) &&
        (target === '--edge' || isNew(h.lobby)) &&
        (!bootstrap || [h.rooms.a, h.rooms.b].every(isNew)),
      180000,
    )
  }
  if (rotating && !bootstrap) await rolling(active)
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
  revision = await git('rev-parse', 'HEAD')
  if (dry) {
    await migrate()
    if (all) {
      await bundle('bootstrap')
      await deploy('lobby')
    }
    await bundle(target === '--edge' ? 'edge' : 'staging')
    if (rotating) for (const slot of ['a', 'b']) await deploy('rooms-' + slot)
    if (all || target === '--lobby') await deploy('lobby')
    if (frontend) await deploy('edge')
    return
  }
  requireValue(!(await git('status', '--porcelain')), 'Commit staging changes before deployment')
  if (frontend) build = verifyAssets(join(root, 'dist'), revision)
  const info = await json('d1', 'get', database)
  requireValue(info.uuid === database && info.name === 'milky-db', 'Wrong staging database')
  await migrate()
  // An interrupted operator cannot strand the project permanently. Each
  // operation is bounded, and the switch also requires the original owner.
  const locked = await query(`INSERT INTO runtime_state(key,value)
    VALUES ('WORKER_DEPLOY','${owner}:' || (unixepoch()+3600))
    ON CONFLICT(key) DO UPDATE SET value=excluded.value
    WHERE cast(substr(value,38) AS integer) < unixepoch() RETURNING key`)
  requireValue(locked.length === 1, 'Another staging rollout holds the lock')
  try {
    await rollout()
  } finally {
    await query('DELETE FROM runtime_state WHERE ' + lock)
  }
  console.log('Verified ' + domain + ' v' + version + ' ' + revision.slice(0, 12))
}

main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
