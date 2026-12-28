import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { create, type Font } from 'fontkit'
import { ranks } from '../src/meta/profile.ts'
import { heroes } from '../src/sim/heroes.ts'

function readFont(path: string) {
  const font = create(readFileSync(path))
  assert('hasGlyphForCodePoint' in font)
  return font
}

const display = readFont('public/fonts/Daybreak.woff2')

test('Daybreak covers CJK text throughout the offline UI, privacy page and launch screen', () => {
  assert.equal(display.familyName, 'Daybreak')
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(css|[jt]sx?|json|html)$/.test(file))
    .map((file) => 'src/' + file)
  const required = new Set<string>()
  for (const file of [...files, 'server/privacy.ts', 'index.html']) {
    const text = readFileSync(file, 'utf8')
    for (const [char] of text.matchAll(/[\p{Script=Han}\u3001-\u301f\uff01-\uff60]/gu)) required.add(char)
  }
  const missing = [...required].filter((char) => !display.hasGlyphForCodePoint(char.codePointAt(0)!))
  assert.deepEqual(missing, [], 'Run npm run fonts for missing Daybreak glyphs ' + missing.join(''))
})

test('Daybreak has visible outlines for both locales’ headings, ranks and hero labels', () => {
  const headings = [
    '指南 技能 氏族 功 帳 雲端同步 青銅 白銀 黃金 鉑金 鑽石 星耀 最強王者 排位賽 線上 對戰',
    '指南 技能 氏族 功 账号 云端同步 青铜 白银 黄金 铂金 钻石 星耀 最强王者 排位赛 线上 对战',
    ...ranks.flat(),
    ...Object.values(heroes).flatMap((hero) => [...hero.name, ...hero.title]),
  ]
  for (const char of new Set(headings.join('').match(/\p{Script=Han}/gu))) {
    const glyph = display.glyphForCodePoint(char.codePointAt(0)!)
    assert(glyph.id && glyph.path.commands.length, 'Missing Daybreak outline for ' + char)
  }
})

// Look up just the Fontsource slice for this character. Slice numbers can
// change between releases, so look them up by their published Unicode ranges.
function serifSource(root: string, code: number) {
  const css = readFileSync(root + 'index.css', 'utf8')
  for (const [, file, ranges] of css.matchAll(/url\(([^)]+)\)[^}]+unicode-range: ([^;]+)/g)) {
    for (const [, start, end = start] of ranges.matchAll(/U\+([\da-f]+)(?:-([\da-f]+))?/gi)) {
      if (parseInt(start, 16) <= code && code <= parseInt(end, 16)) {
        return readFont(root + file).getVariation({ wght: 900 })
      }
    }
  }
  assert.fail('No Noto Serif source for ' + String.fromCodePoint(code))
}

test('Traditional and Simplified glyphs come from licensed Noto Serif outlines', () => {
  for (const [face, char] of [
    ['noto-serif-tc', '戰'],
    ['noto-serif-sc', '战'],
  ]) {
    const root = 'node_modules/@fontsource-variable/' + face + '/'
    assert.deepEqual(readFileSync('public/fonts/' + face + '-OFL.txt'), readFileSync(root + 'LICENSE'))
    const code = char.codePointAt(0)!
    // Conversion changes quadratic curves to cubic but preserves contour starts.
    const contours = (font: Font) =>
      font
        .glyphForCodePoint(code)
        .path.commands.filter((c) => c.command === 'moveTo')
        .map((c) => c.args)
    const expected = contours(serifSource(root, code))
    assert(expected.length > 0)
    assert.deepEqual(contours(display), expected, char + ' should use ' + face)
  }
})

test('Daybreak leaves Latin lettering to Cinzel', () => {
  const cinzel = readFont('public/fonts/cinzel.woff2')
  for (const char of 'HonorOfNaiwa') {
    const code = char.codePointAt(0)!
    assert(cinzel.hasGlyphForCodePoint(code))
    assert(!display.hasGlyphForCodePoint(code))
  }
})
