// Static subsets of the licensed, split web fonts. Keep the offline install small
// even on devices with no Han glyphs in their system fonts.
import fs from 'node:fs'
import * as fontkit from 'fontkit'
import opentype from 'opentype.js'
import wawoff from 'wawoff2'
const dir = 'public/fonts'
fs.mkdirSync(dir, { recursive: true })
const library = 'node_modules/@fontsource-variable/'
const sans = ['noto-sans-tc', 'noto-sans-sc']
const serif = ['noto-serif-tc', 'noto-serif-sc']
for (const face of [...sans, ...serif, 'cinzel'])
  fs.copyFileSync(library + face + '/LICENSE', dir + '/' + face + '-OFL.txt')
fs.copyFileSync(library + 'cinzel/files/cinzel-latin-wght-normal.woff2', dir + '/cinzel.woff2')

// Display text can come from any translation, including data-driven ranks,
// hero names and skill titles. Collect the entire UI vocabulary for both faces.
const source = fs
  .readdirSync('src', { recursive: true })
  .filter((x) => /\.(css|[jt]sx?|json|html)$/.test(x))
  .map((file) => fs.readFileSync('src/' + file, 'utf8'))
  .concat(fs.readFileSync('server/privacy.ts', 'utf8'), fs.readFileSync('index.html', 'utf8'))
  .join('')
const chars = (s) =>
  new Set((s.match(/[\p{Script=Han}\u3001-\u301f\uff01-\uff60]/gu) ?? []).map((c) => c.codePointAt(0)))
// On kiosk TVs without CJK system fonts, include common surnames and
// nickname characters in addition to the localised interface.
const names =
  '陳陈林黃黄張张李王吳吴劉刘蔡楊杨許许鄭郑謝谢洪郭邱曾廖賴赖徐周葉叶蘇苏莊庄呂吕江何蕭萧羅罗高潘簡简朱鍾钟彭游詹胡施沈余趙赵盧卢梁顏颜柯孫孙魏翁戴范方宋鄧邓杜傅曹薛程丁錢钱馮冯唐安馬马袁于董韓韩陸陆紀纪卓石' +
  '一二三四五六七八九十零百千萬万壹貳參肆伍陸柒捌玖拾測试测試研究發夏令營营國国灣湾臺台廣广州市港澳京深圳民阿胖虎哥姊姐弟妹爸媽妈寶宝貝贝乖帥帅美麗丽豪宇翔明傑杰志偉伟俊君雅芸婷怡欣嘉哲涵瑋玮柏浩凱凯睿辰佑宏廷曉晓月朵星飛飞羽鯊鲨豚熊獅狮鹿鴨鸭兔蝦虾鵝鹅鯨鲸鵬鹏珊瑚島嶼岛屿橘櫻樱莓桃梨杏仁蘋苹瓜果菜豆米糰团糯餅饼餃饺仙貓猫咪喵汪龍龙蝸蜗蛤蛋仔萌呆喔嘿哈鳥鸟鎚錘锤噗旺白糖絨绒小南北東东西陽阳晴雪霜雲云煙烟竹風风霧雾松森海洋浪潮泡光輝辉影劍剑帆鷹鹰酷神學学霸芋圓圆丸煎勇者'
// Retain the few legacy glyphs no longer present in the source.
const base = chars(source + names + '創拋闖，。？！、（）「」％：；【】《》～')
const display = chars(source + '創拋闖賀')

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
        if (!g.id || !g.path.commands.length) continue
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
  if (missing.length) throw new Error(familyName + ' missing glyphs ' + String.fromCodePoint(...missing))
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
    copyright: '2014-2021 Adobe. Modified for Honor of Naiwa. SIL Open Font License 1.1.',
  })
  const data = await wawoff.compress(new Uint8Array(font.toArrayBuffer()))
  fs.writeFileSync(dir + '/' + familyName + '.woff2', data)
  console.log(familyName, glyphs.length, 'glyphs', data.length, 'bytes')
}
await make('Cloudrise', base, 590, sans)
await make('Daybreak', display, 900, serif)
