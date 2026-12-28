import { tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { glyphs, single, type PadLayout } from './control/pad.ts'

export function padName(layout: PadLayout, id = '') {
  const lang = prefs.lang
  if (layout === 'pair') return tx(lang, 'Joy-Con 雙手', 'Joy-Con pair', 'Joy-Con 双手')
  if (layout === 'switch') return /pro controller|2009/i.test(id) ? 'Switch Pro' : 'Joy-Con (L/R)'
  if (single(layout)) return 'Joy-Con (' + (layout === 'left' ? 'L' : 'R') + ')'
  if (layout === 'sony') return 'PlayStation'
  return tx(lang, '手把', 'Gamepad', '手柄')
}
export function padGuide(layout: PadLayout) {
  const l = prefs.lang
  const t = (tw: string, en: string, cn = tw) => tx(l, tw, en, cn)
  const g = glyphs(layout)
  const key = (label: string) => '<kbd>' + label + '</kbd>'
  const row = (label: string, ...keys: string[]) =>
    '<div><span>' + label + '</span><b>' + keys.map(key).join(' ') + '</b></div>'
  const part = (title: string, html: string) => '<section><h3>' + title + '</h3>' + html + '</section>'
  const sticks = single(layout)
    ? t(
        '橫握手把，搖桿移動及瞄準。圖示依照實體按鍵上的字樣。',
        'Hold sideways. Use the stick to move and aim. Match the marks printed on the buttons.',
        '横握手柄，摇杆移动及瞄准。图标对应实体按钮上的字样。',
      )
    : t(
        '左搖桿移動，右搖桿瞄準。右搖桿回中時瞄向移動方向。',
        'Move with the left stick and aim with the right. Center the right stick to aim along your movement.',
        '左摇杆移动，右摇杆瞄准。右摇杆回中时瞄向移动方向。',
      )
  return (
    '<p class="pad-note">' +
    sticks +
    ' ' +
    t(
      '按住技能瞄準，放開施放。',
      'Hold a skill to aim and release to cast.',
      '按住技能瞄准，松开施放。',
    ) +
    '</p><div class="pad-map">' +
    part(
      t('對戰', 'Battle', '对战'),
      row(t('普攻', 'Attack'), g.attack) +
        row(t('技能一、二、大招', 'Skill 1 / 2 / Ult'), g.q, g.e, g.r) +
        row(t('取消瞄準', 'Cancel aim', '取消瞄准'), g.cancel) +
        row(t('補刀、推塔', 'Last hit / Tower', '补刀、推塔'), g.last, g.push) +
        row(t('召喚、恢復', 'Spell / Heal', '召唤、恢复'), g.spell, g.heal) +
        row(t('回城、裝備', 'Recall / Gear', '回城、装备'), g.recall, g.active) +
        row(t('戰績、設定、技能', 'Scores / Settings / Skills', '战绩、设置、技能'), g.board),
    ) +
    part(
      t('裝備商店', 'Shop', '装备商店'),
      row(t('快買一、二', 'Quick buys', '快买一、二'), g.quickBuy1, g.quickBuy2) +
        row(t('開關商店', 'Toggle shop', '开关商店'), g.shop) +
        row(t('切換分類', 'Categories', '切换分类'), g.prev, g.next) +
        row(t('首排篩屬性', 'Filter from row 1', '首排筛属性'), '↑', '↔', g.ok) +
        row(
          t('選擇／換裝', 'Item / Swap', '选择／换装'),
          single(layout) ? t('搖桿', 'Stick', '摇杆') : '↕ ↔',
        ) +
        row(
          t('買入、售出、換裝', 'Trade', '买入、卖出、换装'),
          g.ok,
          ...(single(layout) ? [] : [g.attack.split(' / ')[0]]),
        ) +
        row(t('預購', 'Pre-order', '预购'), g.order) +
        row(t('裝備欄', 'Inventory', '装备栏'), g.inventory),
    ) +
    part(
      t('選單', 'Menus', '菜单'),
      row(t('移動游標', 'Move focus', '移动光标'), '↔', '↕') +
        row(t('選擇、輸入', 'Select / Type', '选择、输入'), g.ok) +
        row(t('音量、選項', 'Sliders / Lists', '音量、选项'), '↔') +
        row(t('分頁、分類', 'Tabs / Filters', '分页、分类'), g.prev, g.next) +
        row(t('開始、準備、再戰', 'Play / Ready / Again', '开始、准备、再战'), g.shop) +
        row(t('返回、關閉', 'Back / Close', '返回、关闭'), g.back) +
        row(t('大廳換英雄', 'Cycle heroes on Home', '大厅换英雄'), g.prev, g.next) +
        row(t('技能、重擲', 'Skills / Reroll', '技能、重掷'), g.order),
    ) +
    '</div><p class="pad-note">' +
    t(
      '右搖桿可捲動內容。按返回可結束輸入。裝滿六件時，選裝備欄，再向上選擇換裝。',
      'Scroll with the right stick. Back ends text entry. With six items, open the inventory and press up for swaps.',
      '右摇杆可滚动内容。按返回可结束输入。装满六件时，选装备栏，再向上选择换装。',
    ) +
    '</p>'
  )
}
