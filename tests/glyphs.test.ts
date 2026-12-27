import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { create } from 'fontkit'

test('offline UI font covers both Chinese locales, including glyphs in control labels', () => {
  const font = create(readFileSync('public/fonts/Cloudrise.woff2'))
  assert('hasGlyphForCodePoint' in font)
  const missing = new Set<string>()
  for (const name of readdirSync('src', { encoding: 'utf8', recursive: true })) {
    if (!/\.(ts|css)$/.test(name)) continue
    const source = readFileSync('src/' + name, 'utf8')
    for (const [glyph] of source.matchAll(/[\p{Script=Han}\u3001-\u301f\uff01-\uff60]/gu)) {
      if (!font.hasGlyphForCodePoint(glyph.codePointAt(0)!)) missing.add(glyph)
    }
  }
  assert.deepEqual([...missing], [], 'Run npm run fonts for new glyphs ' + [...missing].join(''))
})
