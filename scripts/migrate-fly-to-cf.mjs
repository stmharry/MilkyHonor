import { parseArgs } from 'node:util'
import { check, exportBackup, MigrationError, readBackup } from './migration/backup.mjs'

const help = `Run with node --import tsx scripts/migrate-fly-to-cf.mjs
  export --source DIR --backup FILE [--tts]
  export --fly-app honor-of-naiwa --allow-fly-read --backup FILE [--tts]
  import --backup FILE [--previous FILE] [--dry-run]
  import --backup FILE [--previous FILE] --apply --sha256 HASH --confirm-drained

DIR is an offline /data snapshot. Use a fresh FILE in a private 0700 directory
outside the repository. The export contains private data, including signed
sessions. Preserve FILE and its printed SHA-256 separately for the next delta.
Only allow Fly reads with separate operator approval. Never deploy from here.
Import defaults to local verification. Provide AUTH_SESSION_SECRET via the
environment when sessions.bin is present. Before applying, stop new writes,
drain both services and obtain separate authorization. Use the verified hash.
Apply targets staging milky-db and milky-assets only. It requires cf 1.4.0,
CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, plus R2_ACCESS_KEY_ID and
R2_SECRET_ACCESS_KEY for objects (optional R2_SESSION_TOKEN). Supply these
through the environment, never as arguments. Re-run the same command after
an interrupted upload. Cutover and DNS changes are separate operations.`

async function run(args) {
  if (args.length === 1 && args[0] === '--help') return console.log(help)
  const command = args.shift()
  check(command === 'export' || command === 'import', 'Choose export or import. See --help.')
  const string = { type: 'string' }, flag = { type: 'boolean' }
  const options = command === 'export' ?
    { source: string, 'fly-app': string, 'allow-fly-read': flag, tts: flag } :
    { previous: string, 'dry-run': flag, apply: flag, sha256: string, 'confirm-drained': flag }
  const { values: v, tokens } = parseArgs({ args, options: { backup: string, ...options }, tokens: true })
  check(v.backup && new Set(tokens.map(t => t.name)).size === tokens.length, 'Use one --backup and no duplicate flags')
  if (command === 'export') {
    return exportBackup({ backup: v.backup, source: v.source, flyApp: v['fly-app'], allowFlyRead: v['allow-fly-read'], tts: v.tts })
  }
  check(v.apply ? !v['dry-run'] && v['confirm-drained'] && /^[0-9a-f]{64}$/.test(v.sha256) :
    !v['confirm-drained'], 'Apply requires --sha256 and --confirm-drained without --dry-run')
  const backup = readBackup(v.backup)
  if (v.sha256 !== undefined) check(backup.summary.sha256 === v.sha256, 'Unexpected backup digest')
  const { project } = await import('./migration/records.mjs')
  const { migrate } = await import('./migration/import.mjs')
  const load = snapshot => project(snapshot, snapshot.files.has('accounts/sessions/sessions.bin') ?
    process.env.AUTH_SESSION_SECRET : undefined)
  const next = load(backup)
  const prior = v.previous ? load(readBackup(v.previous)) : undefined
  const connect = v.apply ? (await import('./migration/staging.mjs')).staging : undefined
  return migrate(next, prior, { connect })
}

try {
  process.umask(0o077)
  const report = await run(process.argv.slice(2))
  if (report) console.log(JSON.stringify(report, null, 2))
} catch (error) {
  // Parser errors, subprocess errors, paths and remote payloads can all
  // contain private data. Only emit our fixed, non-interpolated messages.
  console.error(error instanceof MigrationError ? error.message : 'Migration failed. Check input, schema and permissions.')
  process.exitCode = 1
}
