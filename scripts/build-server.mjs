import { build } from 'esbuild'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const dest = 'dist-server'
mkdirSync(dest, { recursive: true })
const file = dest + '/server.mjs'
const result = await build({
  metafile: true,
  entryPoints: ['server/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: file,
  banner: {
    js: "import { createRequire as nodeRequire } from 'node:module'; const require = nodeRequire(import.meta.url)",
  },
  // Use ws's portable JS path. No reliance on optional native add-ons on the host.
  define: { 'process.env.WS_NO_BUFFER_UTIL': '"1"', 'process.env.WS_NO_UTF_8_VALIDATE': '"1"' },
  external: ['bufferutil', 'utf-8-validate'],
})
copyFileSync('node_modules/ws/LICENSE', dest + '/LICENSE.ws')
copyFileSync('node_modules/uqr/LICENSE', dest + '/LICENSE.uqr')
// Ship notices for all dependencies actually bundled into the portable
// server, including the speech adapter's transport dependencies.
const packages = new Set()
for (const path of Object.keys(result.metafile.inputs)) {
  const match = path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)
  if (match) packages.add(match[1])
}
const notices = []
for (const root of [...packages].sort()) {
  const name = readdirSync(root).find((f) => /^(license|licence)(\..*)?$/i.test(f))
  const meta = JSON.parse(readFileSync(root + '/package.json'))
  // Some packages include the full grant in their README.
  const readme = readdirSync(root).find((f) => /^readme(\..*)?$/i.test(f))
  const grant = name
    ? readFileSync(root + '/' + name, 'utf8')
    : readme &&
      readFileSync(root + '/' + readme, 'utf8').match(/copyright[^]*? DEALINGS IN THE SOFTWARE\./i)?.[0]
  if (!grant) throw Error('No license found for ' + meta.name)
  notices.push(meta.name + ' ' + meta.version + '\n' + grant)
  if (meta.name === 'libopus-wasm') {
    notices.push(readFileSync(root + '/THIRD_PARTY_NOTICES.md', 'utf8'))
    notices.push('libopus 1.6.1\n' + readFileSync('server/LICENSE.opus', 'utf8'))
  }
  if (meta.name === 'opencc-js')
    notices.push(readFileSync(root + '/THIRD_PARTY_LICENSES.md', 'utf8'))
}
writeFileSync(dest + '/NOTICES.txt', notices.join('\n\n'))
const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex')
writeFileSync(dest + '/server.sha256', sha256 + '\n')
console.log('Built standalone Node host', sha256.slice(0, 16))
