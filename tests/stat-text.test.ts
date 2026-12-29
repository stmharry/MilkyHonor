import assert from 'node:assert/strict'
import test from 'node:test'
import { augments, capStats } from '../src/sim/augments.ts'
import { heroes } from '../src/sim/heroes.ts'
import { itemList, items } from '../src/sim/items/catalog.ts'
import { extraQuick } from '../src/ui/hud/bridge-quick.ts'
import { statText } from '../src/ui/stat-text.ts'

const span = (stat: string, value: string) => `<span class="ui-stat-text" data-stat="${stat}">${value}</span>`

test('the longest stat label owns the full bonus in each language', () => {
  for (const [stat, ...examples] of [
    ['ad', '物攻 +12', '35% AD', '物理伤害'],
    ['apen', '護甲穿透 +12', '+30 armor penetration', '物理穿透'],
    ['as', '攻速 +9%', 'Attack speed +9%', '攻击速度 +9%'],
    ['crit', '暴擊傷害 +33%', 'Crit damage +33%', '暴击率 +8%'],
    ['vamp', '普攻吸血 +5%', 'Spell vamp +15%', '全能吸血 +25%'],
    ['ap', '魔法傷害', 'Ability power', '55% 法强'],
    ['mpen', '法術穿透', 'Magic pen +36%', '法穿 +12'],
    ['hp', '治療', '15% max HP', '回血 4%'],
    ['mp', '法力 +250', '45 MP', '5% 最大法力'],
    ['armor', '護盾', 'Armor +30', '双防 +45'],
    ['mr', '魔防 +25', 'Magic resistance +25', '魔法抗性'],
    ['haste', '技能急速 +8', 'Skill Haste +8', '技能急速 +35'],
    ['ms', '移速 +0.15', 'Move speed +0.15', '移动速度 +15%'],
    ['tenacity', '韌性 +20%', 'Tenacity +20%', '韧性 +20%'],
    ['true', '真實傷害', 'True DMG', '真伤'],
  ]) {
    for (const value of examples) assert.equal(statText(value), span(stat, value))
  }
})

test('augments keep slot-specific haste and AP conversions in their own colors', () => {
  for (const bonus of [
    '一技能急速 +100',
    '二技能急速 +100',
    '一、二技能急速 +60',
    '+60 Q/E Haste',
    '+60 R Haste',
    '大招急速 +60',
  ]) {
    assert.equal(statText(bonus), span('haste', bonus))
  }
  assert.equal(
    statText('Gain 1 Skill Haste per 4 AP.'),
    'Gain ' + span('haste', '1 Skill Haste') + ' per ' + span('ap', '4 AP') + '.',
  )
  assert.equal(
    statText('每 4 法強獲得 1 點技能急速。'),
    '每 ' + span('ap', '4 法強') + '獲得 ' + span('haste', '1') + ' 點' + span('haste', '技能急速') + '。',
  )
})

test('passives and augments color flat cooldown changes without coloring buff durations', () => {
  assert.equal(statText('Q/E −1.0s'), 'Q/E ' + span('haste', '−1.0s'))
  assert.equal(statText('R 10s'), 'R 10s')
  assert.equal(
    statText('+40 Skill Haste. Q/E cooldowns −1.0s.'),
    span('haste', '+40 Skill Haste') + '. Q/E ' + span('haste', 'cooldowns −1.0s') + '.',
  )
  assert.equal(
    statText('Basics refund 1.25s from all skill cooldowns.'),
    'Basics refund ' + span('haste', '1.25s') + ' from all skill ' + span('haste', 'cooldowns') + '.',
  )
  assert.equal(
    statText('一、二技能冷卻各減 0.5 秒。'),
    '一、二技能' + span('haste', '冷卻') + '各減 ' + span('haste', '0.5 秒') + '。',
  )
  assert.equal(
    statText('大招冷却减少 10 秒。'),
    '大招' + span('haste', '冷却') + '减少 ' + span('haste', '10 秒') + '。',
  )
  assert.equal(statText('5s Skill Haste buff'), '5s ' + span('haste', 'Skill Haste') + ' buff')
  assert.equal(statText('技能急速 +8 5秒'), span('haste', '技能急速 +8') + ' 5秒')
  assert.equal(statText('技能急速 +8，持续 5 秒。'), span('haste', '技能急速 +8') + '，持续 5 秒。')
})

test('Dawn colors both refunds and Axe colors its stack cap but leaves the timer plain', () => {
  for (const i of [0, 1, 2]) {
    const dawn = statText(items.dawn.effect![i])
    const unit = i === 1 ? 's' : ' 秒'
    assert(dawn.includes(span('haste', '0.6' + unit)), dawn)
    assert(dawn.includes(span('haste', '1' + unit)), dawn)
    assert(dawn.includes(span('crit', ['暴擊', 'crit', '暴击'][i])), dawn)
    const axe = statText(items.axe.effect![i])
    assert(axe.includes(span('haste', '40')), axe)
    assert(!axe.includes(span('haste', '5' + unit)), axe)
  }
})

test('formulas distinguish the scaling coefficient from the damage or shield it produces', () => {
  assert.equal(statText('120 (+0.4 AP)'), span('ap', '120') + ' (' + span('ap', '+0.4 AP') + ')')
  assert.equal(
    statText('120 (+0.4 AP) physical damage'),
    span('ad', '120') + ' (' + span('ap', '+0.4 AP') + ') ' + span('ad', 'physical damage'),
  )
  assert.equal(
    statText('55 + 25% AD magic damage'),
    span('ap', '55') + ' ' + span('ad', '+ 25% AD') + ' ' + span('ap', 'magic damage'),
  )
  assert.equal(
    statText('230 + 65% 法強的護盾'),
    span('armor', '230') + ' ' + span('ap', '+ 65% 法強') + '的' + span('armor', '護盾'),
  )
  assert.equal(statText('55% 法强魔伤'), span('ap', '55% 法强') + span('ap', '魔伤'))
  assert.equal(
    statText('10% of your max HP as true damage'),
    span('hp', '10%') + ' of your ' + span('hp', 'max HP') + ' as ' + span('true', 'true damage'),
  )
})

test('short captions keep adjacent values and durations with the right label', () => {
  assert.equal(
    statText('+15% speed +20% tenacity'),
    span('ms', '+15% speed') + ' ' + span('tenacity', '+20% tenacity'),
  )
  assert.equal(statText('體型 +45% 血量 +38%'), '體型 +45% ' + span('hp', '血量 +38%'))
  assert.equal(statText('+400 蓝 · +20% 韧'), span('mp', '+400 蓝') + ' · ' + span('tenacity', '+20% 韧'))
  assert.equal(statText('+6% AS per hit ×10'), span('as', '+6% AS') + ' per hit ×10')
  assert.equal(statText('5.5s · 35MP'), '5.5s · ' + span('mp', '35MP'))
  assert.equal(
    statText('Grant a shield for 3s. 8s CD.'),
    'Grant a ' + span('armor', 'shield') + ' for 3s. ' + span('haste', '8s CD') + '.',
  )
  assert.equal(
    statText('移速提高 25%，冷卻 3 秒。'),
    span('ms', '移速') + '提高 ' + span('ms', '25%') + '，' + span('haste', '冷卻 3 秒') + '。',
  )
})

test('hero speed, recovery and item caps keep their values across the shipped phrasing', () => {
  assert.equal(statText('Swim 25% faster'), 'Swim ' + span('ms', '25% faster'))
  for (const s of ['回復傷害的 15%', '回复伤害的 15%']) assert.equal(statText(s), span('hp', s))
  assert.equal(statText('技能吸血各上限 55%'), span('vamp', '技能吸血') + '各上限 ' + span('vamp', '55%'))
  assert.equal(statText('Spell vamp cap at 55%'), span('vamp', 'Spell vamp') + ' cap at ' + span('vamp', '55%'))
})

test('English prose, unrelated numbers and identifiers are left alone', () => {
  const plain =
    'As fast as a dash. Read an ad, adapt, map, happy, healthy, stamp, vampiric, true, non-true damage. AD_2 APPS 45 gold.'
  assert.equal(statText(plain), plain)
})

function decode(html: string) {
  return html
    .replace(/<span class="ui-stat-text" data-stat="[a-z]+">([^<>]*)<\/span>/g, '$1')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&#13;', '\r')
    .replaceAll('&amp;', '&')
}

test('untrusted text is escaped once, including fake stat markup and entities', () => {
  const text = `</span><img src=x onerror="alert('HP')"> &lt; &#13;\r\n${span('ad', '35% AD')}`
  const html = statText(text)
  assert.doesNotMatch(html, /<img|onerror="|<\/span><\/span>/)
  assert.match(html, /&lt;\/span&gt;&lt;img src=x onerror=&quot;alert\(&#39;/)
  assert.equal(decode(html), text)
  assert.equal(statText('9'.repeat(50000) + ' AP'), '9'.repeat(50000) + ' ' + span('ap', 'AP'))
})

test('each generated item bonus keeps its label and value in one span', () => {
  for (const item of itemList) {
    for (const line of item.desc) {
      for (const bonus of line.split(' · ').slice(0, Object.keys(item.bonus).length)) {
        assert.match(statText(bonus), /^<span class="ui-stat-text" data-stat="[a-z]+">[^<]+<\/span>$/, bonus)
      }
    }
  }
})

test('hero, item, augment and compact captions round-trip in every locale', () => {
  const copy = [
    capStats,
    ...Object.values(heroes).flatMap((h) => [h.passive, ...h.skills].map((s) => s.desc)),
    ...itemList.map((item) => item.desc),
    ...Object.values(augments).map((card) => card.desc),
    ...Object.values(extraQuick),
  ]
  for (const words of copy) {
    for (const text of words) assert.equal(decode(statText(text)), text)
  }
})
