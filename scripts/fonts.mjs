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
  .concat(fs.readFileSync('server/privacy.ts', 'utf8'))
  .join('')
const special =
  '房間觀戰房间观战紀錄记录房號輸入擲骰掷骰開房开房單中大亂鬥单中大乱斗治療神壇神坛祭壇候補候补重抽共享電腦隊友拋骰' +
  '奶蛙榮耀荣耀對戰對战單挑訓練場单挑训练场經典峽谷经典峡谷排位賽赛英雄選擇选择開始匹配進入開戰开始进入戰鬥出發英雄備战備戰闖關上陣加入房間創建連線區域網結算勝利失敗對決一血二連擊破三殺四五絕世天下無雙團滅造型商店銘文晶石房间设置設定音效說明帮助名字儲存恢復征召徵召禁用确认確認退出重玩'
const chars = (s) =>
  new Set((s.match(/[\p{Script=Han}\u3001-\u301f\uff01-\uff60]/gu) ?? []).map((c) => c.codePointAt(0)))
// On kiosk TVs without CJK system fonts, include common surnames and
// nickname characters in addition to the localised interface.
const names =
  '陳陈林黃黄張张李王吳吴劉刘蔡楊杨許许鄭郑謝谢洪郭邱曾廖賴赖徐周葉叶蘇苏莊庄呂吕江何蕭萧羅罗高潘簡简朱鍾钟彭游詹胡施沈余趙赵盧卢梁顏颜柯孫孙魏翁戴范方宋鄧邓杜傅曹薛程丁錢钱馮冯唐安馬马袁于董韓韩陸陆紀纪卓石' +
  '一二三四五六七八九十零百千萬万壹貳參肆伍陸柒捌玖拾測试测試研究發夏令營营國国灣湾臺台廣广州市港澳京深圳民阿胖虎哥姊姐弟妹爸媽妈寶宝貝贝乖帥帅美麗丽豪宇翔明傑杰志偉伟俊君雅芸婷怡欣嘉哲涵瑋玮柏浩凱凯睿辰佑宏廷曉晓月朵星飛飞羽鯊鲨豚熊獅狮鹿鴨鸭兔蝦虾鵝鹅鯨鲸鵬鹏珊瑚島嶼岛屿橘櫻樱莓桃梨蘋苹瓜果菜豆米糰团糯餅饼餃饺仙貓猫咪喵汪龍龙蝸蜗蛤蛋仔萌呆喔嘿哈鳥鸟鎚錘锤噗旺白糖絨绒小南北東东西陽阳晴雪霜雲云煙烟竹風风霧雾松森海洋浪潮泡光輝辉影劍剑帆鷹鹰酷神學学霸芋圓圆丸煎勇者'
const base = chars(special + source + names + '，。？！、（）「」％：；【】《》～')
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
// The small title face arrives before the full UI on a slow first load.
const loading = fs.readFileSync('src/loading.ts', 'utf8')
await make('Daybreak', chars(special + loading + '西格瑪玛小粉豆鼠兔狗雞鸡貓猫魚鱼茶蛋奶瓶皮子屎祝賀'), 900, [
  'noto-serif-tc',
  'noto-sans-sc',
])
