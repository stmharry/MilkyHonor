import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import endings from '../src/view/endings.json' with {type:'json'}
import coreMusic from '../src/view/core-music.json' with { type: 'json' }
import {hasHeroVoice} from '../src/art/voices.ts'
const core = new Set([...coreMusic,...Object.keys(endings), 'sfx-sprite'].map((id) => 'audio/' + id + '.mp3'))
const hash = (data) => createHash('sha256').update(data).digest('hex')
const onDemand = (path) =>
  /^models\/showcase\/[a-z]+\.glb$/.test(path) || (/^audio\/[^/]+\.mp3$/.test(path) && !core.has(path))
const asset = (path, bytes) => ({
  path, bytes: bytes.length, sha256: hash(bytes),
  ...(onDemand(path) ? { optional: true } : {}),
})
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
let revision
try {
  revision = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim()
} catch {
  // Docker builds can omit both Git and the checkout metadata.
  revision = [process.env.GIT_REV, process.env.GITHUB_SHA]
    .map((value) => value?.trim().toLowerCase())
    .find((value) => /^[a-f0-9]{40}$/.test(value)) ?? 'local'
}
// Compute the identity from the unstamped document to avoid hashing a value
// into itself. Re-running this step on an existing build must be idempotent.
const html = readFileSync('dist/index.html', 'utf8').replace(
  /<meta name="milky-build" content="[a-f0-9]{20}">/,
  '',
)
const worker = readFileSync('scripts/worker.js', 'utf8')
// Vite copies desktop metadata from public/. A single unservable file
// makes the worker reject the entire offline update. Prune it only in dist/.
function* siteFiles(prefix = '') {
  for (const entry of readdirSync('dist/' + prefix, { withFileTypes: true })) {
    const path = prefix + entry.name
    if (path === '.nojekyll') continue
    if (entry.name.startsWith('.') || /^(?:thumbs\.db|ehthumbs\.db|desktop\.ini)$/i.test(entry.name)) {
      rmSync('dist/' + path, { recursive: true, force: true })
    } else if (entry.isDirectory()) yield* siteFiles(path + '/')
    else if (entry.isFile()) yield path
  }
}
// Only source clips belong in the bank, even when reusing a previous dist.
const bank = 'voices/bank.bin'
rmSync('dist/' + bank, { force: true })
const clips = []
const assets = [...siteFiles()]
  .filter((path) => !['sw.js', 'build.json', 'version.json', 'index.html', 'play.html'].includes(path))
  .filter((path)=>{
    const voice=/^voices\/([a-z]+)\/[\w-]+\.mp3$/.exec(path)
    if (!voice || hasHeroVoice(voice[1])) return true
    // Vite copies the entire public directory. Omit uncurated recordings
    // from the generated site, LAN archive, offline bank and its inventory.
    rmSync('dist/'+path)
    return false
  })
  .sort()
  .map((path) => {
    const bytes = readFileSync('dist/' + path)
    if (path.startsWith('voices/') && path.endsWith('.mp3')) {
      if (!bytes.length) throw Error('Empty voice clip ' + path)
      clips.push(bytes)
    }
    return asset(path, bytes)
  })
if (clips.length) {
  // The inventory order and byte lengths double as the bank's index.
  const bytes = Buffer.concat(clips)
  writeFileSync('dist/' + bank, bytes)
  assets.push(asset(bank, bytes))
}
const fingerprint = hash(JSON.stringify([version, hash(html), hash(worker), assets])).slice(0, 20)
const stamped = html.replace('</head>', '<meta name="milky-build" content="' + fingerprint + '"></head>')
if (stamped === html) throw Error('Missing HTML head for the client build identity')
// The alternate entry remains available to clients with an older worker.
for (const path of ['index.html', 'play.html']) {
  const bytes = Buffer.from(stamped)
  writeFileSync('dist/' + path, bytes)
  assets.push(asset(path, bytes))
}
const inventory = { version, revision, fingerprint, assets }
// Keep the 30-second update probe independent of the full asset inventory.
const identity = Buffer.from(JSON.stringify({ version, fingerprint }))
writeFileSync('dist/version.json', identity)
assets.push(asset('version.json', identity))
const sw = worker.replace('__INVENTORY__', JSON.stringify(inventory))
writeFileSync('dist/sw.js', sw)
writeFileSync('dist/build.json', JSON.stringify({ ...inventory, worker: hash(sw) }, null, 2) + '\n')
writeFileSync('dist/.nojekyll', '')
console.log(
  'Offline v' + version,
  fingerprint,
  assets.length,
  'files',
  assets.reduce((s, a) => s + a.bytes, 0),
  'bytes, including',
  assets.filter(a => a.optional).reduce((s,a)=>s+a.bytes,0),
  'on demand',
)
