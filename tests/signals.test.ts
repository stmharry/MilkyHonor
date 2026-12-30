import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldView } from '../src/broadcast/heat.ts'
import { Game, LocalSession, STEP } from '../src/sim/game.ts'
import { pos, dist } from '../src/sim/math.ts'
import { openingGate } from '../src/sim/rules.ts'
import {
  SignalBudget,
  TeamSignals,
  allowSignal,
  isEmote,
  emoteIds,
  cooldownIds,
  quickIds,
  signalWords,
} from '../src/sim/signals.ts'
import type { PickConfig, Signal, SignalId } from '../src/sim/types.ts'
import { TurnStream } from '../src/net/turns.ts'

const blue: PickConfig = { hero: 'frog', lane: 'mid', spell: 'flash', name: 'Signal One', team: 0 }
const red: PickConfig = { ...blue, team: 1, hero: 'bean' }
const opts = { mode: 'classic', players: [blue, red], seed: 583 } as const
const match = () => new Game({ ...opts, players: [blue, red] })
const here = { x: 100, z: 16 }

test('each preset is a complete, localized key with no user-controlled fields', () => {
  const ids = [...quickIds, ...emoteIds, ...cooldownIds, 'beacon'] as SignalId[]
  assert.equal(new Set(ids).size, 15)
  assert.deepEqual(Object.keys(signalWords).sort(), ids.sort())
  for (const id of ids) {
    assert.ok(signalWords[id].every((label) => label.trim() && !/[<>]/.test(label)))
    assert.equal(isEmote(id), emoteIds.includes(id))
    assert.equal(allowSignal({ id }), id !== 'beacon' && id !== 'enemySpell')
    assert.equal(allowSignal({ id, at: here }), id === 'beacon')
    assert.equal(allowSignal({ id, text: 'hey' }), false)
  }
  for (const id of ['__proto__', 'toString', 'gather\n', '', null, 47, '<script>', [], ['nice']])
    assert.equal(allowSignal({ id }), false)
})

test('four slots refill in two-second steps even across long pauses', () => {
  const limit = new SignalBudget()
  assert.ok([0, 0.1, 0.2, 0.4].every((t) => limit.spend(t)))
  assert.equal(limit.spend(1.95), false)
  assert.ok(Math.abs(limit.wait(1.95) - 0.05) < 0.00001)
  assert.ok(limit.spend(2))
  assert.equal(limit.spend(2), false)
  assert.equal(limit.spend(3.99), false)
  assert.ok(limit.spend(4))
  for (let i = 0; i < 5; i++) assert.equal(limit.spend(10000), i < 4)
})

test('an unlit ping survives for allies in both participant and team camera views without granting vision', () => {
  const g = match()
  const [a, b] = g.world.roster
  const before = g.view(0)
  assert.equal(before.roster.find((u) => u.id === b.id)?.x, -1)
  const at = pos(b)
  g.input(a.id, { signal: { id: 'beacon', at } })
  g.input(b.id, { signal: { id: 'missing' } })
  const team = g.view(0)
  assert.deepEqual(team.units, before.units)
  assert.deepEqual(team.roster, before.roster)
  assert.deepEqual(
    team.events.map((e) => e.tag),
    ['beacon'],
  )
  assert.deepEqual(pos(team.events[0]), at)
  assert.deepEqual(fieldView(g.arena, g.world, 0).events, team.events)
  assert.deepEqual(
    fieldView(g.arena, g.world, 1).events.map((e) => e.tag),
    ['missing'],
  )
  assert.equal(fieldView(g.arena, g.world, 'full').events.length, 2)
  assert.deepEqual(g.view(0, true).events, [])
  for (let i = 0; i < 48; i++) g.step()
  assert.ok(!g.world.events.some((e) => e.type === 'signal'))
})

test('authoritative budgets survive disconnect and bot takeover, bad requests cannot burn capacity', () => {
  const g = match()
  const [a, b, bot] = g.world.roster
  const send = (id: number) => g.input(id, { signal: { id: 'gather' } })
  for (const bad of [
    { id: 'tyrant', at: here },
    { id: 'beacon', at: { x: 113, z: 50 } },
    { id: 'beacon', at: { x: 0, z: NaN } },
    { id: 'nice', message: 'chat' },
  ])
    g.input(a.id, { signal: bad as Signal })
  g.input(a.id, { signal: { id: 'nice' }, action: { type: 'heal' } })
  send(bot.id)
  assert.equal(g.world.events.length, 0)
  for (let i = 0; i < 10; i++) send(a.id)
  g.setBot(a.id, true)
  g.setBot(a.id, false)
  send(a.id)
  send(b.id)
  assert.equal(g.world.events.length, 5)
  assert.equal(g.view(0).events.length, 4)
  for (let i = 0; i < 40; i++) g.step()
  send(a.id)
  send(a.id)
  assert.equal(g.view(0).events.filter((e) => e.type === 'signal').length, 5)
})

test('only tactical orders replace orders, and boss calls use public pit anchors for 13 seconds', () => {
  const g = match()
  const [a, b] = g.world.roster
  const orders = new TeamSignals()
  orders.send(a, { id: 'gather' }, 'classic', 1)
  const original = pos(a)
  a.x += 2
  assert.deepEqual(orders.get(0, 1.5)?.at, original)
  orders.send(a, { id: 'nice' }, 'classic', 2)
  orders.send(b, { id: 'retreat' }, 'classic', 2)
  assert.equal(orders.get(1, 3)?.id, 'retreat')
  assert.equal(orders.get(0, 3)?.id, 'gather')
  const boss = g.world.units.find((u) => u.kind === 'tyrant')!
  const pit = g.arena.camps.find((c) => c.kind === 'tyrant')!
  boss.x += 4
  const mark = orders.send(a, { id: 'tyrant' }, 'classic', 4)
  assert.deepEqual(mark, pos(pit))
  assert.equal(orders.get(0, 16.99)?.id, 'tyrant')
  assert.equal(orders.get(0, 17), undefined)
  assert.equal(orders.send(a, { id: 'overlord' }, 'duel', 18), undefined)
  a.hp = 0
  assert.equal(orders.send(a, { id: 'wait' }, 'classic', 18), undefined)
  assert.ok(orders.send(a, { id: 'beacon', at: here }, 'classic', 18))
})

test('local signals render immediately without dropping orders, movement or recall', () => {
  const s = new LocalSession({ mode: 'duel', players: [blue, red] })
  for (let i = 0; i < openingGate(s.frame.mode) / STEP; i++) s.advance(STEP)
  const current = () => s.frame.roster.find((u) => u.id === s.id)!
  const start = pos(current())
  s.input({ move: { x: 1, z: 0 } })
  s.input({ signal: { id: 'gather' } })
  assert.equal(s.frame.events.at(-1)?.tag, 'gather')
  for (let i = 0; i < 40; i++) s.advance(STEP)
  assert.ok(dist(current(), start) > 6)
  s.input({ action: { type: 'recall' } })
  const recall = current().recallUntil
  assert.ok(recall > s.frame.time)
  s.input({ signal: { id: 'nice' } })
  s.advance(0.1)
  assert.equal(current().recallUntil, recall)
  s.dispose()
})

test('a signal flushes a held turn before it and can never replace the release', () => {
  const seqs: number[] = []
  const turns = new TurnStream((_, n) => seqs.push(n))
  turns.input({ move: { x: 1, z: 0 } }, 1, 1)
  turns.input({ move: { x: Math.cos(.01), z: Math.sin(.01) } }, 2, 1.001)
  assert.deepEqual(seqs, [1])
  turns.input({ signal: { id: 'gather' } }, 3, 1.002)
  turns.input({ move: { x: 0, z: 0 } }, 4, 1.003)
  turns.flush(5)
  assert.deepEqual(seqs, [1, 2, 3, 4])
})

test('the authoritative match steers a nearby allied bot toward the called point or home', () => {
  for (const id of ['gather', 'retreat', 'tyrant', 'overlord'] as const) {
    const g = match()
    for (let i = 0; i < openingGate(g.world.mode) / STEP; i++) g.step()
    const [a] = g.world.roster
    const ally = g.world.roster.find((u) => u.bot && u.team === a.team)!
    Object.assign(a, { x: 63, z: 49 })
    Object.assign(ally, { x: 56, z: 56 })
    const destination =
      id === 'gather'
        ? pos(a)
        : id === 'retreat'
          ? g.arena.bases[0]
          : g.arena.camps.find((c) => c.kind === id)!
    const start = dist(destination, ally)
    g.input(a.id, { signal: { id } })
    for (let i = 0; i < 20; i++) g.step()
    assert.ok(dist(destination, ally) < start - 3, id)
  }
})
