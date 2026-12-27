import assert from 'node:assert/strict'
import test from 'node:test'
import { exits, leadChanges, overlords, solos, towers, tyrants } from '../src/broadcast/banter.ts'
import * as aram from '../src/broadcast/copy/aram.ts'
import { styleOf } from '../src/broadcast/copy/pool.ts'
import { Headlines } from '../src/broadcast/headlines.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'
import { tr, tx } from '../src/i18n.ts'

function check(line: string, ...facts: string[]) {
  assert.equal(plainLine(line), line)
  assert.doesNotMatch(line, /[!！·]|[。.,，]{2}/u)
  assert.match(line, /[。.?？]$/u)
  for (const fact of facts) assert.equal(line.split(fact).length, 2, line)
}

function distinct(lines: string[]) {
  return new Set(lines.map((line) => line.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))).size
}

for (const lang of ['tw', 'en', 'cn'] as const) {
  const road = tx(lang, '發育路', 'Farm', '发育路')
  const team = tx(lang, '藍方', 'Blue', '蓝方')
  const boss = tx(lang, '主宰', 'Overlord')

  test(lang + ' varies the facts even with no reaction or award', () => {
    const booth = new Headlines(lang, 149)
    const kills = Array.from({ length: 20 }, () => booth.kill('Nova', 'River', '', '', 'calm'))
    assert.equal(distinct(kills), kills.length)
    for (const line of kills) {
      check(line, 'Nova', 'River')
      assert.doesNotMatch(line, /賞金|赏金|bounty/i)
      assert.ok(line.length <= (lang === 'en' ? 55 : 27), line)
    }
    const lanes = Array.from({ length: 6 }, () => booth.tower('Nova', road, ''))
    const secure = Array.from({ length: 6 }, () => booth.objective('Nova', boss, false, ''))
    const leads = Array.from({ length: 6 }, () => booth.lead(team, 731, false, ''))
    for (const pool of [lanes, secure, leads]) assert.equal(distinct(pool), pool.length)
    for (const line of lanes) check(line, 'Nova', road)
    for (const line of secure) check(line, 'Nova', boss)
    for (const line of leads) check(line, team, '731')
    check(booth.tower('Nova', '', ''), 'Nova')
    const steals = Array.from({ length: 4 }, () => booth.objective('Nova', boss, true, ''))
    for (const line of steals) {
      assert.match(line, /搶|抢|steal|stole/i)
      assert.ok((line.match(/[！!]/g) ?? []).length <= 1, line)
      assert.ok(line.includes('Nova') && line.includes(boss), line)
    }
  })

  test(lang + ' reads stacked awards in order with a pause and preserves signature lines', () => {
    const booth = new Headlines(lang, 149)
    const triple = tx(lang, '三殺', 'Triple kill', '三杀')
    const ace = tx(lang, '團滅', 'Ace', '团灭')
    const tail = tx(lang, '先看兵線！', 'Watch the wave!', '先看兵线！')
    const spoken = tx(lang, '先看兵線。', 'Watch the wave.', '先看兵线。')
    for (const separator of [tx(lang, '！', '! '), ' · ', tx(lang, '。', '. ')]) {
      for (let i = 0; i < 10; i++) {
        const line = booth.kill('Nova', 'River', triple + separator + ace, tail, 'hype', true)
        check(line, 'Nova', 'River', triple, ace, spoken)
        assert.ok(line.includes(triple + tx(lang, '，', ', ') + ace), line)
        assert.ok(line.endsWith(spoken), line)
      }
    }
    assert.ok(booth.kill('Nova!', 'River', triple, tail, 'playful').includes('Nova!'))
  })

  test(lang + ' keeps routine speech measured with full ticker reactions', () => {
    const booth = new Headlines(lang, 149)
    for (const line of [...exits, ...aram.picks])
      check(booth.kill('Nova', 'River', '', tr(lang, line), 'tense'), 'Nova', 'River')
    for (const line of towers) check(booth.tower('Nova', road, tr(lang, line)), 'Nova')
    const tyrant = tx(lang, '暴君', 'Tyrant')
    for (const line of tyrants) check(booth.objective('Nova', tyrant, false, tr(lang, line)), 'Nova')
    for (const line of overlords) check(booth.objective('Nova', boss, false, tr(lang, line)), 'Nova')
    for (const line of leadChanges.concat(aram.lead))
      check(booth.lead(team, 731, false, tr(lang, line)), team, '731')
    for (const pool of [exits, solos, towers, tyrants, overlords]) {
      const lines = pool.map((row) => tr(lang, row))
      for (const line of lines) check(line)
      for (const style of ['tactics', 'roast', 'banter'])
        assert.ok(distinct(pool.filter((row) => styleOf(row) === style).map((row) => tr(lang, row))) >= 4)
    }
    assert.ok(distinct(aram.picks.map((row) => tr(lang, row))) >= 12)
    assert.ok(distinct(aram.lead.map((row) => tr(lang, row))) >= 6)
  })
}
