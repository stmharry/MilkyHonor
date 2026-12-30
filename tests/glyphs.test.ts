import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { create } from 'fontkit'

test('offline UI font covers both Chinese locales, including glyphs in control labels', () => {
  const font = create(readFileSync('public/fonts/Cloudrise.woff2'))
  assert('hasGlyphForCodePoint' in font)
  const missing = new Set<string>()
  // The match-card fixtures exercise player handles on WebKit without system CJK fonts.
  for (const glyph of '杏仁小满') {
    if (!font.hasGlyphForCodePoint(glyph.codePointAt(0)!)) missing.add(glyph)
  }
  const sources = readdirSync('src', { encoding: 'utf8', recursive: true }).map((file) => 'src/' + file)
  for (const name of [...sources, 'server/privacy.ts']) {
    if (!/\.(ts|css)$/.test(name)) continue
    const source = readFileSync(name, 'utf8')
    for (const [glyph] of source.matchAll(/[\p{Script=Han}\u3001-\u301f\uff01-\uff60]/gu)) {
      if (!font.hasGlyphForCodePoint(glyph.codePointAt(0)!)) missing.add(glyph)
    }
  }
  assert.deepEqual([...missing], [], 'Run npm run fonts for new glyphs ' + [...missing].join(''))
})
