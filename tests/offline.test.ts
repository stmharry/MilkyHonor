import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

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
  const generate = () => {
    execFileSync(process.execPath, [resolve('scripts/offline.mjs')], { cwd })
    return ['build.json', 'sw.js'].map((name) => readFileSync(join(dist, name), 'utf8'))
  }
  const clean = generate()
  assert(clean.every((text) => text.includes('audio/sound.mp3')))
  mkdirSync(join(dist, 'audio/.private'))
  const junk = ['.DS_Store', 'audio/.DS_Store', 'audio/.private/clip.mp3', 'audio/Thumbs.db', 'desktop.ini']
  for (const path of junk) writeFileSync(join(dist, path), 'metadata')
  assert.deepEqual(generate(), clean)
  for (const path of junk) assert(!existsSync(join(dist, path)), path)
  assert(existsSync(join(dist, '.nojekyll')))
})
