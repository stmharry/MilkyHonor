import assert from 'node:assert/strict'
import test from 'node:test'
import { Tape } from '../server/tape.ts'
import { delayedEvent, delayedLead } from '../src/broadcast/delayed.ts'
import { Reporter } from '../src/broadcast/reporter.ts'
import type { Highlight } from '../src/broadcast/types.ts'
import { readClause } from '../src/broadcast/voice-line.ts'
import { tx } from '../src/i18n.ts'
import { decodeReply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { Mode } from '../src/sim/types.ts'

function studio(mode: Mode = 'classic') {
  const game = new Game({ mode, seed: 31, players: [] })
  const f = game.world
  f.tick = 301
  f.time = f.tick / 20
  const blue = f.roster.find((u) => u.team === 0)!
  const red = f.roster.find((u) => u.team === 1)!
  Object.assign(blue, { bot: false, name: '［urgent］Kai.9' })
  Object.assign(red, { bot: false, name: '<gasp>Sky' })
  let id = 0
  const event = (fields: Partial<Highlight> = {}): Highlight => ({
    type: 'kill',
    time: f.time,
    id: ++id,
    source: blue.id,
    target: red.id,
    team: 0,
    x: 0,
    z: 0,
    ...fields,
  })
  const pick = (...events: Highlight[]) => delayedEvent(f, { gold: [], events })
  return { game, f, blue, red, event, pick }
}

test('only the current tick competes, with the last equal priority and first copy of each ID winning', () => {
  const { f, event, pick } = studio()
  const old = event({ time: f.time - 0.05, ace: true })
  const future = event({ time: f.time + 0.05, ace: true })
  const kill = event()
  const boss = event({ type: 'objective', tag: 'tyrant' })
  const steal = event({ type: 'objective', tag: 'tyrant', steal: true })
  const triple = event({ multi: 3 })
  const ace = event({ ace: true })
  const gold = event({ id: -1, type: 'effect', tag: 'lead', comeback: true })
  f.events = [old, kill]
  assert.equal(pick(old, future), undefined)
  assert.equal(delayedLead('en', f, old), undefined)
  assert.equal(delayedLead('en', f, future), undefined)
  assert.equal(pick(old, kill, boss, kill, future), boss)
  assert.equal(pick(steal, kill), steal)
  assert.equal(pick(steal, triple), triple)
  assert.equal(pick(triple, gold), undefined)
  assert.equal(pick(ace, triple, gold), ace)
  for (const ignored of [
    event({ type: 'tower', tag: 'crystal' }),
    event({ type: 'objective', tag: 'blue' }),
    event({ type: 'rune', tag: 'shrine' }),
    event({ type: 'hit' }),
    event({ type: 'end' }),
  ]) {
    assert.equal(pick(ignored), undefined)
    assert.equal(delayedLead('en', f, ignored), undefined)
  }
})

for (const l of ['tw', 'en', 'cn'] as const) {
  test(`${l} odd-tick preview matches the released wire frame and Reporter's steerable opening`, () => {
    for (const first of [false, true]) {
      const { f, event, red } = studio('duel')
      red.name = '<gasp>Kai.9'
      f.events.push(event({ first }))
      const tape = new Tape()
      tape.capture(f, 0)
      const entry = tape.last!
      const play = delayedEvent(entry.frame, entry.add)!
      const before = structuredClone(entry.frame)
      const preview = delayedLead(l, entry.frame, play)!
      assert.deepEqual(entry.frame, before)
      const packet = decodeReply(tape.packet('1234', entry, -1))
      assert.ok(packet.type === 'broadcast')
      const released = delayedEvent(packet.frame, packet.timeline)!
      assert.deepEqual(delayedLead(l, packet.frame, released), preview)
      const live = new Reporter(l).update(packet.frame, packet.timeline).at(-1)!
      assert.deepEqual(preview, { open: true, clause: live.fight!.open })
      assert.ok(preview.clause.text.includes(tx(l, '藍方Kai.9', 'Blue Kai.9', '蓝方Kai.9')))
      if (!first) assert.ok(preview.clause.text.includes(tx(l, '紅方Kai.9', 'Red Kai.9', '红方Kai.9')))
      assert.doesNotMatch(preview.clause.text, /urgent|gasp/)
    }
  })

  test(`${l} ordinary takes preserve each name, medal and confirmed objective without inline cues`, () => {
    const { f, event } = studio()
    const copy = (fields: Partial<Highlight>) => {
      const lead = delayedLead(l, f, event(fields))!
      assert.equal(lead.open, false)
      assert.deepEqual(lead.clause, readClause(lead.clause))
      assert.equal(Object.hasOwn(lead.clause, 'cue'), false)
      assert.doesNotMatch(lead.clause.text, /urgent|gasp/)
      return lead.clause.text
    }
    for (const shutdown of [undefined, 4]) {
      const text = copy({ multi: 3, ace: true, shutdown, streak: 4 })
      for (const fact of ['Sky', 'Kai.9', tx(l, '三殺', 'Triple kill', '三杀'), tx(l, '團滅', 'Ace', '团灭')])
        assert.equal(text.split(fact).length, 2)
      assert.ok(text.includes(tx(l, '勢不可擋', 'Unstoppable', '势不可挡')))
      assert.equal(text.includes('160'), !!shutdown)
    }
    const steal = copy({ type: 'objective', tag: 'overlord', steal: true })
    assert.ok(steal.includes('Kai.9') && steal.includes(tx(l, '搶下主宰', 'steals Overlord', '抢下主宰')))
    const secure = copy({ type: 'objective', tag: 'tyrant', source: 0 })
    assert.ok(secure.includes(tx(l, '藍方拿下暴君', 'Blue secures Tyrant', '蓝方拿下暴君')))
  })

  test(`${l} the final team and scorer come from the scoreboard, even on a concession`, () => {
    const { game, f, blue, pick, event } = studio()
    blue.score.damage = 2000
    game.step(1)
    const end = f.events.find((e) => e.type === 'end')!
    assert.notEqual(end.source, blue.id)
    assert.equal(pick(end, event({ ace: true })), end)
    assert.equal(pick({ ...end, team: 1 }), undefined)
    const win = delayedLead(l, f, end)!
    assert.equal(win.open, false)
    assert.ok(win.clause.text.includes(tx(l, '藍方獲勝', 'Blue wins', '蓝方获胜')))
    assert.match(win.clause.text, /MVP.*Kai\.9/)
    assert.doesNotMatch(win.clause.text, /urgent|Sky|crystal|水晶/i)
    const duel = studio('duel')
    duel.f.winner = 1
    const winner = delayedLead(l, duel.f, duel.event({ type: 'end', team: 1 }))!
    assert.ok(winner.clause.text.includes(tx(l, '紅方的Sky', 'Red’s Sky', '红方的Sky')))
    assert.doesNotMatch(winner.clause.text, /MVP|Kai|gasp/)
  })
}

test('only the correct tower tier exposes the crystal in each mode, and ARAM has no bosses', () => {
  for (const mode of ['classic', 'aram', 'duel'] as const) {
    const { f, event, pick } = studio(mode)
    const last = mode === 'duel' ? 1 : mode === 'aram' ? 2 : 3
    for (const tower of f.units.filter((u) => u.kind === 'tower' && u.team === 1 && u.lane === 'mid')) {
      const play = event({ type: 'tower', tag: 'tower', target: tower.id })
      const kill = event({ solo: true })
      const inner = tower.tier === last
      assert.equal(pick(play, kill), inner ? play : kill)
      const line = delayedLead('en', f, play)!
      assert.match(line.clause.text, /Kai\.9.*Mid tower/)
      assert.equal(line.clause.text.includes('crystal'), inner)
    }
    if (mode === 'aram') assert.equal(pick(event({ type: 'objective', tag: 'tyrant' })), undefined)
  }
})
