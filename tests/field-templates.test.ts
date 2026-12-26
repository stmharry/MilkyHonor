import assert from 'node:assert/strict'
import test from 'node:test'
import * as lines from '../src/broadcast/field-lines.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'
import { tx } from '../src/i18n.ts'

for (const l of ['tw', 'en', 'cn'] as const) {
  const a = tx(l, '藍方奶蛙', 'Blue Milky Frog', '蓝方奶蛙')
  const b = tx(l, '紅方奶蛙', 'Red Milky Frog', '红方奶蛙')
  const caster = tx(l, '阿志的奶蛙', 'Ace on Milky Frog', '阿志的奶蛙')
  const skill = tx(l, '六期越繳越多', 'Six Easy Painments', '六期越缴越多')
  const item = tx(l, '十萬伏特電奶刀', '100,000-Volt Milk Knife', '十万伏特电奶刀')
  const camp = tx(l, '藍增益', 'blue buff', '蓝增益')
  const lane = tx(l, '發育路', 'Farm', '发育路')

  function check(pool: string[], minimum: number, ...facts: string[]) {
    assert.ok(pool.length >= minimum, pool[0])
    const seen = new Set<string>()
    for (const line of pool) {
      assert.equal(plainLine(line), line)
      assert.ok(line.length <= (l === 'en' ? 85 : 32), line)
      const words = line.toLowerCase().replace(/[\p{P}\s]/gu, '')
      assert.ok(!seen.has(words), line)
      seen.add(words)

      // Verify the copy itself, independently of the supplied names.
      let copy = line
      for (const fact of facts) {
        assert.equal(copy.split(fact).length, 2, line)
        copy = copy.replace(fact, '')
      }
      assert.doesNotMatch(copy, /undefined|null|NaN|\d|%|\b(?:tea|straw|cup)s?\b|茶|吸管|杯/i)
      if (l === 'en') {
        assert.doesNotMatch(copy, /\p{Script=Han}/u)
        assert.match(copy, /[a-z]/i)
        assert.match(line, /[.!?]$/)
      } else {
        assert.doesNotMatch(copy, /[a-z]/i)
        assert.match(copy, /\p{Script=Han}/u)
        assert.match(line, /[。！？]$/)
        assert.doesNotMatch(copy, l === 'tw' ? /[这开闪线头抢买谁疗战]/ : /[這開閃線頭搶買誰療戰]/)
      }
    }
  }

  test(`${l} casts and purchases preserve the caster, copied skill and full item name`, () => {
    const casts = lines.cast.map((say) => say(l, caster, skill))
    check(casts, 10, caster, skill)
    for (const line of casts)
      assert.doesNotMatch(line, /\b(?:hits?|lands?|kills?|heals?|saves?)\b|命中|打中|擊殺|击杀|治療|治疗/i)
    check(
      lines.buy.map((say) => say(l, a, item)),
      10,
      a,
      item,
    )
  })

  test(`${l} clutch calls name the action without declaring a save or escape`, () => {
    const recalls = lines.recall.map((say) => say(l, a))
    const flashes = lines.flash.map((say) => say(l, a))
    const heals = lines.heal.map((say) => say(l, a))
    for (const pool of [recalls, flashes, heals]) {
      check(pool, 7, a)
      for (const line of pool)
        assert.doesNotMatch(line, /saved|escaped|health back up|back at base|救回|逃掉|血量拉起|回城成功/i)
    }
    for (const line of recalls) assert.match(line, /recall|回城/i)
    for (const line of flashes) assert.match(line, /flash|閃|闪/i)
    for (const line of heals) assert.match(line, /heal|治療|治疗/i)
  })

  test(`${l} fights distinguish mirror picks and keep changing health and participant counts`, () => {
    check(
      lines.duel.map((say) => say(l, a, b)),
      10,
      a,
      b,
    )
    for (const hp of [1, 27])
      check(
        lines.chase.map((say) => say(l, a, b, hp)),
        10,
        a,
        b,
        `${hp}%`,
      )
    for (const n of [3, 10])
      check(
        lines.fight.map((say) => say(l, a, b, n)),
        10,
        a,
        b,
        String(n),
      )
  })

  test(`${l} camp calls distinguish clears from steals and lane reads name the meeting`, () => {
    const clears = lines.clear.map((say) => say(l, a, camp))
    const steals = lines.steal.map((say) => say(l, a, camp))
    const meetings = lines.meeting.map((say) => say(l, lane))
    check(clears, 7, a, camp)
    check(steals, 7, a, camp)
    check(meetings, 18, lane)
    const stolen = /steal|stolen|搶|抢|偷/i
    for (const line of clears) assert.doesNotMatch(line, stolen)
    for (const line of steals) assert.match(line, stolen)
    for (const line of meetings) assert.match(line, /waves|minions|兵/i)
  })
}
