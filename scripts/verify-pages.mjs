import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
const root = process.env.SITE || 'https://www.stmharry.io/MilkyHonor/'
const expected = JSON.parse(readFileSync('dist/build.json', 'utf8'))
const stamp = '?release=' + expected.fingerprint
const fetchFile = async (path, query = stamp) => {
  const url = new URL(path + query, root)
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(18000) })
  if (r.status !== 200 || !r.url.startsWith(root)) throw Error(r.status + ' ' + r.url)
  return Buffer.from(await r.arrayBuffer())
}
const live = JSON.parse(await fetchFile('build.json'))
const identity = JSON.parse(await fetchFile('version.json', '?check=' + Date.now()))
if (identity.version !== expected.version || identity.fingerprint !== expected.fingerprint)
  throw Error('Stale client update marker')
if (live.revision !== expected.revision || live.fingerprint !== expected.fingerprint)
  throw Error('Still on ' + live.version + ' ' + live.revision)
const files = expected.assets.slice()
const index = files.find((e) => e.path === 'index.html')
files.push({ ...index, path: '' }, { path: 'sw.js', sha256: expected.worker })
async function verify() {
  while (files.length) {
    const { path, sha256 } = files.shift()
    const bytes = await fetchFile(path)
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error('Stale content ' + path)
  }
}
await Promise.all([verify(), verify(), verify()])
for (const [path, hash] of [
  ['play.html', index.sha256],
  ['', index.sha256],
]) {
  const body = await fetchFile(path, '')
  if (createHash('sha256').update(body).digest('hex') !== hash) throw Error('Default URL still stale ' + path)
}
const fallback = createHash('sha256')
  .update(await fetchFile('sw.js', ''))
  .digest('hex')
if (fallback !== expected.worker)
  console.warn(
    'The legacy bare sw.js URL is cached upstream. The client uses the verified release-specific URL. Old installations can launch play.html to migrate immediately.',
  )
console.log(
  'Verified',
  root,
  live.version,
  live.revision,
  expected.assets.length,
  'assets plus root and versioned worker, HTTP 200 and checksums including both plain launch URLs',
)
