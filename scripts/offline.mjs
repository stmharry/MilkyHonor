import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
const hash = (data) => createHash('sha256').update(data).digest('hex')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
let revision = 'local'
try {
  revision = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim()
} catch {}
// A navigation outside the old worker's precache recovers installations that
// are still served the original worker script by an intermediate CDN.
writeFileSync('dist/play.html', readFileSync('dist/index.html'))
const assets = readdirSync('dist', { recursive: true })
  .filter((path) => !['.nojekyll', 'sw.js', 'build.json'].includes(path) && statSync('dist/' + path).isFile())
  .sort()
  .map((path) => {
    const bytes = readFileSync('dist/' + path)
    return { path: path.replaceAll('\\', '/'), bytes: bytes.length, sha256: hash(bytes) }
  })
const fingerprint = hash(JSON.stringify(assets)).slice(0, 20)
const inventory = { version, revision, fingerprint, assets }
const sw = readFileSync('scripts/worker.js', 'utf8').replace('__INVENTORY__', JSON.stringify(inventory))
writeFileSync('dist/sw.js', sw)
writeFileSync('dist/build.json', JSON.stringify({ ...inventory, worker: hash(sw) }, null, 2) + '\n')
writeFileSync('dist/.nojekyll', '')
console.log(
  'Offline v' + version,
  fingerprint,
  assets.length,
  'files',
  assets.reduce((s, a) => s + a.bytes, 0),
  'bytes',
)
