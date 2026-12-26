import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { decodeReply, encodeReply, expand, frequent, packUnit, type Delta } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { Frame, Unit } from '../src/sim/types.ts'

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
  ]) {
    const row = { ...u, ...change } as Unit
    assert.throws(() => decode({ ...f, units: [row], roster: [row] }))
    assert.throws(() => decode({ ...f, units: [], roster: [row] }))
    assert.throws(() => decodeReply(JSON.stringify({ type: 'broadcast', code: '1234',
      frame: { ...f, units: [], roster: [packUnit(row)] } })))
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
  reject({ units: [wrong] })
  reject({ roster: [packUnit(wrong)] })
  reject({ units: [packUnit(u), u.id] })
  reject({ roster: [u.id, u.id] })
  reject({ roster: [[u.id, 0, { id: u.id + 100 }]] })
  reject({ roster: [[u.id, 0, { kind: 'ranged' }]] })
  reject({ units: [[u.id, 0, { team: 3 }]] })
  reject({ units: [[u.id, 0, { hero: 'invalid' }]] })
  reject({ units: [[u.id, 1 << frequent.indexOf('target'), 'two']] })
  reject({ units: [[u.id, 2 ** 29, 4]] })
  reject({ units: [[u.id, 1]] })
  reject({ events: [{ id: 1, team: 'red' } as unknown as Frame['events'][number]] })
  reject({ mode: 'aram' })
  reject({ tick: -1 })
  assert.deepEqual(before, saved)
  assert.deepEqual(expand(before, d), history.current)
})
