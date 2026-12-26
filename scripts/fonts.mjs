// Static subsets of the licensed, split web fonts. Keep the offline install small
// even on devices with no Han glyphs in their system fonts.
import fs from 'node:fs'
import * as fontkit from 'fontkit'
import opentype from 'opentype.js'
import wawoff from 'wawoff2'
const dir = 'public/fonts'
fs.mkdirSync(dir, { recursive: true })
const library = 'node_modules/@fontsource-variable/'
for (const face of ['noto-sans-tc', 'noto-serif-tc', 'noto-sans-sc', 'cinzel'])
  fs.copyFileSync(library + face + '/LICENSE', dir + '/' + face + '-OFL.txt')
fs.copyFileSync(library + 'cinzel/files/cinzel-latin-wght-normal.woff2', dir + '/cinzel.woff2')
const source = fs
  .readdirSync('src', { recursive: true })
  .filter((x) => /\.(css|ts)$/.test(x))
  .map((file) => fs.readFileSync('src/' + file, 'utf8'))
  .join('')
const special =
  '奶蛙榮耀荣耀對戰對战單挑訓練場单挑训练场經典峽谷经典峡谷排位賽赛英雄選擇选择開始匹配進入開戰开始进入戰鬥出發英雄備战備戰闖關上陣加入房間創建連線區域網結算勝利失敗對決一血二連擊破三殺四五絕世天下無雙團滅造型商店銘文晶石房间设置設定音效說明帮助名字儲存恢復征召徵召禁用确认確認退出重玩'
const chars = (s) =>
  new Set((s.match(/[\p{Script=Han}\u3001-\u301f\uff01-\uff60]/gu) ?? []).map((c) => c.codePointAt(0)))
const base = chars(special + source + '，。？！、（）「」％：；【】《》～胖虎阿')
async function make(familyName, requested, weight, families) {
  const paths = new Map()
  for (const folder of families) {
    const root = library + folder + '/'
    const css = fs.readFileSync(root + 'index.css', 'utf8')
    for (const m of css.matchAll(/url\(([^)]+)\)[^}]+unicode-range: ([^;]+)/g)) {
      const ranges = m[2].split(',').map((s) =>
        s
          .trim()
          .slice(2)
          .split('-')
          .map((h) => parseInt(h, 16)),
      )
      const codes = [...requested].filter(
        (n) => !paths.has(n) && ranges.some(([a, b = a]) => n >= a && n <= b),
      )
      if (!codes.length) continue
      const font = fontkit.openSync(root + m[1]).getVariation({ wght: weight })
      for (const n of codes) {
        const g = font.glyphForCodePoint(n)
        if (!g.id) continue
        const p = new opentype.Path()
        for (const { command, args } of g.path.commands) p[command](...args)
        paths.set(
          n,
          new opentype.Glyph({
            name: 'uni' + n.toString(16).toUpperCase(),
            unicode: n,
            advanceWidth: g.advanceWidth,
            path: p,
          }),
        )
      }
    }
  }
  const missing = Array.from(requested).filter((n) => !paths.has(n))
  if (missing.length) console.warn(familyName, 'fallback', String.fromCodePoint(...missing))
  const glyphs = [
    new opentype.Glyph({ name: '.notdef', advanceWidth: 1000, path: new opentype.Path() }),
    ...Array.from(paths.entries())
      .sort(([a], [b]) => a - b)
      .map(([, p]) => p),
  ]
  const font = new opentype.Font({
    familyName,
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 880,
    descender: -120,
    glyphs,
    copyright: '2014-2021 Adobe. Modified for Honor of Milky. SIL Open Font License 1.1.',
  })
  const data = await wawoff.compress(new Uint8Array(font.toArrayBuffer()))
  fs.writeFileSync(dir + '/' + familyName + '.woff2', data)
  console.log(familyName, glyphs.length, 'glyphs', data.length, 'bytes')
}
await make('Cloudrise', base, 590, ['noto-sans-tc', 'noto-sans-sc'])
await make('Daybreak', chars(special + '西格瑪玛小粉豆鼠兔狗雞鸡貓猫魚鱼茶蛋奶瓶皮子屎祝賀'), 900, [
  'noto-serif-tc',
  'noto-sans-sc',
])
