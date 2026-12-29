import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

test('room discovery is network-only and optional on a disconnected root install', async () => {
  const source = readFileSync('scripts/worker.js', 'utf8')
  const directory = 'https://arena.test/lan'
  for (const scope of ['https://arena.test/', 'https://arena.test/MilkyHonor/']) {
    let handle!: (event: { request: Request; respondWith: (r: Promise<Response>) => void }) => void
    const requests: string[] = []
    const self = {
      registration: { scope },
      addEventListener(type: string, listener: typeof handle) {
        if (type === 'fetch') handle = listener
      },
    }
    runInNewContext(source, {
      self,
      URL,
      Response,
      __INVENTORY__: { revision: 'next', fingerprint: 'worker', assets: [] },
      async fetch(request: Request) {
        requests.push(request.url)
        if (requests.length === 2) throw new TypeError('disconnected')
        return Response.json({ rooms: requests.length === 1 ? ['1234'] : [] })
      },
    })
    const get = (url: string, method = 'GET') => {
      let result: Promise<Response> | undefined
      handle({
        request: new Request(url, { method }),
        respondWith: (r) => {
          result = r
        },
      })
      return result
    }
    assert.equal(get(directory, 'POST'), undefined)
    assert.equal(get(directory + '/extra'), undefined)
    if (scope.endsWith('/MilkyHonor/')) {
      assert.equal(get(directory), undefined)
      assert.equal(get(scope + 'lan'), undefined)
      assert.equal(requests.length, 0)
      continue
    }
    assert.deepEqual(await (await get(directory)!).json(), { rooms: ['1234'] })
    const offline = await get(directory)!
    assert.equal(offline.status, 204)
    assert.equal(await offline.text(), '')
    assert.deepEqual(await (await get(directory)!).json(), { rooms: [] })
    assert.equal(requests.length, 3)
  }
})

test('showcase models are release-specific on-demand assets in both inventories', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'offline-models-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const dist = join(cwd, 'dist')
  mkdirSync(join(cwd, 'scripts'))
  copyFileSync('scripts/worker.js', join(cwd, 'scripts/worker.js'))
  writeFileSync(join(cwd, 'package.json'), '{"version":"test"}')
  mkdirSync(join(dist, 'models/showcase'), { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<head></head>')
  const path = 'models/showcase/mai.glb'
  const bytes = Buffer.from([0x67, 0x6c, 0x54, 0x46, 0, 0xff])
  const generate = () => {
    writeFileSync(join(dist, path), bytes)
    execFileSync(process.execPath, [resolve('scripts/offline.mjs')], { cwd })
    const { assets, fingerprint } = JSON.parse(readFileSync(join(dist, 'build.json'), 'utf8'))
    const optional = assets.filter((asset: { optional?: boolean }) => asset.optional)
    assert.deepEqual(optional, [{
      path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), optional: true,
    }])
    assert(readFileSync(join(dist, 'sw.js'), 'utf8').includes(JSON.stringify(optional[0])))
    return fingerprint
  }
  const first = generate()
  bytes[5] = 0xfe
  assert.notEqual(generate(), first)
})

test('Finder and Explorer metadata never change the offline inventory or worker', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'offline-assets-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const dist = join(cwd, 'dist')
  mkdirSync(join(cwd, 'scripts'))
  copyFileSync('scripts/worker.js', join(cwd, 'scripts/worker.js'))
  writeFileSync(join(cwd, 'package.json'), '{"version":"test"}')
  mkdirSync(join(dist, 'audio'), { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<head></head>')
  writeFileSync(join(dist, 'audio/sound.mp3'), 'sound')
  // Exercise the actual portrait and voice allowlist with the newest roster entry.
  mkdirSync(join(dist, 'portraits'))
  mkdirSync(join(dist, 'voices/mai'), { recursive: true })
  const mai = ['portraits/mai.webp', 'voices/mai/select.mp3', 'voices/mai/ultimate-2.mp3']
  for (const path of mai) copyFileSync(join('public', path), join(dist, path))
  const generate = () => {
    execFileSync(process.execPath, [resolve('scripts/offline.mjs')], { cwd })
    return ['build.json', 'sw.js'].map((name) => readFileSync(join(dist, name), 'utf8'))
  }
  const clean = generate()
  assert(clean.every((text) => text.includes('audio/sound.mp3')))
  for (const path of mai) assert(clean.every((text) => text.includes(path)), path)
  mkdirSync(join(dist, 'audio/.private'))
  const junk = ['.DS_Store', 'audio/.DS_Store', 'audio/.private/clip.mp3', 'audio/Thumbs.db', 'desktop.ini']
  for (const path of junk) writeFileSync(join(dist, path), 'metadata')
  assert.deepEqual(generate(), clean)
  for (const path of junk) assert(!existsSync(join(dist, path)), path)
  assert(existsSync(join(dist, '.nojekyll')))
})
