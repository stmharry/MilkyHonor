import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'

test('all game menus use custom choices, switches and sliders', () => {
  for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts')) continue
    const source = readFileSync('src/' + file, 'utf8')
    assert.doesNotMatch(source, /<select\b|createElement\(\s*['"`]select['"`]/i, file)
    assert.doesNotMatch(source, /\btype\s*=\s*['"`]?(?:range|checkbox)\b/i, file)
  }
})

test('installed shell requests landscape orientation', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  assert.equal(manifest.orientation, 'landscape')
})
