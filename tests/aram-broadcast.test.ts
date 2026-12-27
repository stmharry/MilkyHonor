import assert from 'node:assert/strict'
import test from 'node:test'
import { historyRow, saveMatch } from '../server/history-match.ts'
import { leaderboard } from '../server/leaderboard.ts'
import { Tape } from '../server/tape.ts'
import { broadcastMode, shrineContest } from '../src/broadcast/aram.ts'
import { AutoDirector, fieldView } from '../src/broadcast/heat.ts'
import { isHistoryList, isPartyBoard, isSavedMatch } from '../src/broadcast/history-valid.ts'
import { pastReportLog } from '../src/broadcast/past-report.ts'
import { podium } from '../src/broadcast/podium.ts'
import { goldChart } from '../src/broadcast/report-chart.ts'
import { Reporter } from '../src/broadcast/reporter.ts'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import type { Callout, Timeline } from '../src/broadcast/types.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'
import { decodeReply, expand } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { objectives } from '../src/ui/hud/events.ts'

const at = 1_800_000_000_000
const game = () => new Game({ mode: 'aram', players: [] })
const locales = ['tw', 'en', 'cn'] as const
const names = { tw: '單中大亂鬥', en: 'ARAM', cn: '单中大乱斗' }

test('live and delayed TV see earned hats and cards, never the pending choices', () => {
  const g = game()
  const tape = new Tape()
  const hero = g.world.roster[0]
  hero.build = []
  hero.runes = []
  const pending = hero.offer!
  tape.capture(g.world, 0)
  const early = decodeReply(tape.packet('1234', tape.last!, -1))
  assert.equal(early.type, 'broadcast')
  assert([...early.frame.units, ...early.frame.roster].every((u) => !u.offer))
  assert.equal(hero.offer, pending)
  hero.hats = 51
  for (let i = 0; i < 22; ++i) g.step()
  tape.capture(g.world, 1100)
  const patch = decodeReply(tape.packet('1234', tape.last!, early.frame.tick))
  assert.equal(patch.type, 'broadcast-delta')
  const later = expand(early.frame, patch.delta)
  assert.equal(later.roster[0].hats, 51)
  assert.equal(later.roster[0].augments?.length, 1)
  assert(pending.choices.includes(later.roster[0].augments![0]))
  assert.equal(early.frame.roster[0].hats, 0)
  assert.equal(early.frame.roster[0].augments?.length, 0)
  assert.equal(tape.at(10, 10000), undefined)
  for (let i = 22; i < 200; ++i) g.step()
  tape.capture(g.world, 10000)
  const delayed = decodeReply(tape.packet('1234', tape.at(10, 10000)!, -1))
  assert.equal(delayed.type, 'broadcast')
  assert.equal(delayed.frame.tick, early.frame.tick)
  assert(delayed.frame.roster.every((u) => !u.offer && !u.augments?.length))
})

test('ten-second tape isolates shrine deadlines, events and all ten public seats across a delta', () => {
  const g = game()
  const f = g.world
  const last = f.roster[9]
  last.build = ['private-plan']
  last.runes = ['force']
  const tape = new Tape()
  f.time = 17.9
  f.tick = 358
  tape.capture(f, 17900)
  f.tick += 2
  f.time = 18
  f.runes[3] = 50
  g.event('rune', last, g.arena.runes[3], { target: last.id, tag: 'shrine' })
  tape.capture(f, 18000)
  f.tick = 558
  f.time = 27.9
  tape.capture(f, 27900)
  const early = decodeReply(tape.packet('1234', tape.at(10, 27900)!, -1))
  assert.equal(early.type, 'broadcast')
  assert.equal(early.frame.mode, 'aram')
  assert.equal(early.frame.roster.length, 10)
  assert.deepEqual(early.timeline.events, [])
  assert.deepEqual(early.frame.runes, [18, 18, 18, 18])
  f.tick += 2
  f.time = 28
  tape.capture(f, 28000)
  const patch = decodeReply(tape.packet('1234', tape.at(10, 28000)!, early.frame.tick))
  assert.equal(patch.type, 'broadcast-delta')
  const next = expand(early.frame, patch.delta)
  assert.equal(next.roster.length, 10)
  assert.deepEqual(next.runes, [18, 18, 18, 50])
  assert.deepEqual(objectives(early.frame, 'en'), ['Shrines 0/4 · 1s'])
  assert.deepEqual(objectives(next, 'en'), ['Shrines 3/4 · 32s'])
  assert.deepEqual(
    patch.add?.events.map((e) => [e.tag, e.source]),
    [['shrine', last.id]],
  )
  for (const u of [...next.roster, ...next.units]) {
    assert.deepEqual(u.build, [])
    assert.deepEqual(u.runes, [])
  }
  assert.deepEqual(last.build, ['private-plan'])
})

test('ARAM lead changes use the team threshold and ignore minor fluctuations', () => {
  const f = game().world
  const tape = new Tape()
  const capture = (time: number, difference: number) => {
    f.time = time
    f.tick = time * 20
    f.roster[0].score.earned = f.roster[5].score.earned + difference
    tape.capture(f, time * 1000)
  }
  capture(0, 600)
  capture(5, -200)
  assert.equal(tape.last!.add.events.length, 0)
  capture(10, -500)
  assert.deepEqual(
    tape.last!.add.events.map((e) => [e.tag, e.team]),
    [['lead', 1]],
  )
})

test('archive, leaderboard, localized chart and podium retain ARAM and the last seat', () => {
  const g = game()
  const f = g.world
  const last = f.roster[9]
  last.name = 'Echo'
  const tape = new Tape()
  tape.capture(f, 0)
  f.time = 40
  f.tick = 800
  for (const hero of [last, last, f.roster[0]]) g.event('rune', hero, hero, { tag: 'shrine' })
  g.down(f.roster[0], last)
  g.down(
    f.units.find((u) => u.kind === 'crystal' && u.team === 0)!,
    last,
  )
  tape.capture(f, 40000)
  const saved = saveMatch(f, tape.finalTimeline!, new Set([last.id]), at)!
  assert.ok(isSavedMatch(saved))
  assert.equal(saved.players.length, 10)
  assert.deepEqual(
    saved.moments.map((m) => m.kind),
    ['shrine', 'shrine', 'shrine', 'kill', 'end'],
  )
  assert.equal(saved.moments[0].actor, 9)
  assert.equal(saved.milestones.filter((p) => p.kind === 'shrine').length, 2)
  assert.equal(isSavedMatch({ ...saved, players: saved.players.slice(0, 9) }), false)
  assert.equal(isSavedMatch({ ...saved, mode: 'classic' }), false)
  assert.equal(isSavedMatch({ ...saved, moments: [{ ...saved.moments[0], kind: 'tyrant' }] }), false)
  assert.equal(isSavedMatch({ ...saved, aram: {} }), false)
  const history = { matches: [historyRow(saved)] }
  assert.ok(isHistoryList(history))
  const board = leaderboard([saved], at + 1)
  assert.ok(isPartyBoard(board))
  assert.deepEqual(
    board.players.map((p) => [p.name, p.kills, p.wins]),
    [['Echo', 1, 1]],
  )
  for (const l of locales) {
    const log = pastReportLog(saved, l)
    assert.match(log.calls[0].body, /Echo/)
    assert.match(log.calls[0].title, /神壇|神坛|shrine/)
    assert.match(goldChart(l, log, 540, 240), /data-pin="shrine"/)
    assert.ok(podium(l, () => '', 'history', board, history).includes(names[l]))
    assert.equal(broadcastMode(l, 'classic'), '5v5')
    assert.equal(broadcastMode(l, 'duel'), '1v1')
  }
})

test('director favours visible shrine contests, keeps brawls wide and cuts to an endangered crystal', () => {
  const g = game()
  const f = g.world
  f.time = 20
  const [a, b] = g.arena.runes
  Object.assign(f.roster[0], a)
  Object.assign(f.roster[5], a)
  f.runes[0] = 50
  Object.assign(f.roster[1], b)
  Object.assign(f.roster[6], b)
  const camera = new AutoDirector()
  assert.equal(camera.select(f)?.x, b.x)
  f.roster[6].x += 3
  f.roster[6].buffs.stealth = { until: 30, value: 1, source: 7 }
  const view = fieldView(g.arena, f, 0)
  assert.equal(shrineContest(view, view.roster), undefined)
  for (const hero of f.roster) Object.assign(hero, { x: hero.team === 0 ? 46 : 50, z: 16 })
  f.time += 3
  g.event('kill', f.roster[0], f.roster[5], { target: f.roster[5].id })
  f.roster[5].hp = 0
  assert.ok(camera.select(f)!.span >= 25)
  const crystal = f.units.find((u) => u.kind === 'crystal' && u.team === 1)!
  crystal.lastHitAt = f.time
  assert.equal(camera.select(f)?.x, crystal.x)
})

test('formation, shrine contest, shared healing, bridge fight and inner tower all get localized calls', () => {
  for (const l of locales) {
    const g = game()
    const f = g.world
    const timeline: Timeline = { events: [], gold: [] }
    const spoken: Callout[] = []
    const speech = new CommentarySpeech(l)
    speech.speak = (call) => {
      spoken.push(call)
    }
    const reporter = new Reporter(l, speech)
    const update = (time: number) => {
      f.time = time
      return reporter.update(f, timeline).at(-1)!
    }
    assert.equal(update(0).title, names[l])
    for (const hero of f.roster) Object.assign(hero, { x: hero.team === 0 ? 35 : 65, z: 16 })
    f.roster[0].x = 45
    assert.equal(update(8).topic, 'formation')
    for (const i of [0, 5]) Object.assign(f.roster[i], g.arena.runes[1])
    assert.equal(update(18).topic, 'contest')
    for (const time of [21, 22]) {
      f.time = time
      g.event('rune', f.roster[0], g.arena.runes[1], { tag: 'shrine' })
      timeline.events.push(f.events.at(-1)!)
      assert.equal(update(time).topic, 'shrine')
      update(time)
    }
    assert.equal(spoken.filter((c) => c.topic === 'shrine').length, 1)
    for (const hero of f.roster) Object.assign(hero, { x: 48, z: 16 })
    f.time = 26
    f.roster.forEach((u, i) => {
      const victim = f.roster[(i + 5) % 10]
      g.event('hit', u, victim, { target: victim.id })
    })
    const fight = update(26)
    assert.equal(fight.topic, 'fight')
    assert.match(fight.title, /橋上團戰|Bridge brawl|桥上团战/)
    assert.match(fight.body, /10/)
    f.time = 30
    const tower = f.units.find((u) => u.kind === 'tower' && u.tier === 2 && u.team === 1)!
    g.event('tower', f.roster[0], tower, { target: tower.id, tag: 'tower' })
    timeline.events.push(f.events.at(-1)!)
    assert.match(update(30).body, /水晶|crystal/)
    for (let t = 35; t <= 145; t += 5) update(t)
    for (const call of spoken) {
      assert.equal(plainLine(call.spoken!), call.spoken)
      assert.doesNotMatch(call.spoken!, /主宰|暴君|野區|野区|河道|jungle|river|overlord|tyrant|vanguard/i)
    }
  }
})
