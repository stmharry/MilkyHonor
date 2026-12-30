import assert from 'node:assert/strict'
import test from 'node:test'
import { Snapshots } from '../server/snapshots.ts'
import { validate } from '../server/validation.ts'
import { decodeReply, encodeReply, expand, VERSION } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { copyLook } from '../src/sim/looks.ts'
import { SKINS, SLOTS, SLOT_ITEMS, type PickConfig } from '../src/sim/types.ts'

const pick: PickConfig = { name: 'A', hero: 'tea', lane: 'mid', team: 0, spell: 'flash' }
const outfit = { skin: 'cyber', head: 'boba', face: 'pixel', back: 'cape' } as const
const badLooks = [
  { skin: 'crown' }, { head: 'pixel' }, { face: 'cape' }, { back: 'boba' },
  { skin: '__proto__' }, { head: 'none' }, { face: null }, { back: ['wings'] },
  { accessory: 'exam' }, { ...outfit, accessory: 'chain' },
]

test('v19 validates every slot for create, join, lobby and draft picks', () => {
  assert.equal(VERSION, 19)
  const items = new Set<string>()
  for (const command of [
    { type: 'create', mode: 'classic' }, { type: 'join', code: '1234' },
    { type: 'pick' }, { type: 'draft', hero: pick.hero, turn: 2 },
  ]) {
    const accepts = (look: object, v: number = VERSION) =>
      validate({ ...command, v, pick: { ...pick, ...look } }, items)
    assert(accepts({}))
    assert(accepts(outfit))
    for (const skin of SKINS) assert(accepts({ skin }))
    for (const slot of SLOTS)
      for (const item of SLOT_ITEMS[slot]) assert(accepts({ [slot]: item }))
    for (const bad of [...badLooks, { bot: true }, { extra: 'cape' }]) assert(!accepts(bad))
    assert(!accepts({}, VERSION - 1))
    assert(!accepts({}, VERSION + 1))
  }
})

test('room and spectator replies reject legacy and misplaced cosmetics', () => {
  for (const type of ['room', 'watch']) {
    const decode = (look: object) => {
      const member = { ...pick, key: 'A', connected: true, ready: false, ...look }
      const room = { mode: 'classic', code: '0001', banned: [], members: [member] }
      return decodeReply(JSON.stringify({ type, room }))
    }
    assert.equal(decode(outfit).type, type)
    for (const bad of badLooks) assert.throws(() => decode(bad), /Invalid member/)
  }
})

test('bot outfits reach visible clones and hidden scoreboard entries without revealing positions', () => {
  const bot = { ...pick, ...outfit, bot: true }
  const game = new Game({ mode: 'duel', players: [bot] })
  const owner = game.world.roster[0]
  const clone = game.combat.context(owner).clone(owner, 4)
  for (const team of [0, 1] as const) {
    const reply = decodeReply(encodeReply({ type: 'frame', frame: game.view(team), id: game.players[team], ack: 0 }))
    assert(reply.type === 'frame')
    const row = reply.frame.roster.find(u => u.id === owner.id)!
    assert.deepEqual(copyLook(row), outfit)
    const echo = reply.frame.units.find(u => u.id === clone.id)
    if (team === 0) {
      assert(echo)
      assert.deepEqual(copyLook(echo), outfit)
    } else {
      assert.equal(row.x, -1)
      assert.equal(echo, undefined)
    }
  }
  for (const bad of badLooks)
    assert.throws(() => new Game({ mode: 'duel', players: [{ ...bot, ...bad } as PickConfig] }), /Invalid player look/)
})

test('baselines reject v11 rows and deltas reject invalid looks in visible and hidden units', () => {
  const frame = new Game({ mode: 'duel', players: [{ ...pick, head: 'exam' }] }).world
  const unit = frame.roster[0]
  const old = encodeReply({type:'frame',id:unit.id,ack:0,frame})
  old[1] = 11
  assert.throws(() => decodeReply(old))
  const history = new Snapshots()
  history.update(frame)
  const before = history.current!
  frame.tick++
  const delta = history.update(frame)
  for (const bad of badLooks) {
    const changed = { ...unit, ...bad } as typeof unit
    const updated = [{ id: changed.id, ...bad }] as typeof delta.units.updated
    const patch = { ...delta, units: { ...delta.units, updated } }
    // A null value is the explicit deletion marker only inside an update.
    if (Object.values(bad).includes(null)) {
      const result = expand(before, patch).roster[0]
      assert(!(Object.keys(bad)[0] in result))
    } else assert.throws(() => expand(before, patch))
    assert.throws(() => expand(before, { ...delta,
      units: { ...delta.units, removed: [changed.id] }, roster: { ...delta.roster, added: [changed] },
    }), /Invalid unit/)
  }
})
