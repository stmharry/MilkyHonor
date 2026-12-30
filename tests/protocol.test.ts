import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { decodeReply, encodeReply, expand, type Delta } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { Frame, Unit } from '../src/sim/types.ts'

function patch(delta: Delta) {
  const packet = decodeReply(encodeReply({ type:'delta', ack:0, delta }))
  assert(packet.type === 'delta')
  return packet.delta
}

const duel = () => new Game({ mode: 'duel', players: [] }).world
const decode = (f: Frame, id = 1, ack = 0) => decodeReply(encodeReply({ type: 'frame', frame: f, id, ack }))

test('only valid match headers, seat IDs and nonnegative acknowledgements are accepted', () => {
  const f = duel()
  assert.equal(decode(f).type, 'frame')
  for (const bad of [{ tick: -1 }, { time: null }, { winner: 2 }, { mode: 'custom' }, { kills: ['0', 1] }])
    assert.throws(() => decode({ ...f, ...bad } as Frame))
  for (const bad of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1' as unknown as number])
    assert.throws(() => decode(f, bad))
  assert.throws(() => decode(f, 1, -1))
  assert.throws(() => decodeReply(JSON.stringify({ type: 'room', room: {
    mode: 'duel', code: '0041', members: [{ hero: 'frog', team: 'red', name: 'A', lane: 'mid', spell: 'flash' }],
  } })))
})

test('identity and enum checks cover visible units, hidden scores and broadcast baselines', () => {
  const f = duel()
  const u = f.roster[0]
  for (const change of [
    { id: 'one' }, { id: 1.25 }, { id: -1 }, { team: 2 }, { team: '0' }, { hero: 'unknown' },
    { hero: undefined }, { lane: 'lobby' }, { kind: 'unit' }, { level: 'Lv1' }, { name: 3 },
    { skin: 'missing' }, { head: 'chain' }, { face: 'exam' }, { back: 'shades' },
  ]) {
    const row = { ...u, ...change } as Unit
    assert.throws(() => decode({ ...f, units: [row], roster: [row] }))
    assert.throws(() => decode({ ...f, units: [], roster: [row] }))
    assert.throws(() => decodeReply(encodeReply({ type: 'broadcast', code: '1234', timeline: { gold: [], events: [] },
      frame: { ...f, units: [], roster: [row] } })))
  }
  assert.throws(() => decode({ ...f, units: [...f.units, u] }))
  assert.throws(() => decode({ ...f, roster: [u, u] }))
  assert.throws(() => decode({ ...f, roster: [f.units.find(row => row.kind === 'tower')!] }))
})

test('delta expansion rejects identity changes and invalid scalars without touching the original frame', () => {
  const f = duel()
  const history = new Snapshots()
  history.update(f)
  const before = history.current!
  const saved = structuredClone(before)
  f.tick++
  const d = history.update(f)
  const u = f.roster[0]
  const wrong = { ...u, id: 'invalid' as unknown as number }
  const reject = (change: Partial<Delta>) => assert.throws(() => expand(before, { ...d, ...change }))
  reject({ units: { ...d.units, added: [wrong] } })
  reject({ roster: { ...d.roster, added: [wrong] } })
  reject({ units: { ...d.units, added: [u] } })
  reject({ roster: { ...d.roster, removed: [u.id, u.id] } })
  reject({ units: { ...d.units, removed: [u.id, u.id] } })
  reject({ units: { ...d.units, added: [u], at: [99999] } })
  reject({ units: { ...d.units, updated: [{id:u.id+100,hp:3}] } })
  reject({ units: { ...d.units, updated: [{id:u.id,kind:'ranged'}] } })
  reject({ units: { ...d.units, updated: [{id:u.id,team:1}] } })
  reject({ units: { ...d.units, updated: [{id:u.id,hero:'soy'}] } })
  reject({ units: { ...d.units, updated: [{id:u.id,target:'two' as unknown as number}] } })
  reject({ units: { ...d.units, updated: [{id:u.id}] } })
  reject({ units: { ...d.units, updated: [{id:u.id,hp:4},{id:u.id,hp:5}] } })
  reject({ events: [{ id: 1, team: 'red' } as unknown as Frame['events'][number]] })
  reject({ mode: 'aram' })
  reject({ tick: -1 })
  assert.deepEqual(before, saved)
  assert.deepEqual(expand(before, d), history.current)
})

test('unit patches detach mutable engine fields and remove optional fields without replacing rows', () => {
  const frame = duel()
  const unit = frame.roster[0]
  unit.head = 'exam'
  unit.face = 'monocle'
  unit.back = 'wings'
  unit.buffs.slow = { until: 9, value: 0.25, source: 1 }
  unit.state.chin = 3
  const history = new Snapshots()
  history.update(frame)
  const initial = history.current!
  const saved = structuredClone(initial)
  frame.tick++
  unit.face = 'pixel'
  unit.stats.speed = 7.1234
  unit.score.damage += 222.9997
  unit.hp = 0.002
  unit.dir = {x: .011, z: 1}
  unit.buffs.slow.value = 0.5
  delete unit.state.chin
  const first = history.update(frame)
  const changed = history.current!
  const row = changed.roster[0]
  assert.equal(row.hp, 0.1)
  assert.equal(row.stats.speed, 7.123)
  assert.equal(row.score.damage, 223)
  assert.equal(row.buffs.slow?.value, 0.5)
  assert(Math.abs(row.dir.x - .011) < .013)
  assert(Math.abs(Math.hypot(row.dir.x, row.dir.z) - 1) < .00001)
  assert(!('chin' in row.state))
  assert.deepEqual(expand(initial, patch(first)), changed)
  frame.tick++
  delete unit.head
  delete unit.back
  delete unit.buffs.slow
  const next = history.update(frame)
  const current = history.current!
  assert.deepEqual(expand(changed, patch(next)), current)
  assert.equal(row.head, 'exam')
  assert.equal(row.back, 'wings')
  assert.equal(row.buffs.slow?.value, 0.5)
  assert(!('head' in current.roster[0]))
  assert(!('back' in current.roster[0]))
  assert.equal(current.roster[0].face, 'pixel')
  assert(!('slow' in current.roster[0].buffs))
  assert.strictEqual(current.roster[0].stats, row.stats)
  assert.deepEqual(initial, saved)
  assert.equal(unit.hp, 0.002)
})
