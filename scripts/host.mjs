// One command even from a fresh checkout. Nothing imported here needs npm.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const npm = (...args) => {
  const call = process.env.npm_execpath
  if (call) execFileSync(process.execPath, [call, ...args], { stdio: 'inherit' })
  else
    execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    })
}
const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
function sources() {
  const hash = createHash('sha256')
  const paths = [
    'index.html',
    'vite.config.ts',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'scripts/worker.js',
    'scripts/offline.mjs',
    'scripts/build-server.mjs',
  ]
  for (const dir of ['src', 'server', 'public'])
    for (const name of readdirSync(dir, { recursive: true })) {
      const file = dir + '/' + name
      if (statSync(file).isFile()) paths.push(file)
    }
  for (const file of paths.sort()) hash.update(file + '\0' + digest(file) + '\0')
  return hash.digest('hex')
}

const installer = process.argv.includes('--install')
const skip = process.argv.includes('--no-build')
const stamp = 'dist-server/build.json'
const complete =
  existsSync('dist-server/server.mjs') && existsSync('dist/index.html') && existsSync('dist/build.json')
if (skip && !complete) throw Error('Missing dist or dist-server. Run npm run lan to build both.')
if (!skip) {
  const signature = sources()
  let ready = false
  if (complete && existsSync(stamp) && !installer) {
    try {
      const prev = JSON.parse(readFileSync(stamp))
      const inventory = JSON.parse(readFileSync('dist/build.json'))
      ready =
        prev.signature === signature &&
        prev.client === digest('dist/build.json') &&
        prev.server === digest('dist-server/server.mjs') &&
        inventory.worker === digest('dist/sw.js') &&
        inventory.assets.every((a) => a.sha256 === digest('dist/' + a.path))
    } catch {
      /* incomplete or corrupted previous build */
    }
  }
  if (!ready) {
    const { dependencies, devDependencies } = JSON.parse(readFileSync('package.json'))
    if (
      Object.keys({ ...dependencies, ...devDependencies }).some(
        (name) => !existsSync('node_modules/' + name + '/package.json'),
      )
    ) {
      npm('ci', '--include=dev', '--no-audit', '--no-fund')
    }
    npm('run', 'build')
    npm('run', 'build:server')
    writeFileSync(
      stamp,
      JSON.stringify({
        signature,
        client: digest('dist/build.json'),
        server: digest('dist-server/server.mjs'),
      }) + '\n',
    )
  } else console.log('Client and room server are current.')
}

if (installer) {
  const { install } = await import('./install-host.mjs')
  await install(process.argv.includes('--tailscale'))
} else {
  const { startHost } = await import('../dist-server/server.mjs')
  const { server } = startHost()
  if (process.platform === 'darwin') {
    // Hold an idle-sleep assertion only while the host runs. -w covers hard
    // termination as well, so an orphan cannot keep the Mac awake.
    server.once('listening', () => {
      const awake = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' })
      awake.once('error', () => console.warn('Unable to start caffeinate. Keep this Mac awake during play.'))
      server.once('close', () => awake.kill('SIGTERM'))
    })
  }
}
