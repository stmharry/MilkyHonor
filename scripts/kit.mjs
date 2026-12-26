// A portable, offline LAN host. Include only inventoried runtime assets, the
// single bundled host, launcher and licenses. Never archive the working tree.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { strToU8, zipSync } from 'fflate'

const load = (path) => JSON.parse(readFileSync(path, 'utf8'))
const sha = (data) => createHash('sha256').update(data).digest('hex')
const { version, engines } = load('package.json')
const client = load('dist/build.json')
assert.equal(client.version, version, 'Rebuild the client before packaging')
const base = 'MilkyHonor-' + version
const folder = 'test-results/distribution/'
const files = Object.create(null)
const add = (name, contents) => {
  assert(!name.startsWith('/') && !name.includes('..') && !name.includes('\\'))
  const path = base + '/' + name
  assert(!Object.hasOwn(files, path))
  files[path] = typeof contents === 'string' ? strToU8(contents) : contents
}
const runtime = (path, hash) => {
  const data = readFileSync(path)
  if (hash) assert.equal(sha(data), hash, 'Rebuild stale file ' + path)
  add(path, data)
}
for (const asset of client.assets) runtime('dist/' + asset.path, asset.sha256)
runtime('dist/build.json')
runtime('dist/sw.js', client.worker)
runtime('dist-server/server.mjs', readFileSync('dist-server/server.sha256', 'utf8').trim())
for (const name of ['LICENSE.uqr', 'LICENSE.ws', 'NOTICES.txt', 'server.sha256'])
  runtime('dist-server/' + name)
runtime('scripts/host.mjs')
runtime('CHANGELOG.md')
runtime('docs/sound-credits.md')
add('LICENSE.three', readFileSync('node_modules/three/LICENSE'))
const start = 'node scripts/host.mjs --no-build'
add(
  'package.json',
  JSON.stringify(
    {
      name: 'milky-honor-lan',
      version,
      private: true,
      type: 'module',
      engines,
      scripts: { lan: start, start },
    },
    null,
    2,
  ) + '\n',
)
add('START.txt', readFileSync('scripts/lan-start.txt', 'utf8').replaceAll('{{VERSION}}', version))
const file = base + '.zip'
mkdirSync(folder, { recursive: true })
const bytes = zipSync(files, { level: 0, mtime: new Date(2000, 0, 1) })
writeFileSync(folder + file, bytes)
writeFileSync(folder + file + '.sha256', sha(bytes) + '  ' + file + '\n')
console.log(folder + file, Object.keys(files).length, 'files', bytes.byteLength, 'bytes', sha(bytes))
