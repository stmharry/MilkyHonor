import assert from 'node:assert/strict'
import test from 'node:test'
import { side } from '../src/broadcast/analysis.ts'
import { Headlines } from '../src/broadcast/headlines.ts'
import { Reporter } from '../src/broadcast/reporter.ts'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import type { Callout, Highlight, Timeline } from '../src/broadcast/types.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'
import { tr, tx } from '../src/i18n.ts'
import { report } from '../src/meta/report.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { items } from '../src/sim/items/catalog.ts'
import type { Frame, Lang } from '../src/sim/types.ts'

function match(lang: Lang, mode: 'classic' | 'aram' = 'classic') {
  const frame = new Game({
    mode,
    seed: 17,
    players: [
      { team: 0, lane: 'mid', hero: 'frog', name: 'Nova', spell: 'flash' },
      { team: 1, lane: 'mid', hero: 'cat', name: 'River', spell: 'flash' },
      { team: 1, lane: 'roam', hero: 'mouse', name: 'Mika', spell: 'heal' },
    ],
  }).world
  const [blue, red, support] = frame.roster
  const bot = frame.roster.find((u) => u.bot && u.team === 1)!
  assert.deepEqual([blue.bot, red.bot, support.bot, bot.bot], [false, false, false, true])
  bot.name = 'SecretBot'
  return { frame, blue, red, support, bot, play: commentary(lang, frame) }
}

function commentary(lang: Lang, frame: Frame) {
  const [blue, red] = frame.roster
  const timeline: Timeline = { events: [], gold: [] }
  const speech = new CommentarySpeech(lang)
  const takes: { call: Callout; rank: number }[] = []
  speech.speak = (call, rank) => takes.push({ call, rank })
  const reporter = new Reporter(lang, speech)
  reporter.update(frame, timeline)
  let id = 0
  return function play(fields?: Partial<Highlight> & Pick<Highlight, 'type'>) {
    frame.time += 13
    frame.events = []
    if (fields) {
      const e = {
        id: ++id,
        time: frame.time,
        team: blue.team,
        source: blue.id,
        target: red.id,
        x: 0,
        z: 0,
        ...fields,
      }
      frame.events.push(e)
      if (e.type === 'kill' || e.type === 'end' || e.tag === 'tyrant' || e.tag === 'overlord')
        timeline.events.push(e)
    }
    const count = takes.length
    const call = reporter.update(frame, timeline).at(-1)!
    assert.equal(takes.length, count + 1)
    assert.equal(takes.at(-1)!.call, call)
    assert.ok(call.spoken)
    assert.equal(plainLine(call.spoken), call.spoken)
    const written = call.title + ' ' + call.body
    assert.doesNotMatch(written + call.spoken, /SecretBot|undefined/)
    return {
      written,
      topic: call.topic,
      spoken: call.spoken,
      firstTurn: call.turns?.[0].text,
      rank: takes.at(-1)!.rank,
    }
  }
}

function both(call: { written: string; spoken: string }, ...facts: string[]) {
  for (const line of [call.written, call.spoken])
    for (const fact of facts) assert.ok(line.includes(fact), line + ' missing ' + fact)
}

for (const lang of ['tw', 'cn', 'en'] as const) {
  test(lang + ' credits human plays in the ticker and speech, including copied skills and steals', () => {
    const { play, blue, bot } = match(lang)
    both(play({ type: 'kill', first: true }), 'Nova', 'River')
    both(play({ type: 'kill', target: bot.id }), 'Nova', tr(lang, heroes[bot.hero!].name))
    const caster = 'Nova' + (lang === 'en' ? ' on ' : '的') + tr(lang, heroes.frog.name)
    both(play({ type: 'cast', slot: 2, tag: 'mouse' }), caster, tr(lang, heroes.mouse.skills[2].name))
    both(play({ type: 'buy', tag: 'axe', amount: 1 }), 'Nova', tr(lang, items.axe.name))
    for (const [tag, objective] of [
      ['tyrant', tx(lang, '暴君', 'Tyrant')],
      ['overlord', tx(lang, '主宰', 'Overlord')],
      ['blue', tx(lang, '藍增益', 'blue buff', '蓝增益')],
    ] as const) {
      const call = play({ type: 'objective', tag, steal: true })
      both(call, 'Nova', objective)
      for (const line of [call.written, call.spoken]) assert.match(line, /steal|stole|snatch|swip|搶|抢|偷/i)
      assert.equal(call.rank, tag === 'blue' ? 0 : 3)
    }
    Object.assign(blue.score, { kills: 3, assists: 4, deaths: 2, earned: 1700 })
    const desk = Array.from({ length: 7 }, () => play())
    const stats = desk.find((c) => c.topic === 'kda')!
    const gold = desk.find((c) => c.topic === 'gold')!
    both(stats, 'Nova')
    assert.match(stats.written, /3.*2.*4/)
    assert.match(stats.spoken, /7|3.*4/)
    assert.match(gold.written, /Nova.*1700/)
    assert.match(gold.spoken, /Nova|Blue|藍方|蓝方/)
  })

  test(lang + ' resolves mirrored picks and colliding sanitized names without voicing directions', () => {
    const { play, blue, red } = match(lang)
    red.hero = blue.hero
    blue.name = 'Sky［whispering］<tag>$&{b}'
    red.name = 'Rain\u202e(laugh)'
    const prefix = (team: 0 | 1) => side(lang, team) + (lang === 'en' ? ' ' : '')
    const kill = play({ type: 'kill' })
    both(kill, prefix(0) + 'Sky', prefix(1) + 'Rain')
    assert.doesNotMatch(kill.written + kill.spoken, /whispering|tag|laugh|\u202e|[<>{}$&]/)
    red.hero = 'cat'
    red.name = 'Sky'
    both(play({ type: 'kill' }), prefix(0) + 'Sky', prefix(1) + 'Sky')
  })

  test(lang + ' victory announces the winning report MVP even when another player scored more kills', () => {
    const { frame, play, blue, red, support } = match(lang)
    frame.winner = 1
    frame.kills = [10, 5]
    blue.score.kills = 10
    red.score.kills = 5
    Object.assign(support.score, { assists: 5, taken: 9000, damage: 4000, earned: 7000, towers: 1500 })
    const board = report(frame, blue.id)!
    assert.equal(board.players.find((p) => p.medal === 'MVP')?.id, support.id)
    assert.equal(board.players.find((p) => p.medal === 'SVP')?.id, blue.id)
    const win = play({ type: 'end', source: red.id, team: 1 })
    assert.equal(win.rank, 5)
    both(win, side(lang, 1), 'MVP', 'Mika')
    assert.doesNotMatch(win.written + win.spoken, /SVP|Nova|River/)
  })

  test(lang + ' a bot winning MVP gets the localized hero name in Classic and ARAM', () => {
    for (const mode of ['classic', 'aram'] as const) {
      const { frame, play, bot } = match(lang, mode)
      frame.winner = 1
      bot.score.towers = 1200
      const win = play({ type: 'end', team: 1, source: bot.id })
      both(win, 'MVP', tr(lang, heroes[bot.hero!].name))
      assert.match(win.firstTurn!, /MVP/)
    }
  })

  test(lang + ' Duel credits the winning player even when the last hit is outside the roster', () => {
    for (const team of [0, 1] as const) {
      const frame = new Game({
        mode: 'duel',
        opponent: 'cat',
        players: [{ team: 0, lane: 'mid', hero: 'frog', name: '[quiet] Nova', spell: 'flash' }],
      }).world
      const play = commentary(lang, frame)
      frame.roster[1].name = 'SecretBot'
      frame.winner = team
      const win = play({ type: 'end', team, source: 999 })
      const name = team === 0 ? 'Nova' : tr(lang, heroes.cat.name)
      const credit = tx(lang, `${name}贏得這場單挑`, `${name} wins the Duel`, `${name}赢得这场单挑`)
      assert.equal(win.rank, 5)
      both(win, side(lang, team), credit)
      assert.ok(win.firstTurn?.includes(credit))
      assert.doesNotMatch(win.written + win.spoken + win.firstTurn, /MVP|SVP|quiet|SecretBot/)
    }
  })
}

test('headline templates insert each value literally only once', () => {
  const line = new Headlines('en', 0).kill('A$&{b}', 'B$&{a}', '', '', 'tense')
  assert.ok(line.includes('A$&{b}') && line.includes('B$&{a}'), line)
})
