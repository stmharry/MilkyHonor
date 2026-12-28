import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { matchStage } from '../src/ui/orient.ts'

test('all game menus use custom choices, switches and sliders', () => {
  for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts')) continue
    const source = readFileSync('src/' + file, 'utf8')
    assert.doesNotMatch(source, /<select\b|createElement\(\s*['"`]select['"`]/i, file)
    assert.doesNotMatch(source, /\btype\s*=\s*['"`]?(?:range|checkbox)\b/i, file)
  }
})

test('installed shell allows portrait browsing and retains its original app identity', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  assert.equal(manifest.orientation, 'any')
  assert.equal(manifest.id, './')
  assert.equal(manifest.name, '奶蛙榮耀 · Honor of Naiwa')
})

test('browsing stays upright until a queue, lobby, draft or battle starts', () => {
  for (const page of ['home', 'battlefields', 'wardrobe', 'prep', 'rank', 'result']) {
    assert.equal(matchStage(page, false), false, page)
    assert.equal(matchStage(page, true), true, page + ' while queued')
  }
  for (const page of ['lobby', 'draft', 'aram-draft', 'battle'])
    assert.equal(matchStage(page, false), true, page)
  for (const queued of [false, true]) {
    assert.equal(matchStage(undefined, queued), false)
    assert.equal(matchStage('broadcast', queued), false)
  }
})
