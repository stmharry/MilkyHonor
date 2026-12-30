import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import type { Member, Room, RoomClient, RoomEvents } from '../src/net/api.ts'
import type { HeroId, PickConfig } from '../src/sim/types.ts'
import { parseLan } from '../src/ui/lobby/address.ts'
import { canStart, validParty } from '../src/ui/lobby/party.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { Lobby }: typeof import('../src/ui/lobby.ts') = require('../src/ui/lobby.ts')
delete require.extensions['.css']

function party(): Room {
  const me: Member = {
    key: 'a',
    team: 1,
    lane: 'jungle',
    name: '夏',
    hero: 'dog',
    spell: 'flash',
    connected: true,
    ready: false,
  }
  return {
    code: '0012',
    mode: 'aram',
    phase: 'lobby',
    round: 2,
    banned: [],
    host: 'b',
    members: [me, { ...me, team: 0, key: 'b', name: '春', hero: 'egg' }],
  }
}

test('ARAM discovery accepts up to nine players and removes unrelated data', () => {
  const room = { code: '0123', mode: 'aram', phase: 'lobby', players: 9 }
  const lan = parseLan({
    primary: '192.168.0.4',
    port: 7865,
    rooms: [
      { ...room, private: true },
      { ...room, players: 10 },
      { ...room, locked: true },
      { ...room, phase: 'match' },
    ],
  })
  assert.deepEqual(lan?.rooms, [room])
})

test('only valid team hands, bench and personal rerolls reach lobby artwork', () => {
  const room = party()
  const aram: NonNullable<Room['aram']> = {
    hands: ['cat', 'rabbit', 'frog', 'dog', 'tea'],
    bench: ['soy'],
    dice: 1,
  }
  assert(validParty({ ...room, aram }))
  assert(!validParty({ ...room, mode: 'classic', aram }))
  for (const invalid of [
    { hands: ['cat'] },
    { bench: ['dog'] },
    { bench: ['unknown'] },
    { bench: null },
    { dice: 3 },
    { dice: -1 },
    { dice: 0.5 },
    { dice: [1] },
  ])
    assert(!validParty({ ...room, aram: { ...aram, ...invalid } } as unknown as Room))
})

// Record controls constructed by the real lobby without a browser or a socket.
function returning(t: TestContext) {
  class Control {
    className = ''
    dataset: Record<string, string> = {}
    title = ''
    disabled = false
    classList = { toggle() {}, add() {} }
    append() {}
    querySelector() {}
    querySelectorAll() {
      return []
    }
    replaceChildren() {}
    remove() {}
    setAttribute() {}
    onclick() {}
  }
  const controls: Control[] = []
  const globals = {
    document: {
      createElement() {
        const item = new Control()
        controls.push(item)
        return item
      },
    },
    location: new URL('https://game.invalid/'),
    window: globalThis,
  }
  Object.assign(globalThis, globals)
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: undefined })
  t.after(() => {
    lobby.dispose()
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key)
  })
  let events!: RoomEvents
  const calls: unknown[] = []
  const client: RoomClient = {
    rematch(e) {
      events = e
    },
    pick(pick: PickConfig) {
      calls.push(pick)
    },
    aram(...args) {
      calls.push(args)
    },
    start() {
      calls.push('start')
    },
    ready(value) {
      calls.push(value)
    },
    leave() {},
    dispose() {},
    connect() {},
    create() {},
    battlefield() {},
    join() {},
    swap() {},
    configure() {},
    ban() {},
    choose() {},
  }
  // Render the room panel in isolation to inspect its button handlers.
  t.mock.method(Lobby.prototype as unknown as { render(): void }, 'render', () => {})
  t.mock.method(Lobby.prototype as unknown as { discover(): Promise<void> }, 'discover', async () => {})
  const lobby = new Lobby(new Control() as unknown as HTMLElement, {
    returning: { client, code: '0012', mode: 'aram', name: '夏', url: 'wss://room.invalid/ws' },
    hero: 'dog',
    lang: 'tw',
    loadout(hero, mode) {
      assert.equal(mode, 'aram')
      return { build: [hero], runes: ['guard'] }
    },
    voice(hero) {
      calls.push('voice-' + hero)
    },
    prep(_hero, _mode, done) {
      done()
    },
    portrait: (id) => id,
    exit() {},
    battlefields() {},
    play() {},
    toast() {},
  })
  function update(room: Room) {
    controls.length = 0
    events.room(room, 'a')
    assert.equal(lobby['room'], room)
    lobby['table'](room, room.members[0])
  }
  const all = (name: string) => controls.filter((c) => c.className.split(' ').includes(name))
  const data = (key: string) => controls.find((c) => key in c.dataset)!
  return { events, calls, update, all, data }
}

test('host deals only after ready, seats lock and a fresh ready check gates the match', (t) => {
  const { calls, update, all, data } = returning(t)
  const room = party()
  room.host = 'a'
  update(room)
  assert.equal(all('ml-seat').length, 10)
  assert.equal(all('ml-seat').filter((b) => !b.disabled).length, 8)
  for (const name of ['ml-hero', 'ml-ban', 'ml-toggle', 'ml-spell', 'ml-prep'])
    assert.equal(all(name).length, 0)
  assert.equal(all('ml-swap').length, 1)
  assert(data('aramDeal').disabled)
  room.members[1].ready = true
  update(room)
  assert(!data('aramDeal').disabled)
  data('aramDeal').onclick()
  assert(data('aramDeal').disabled)
  assert.deepEqual(calls, ['start'])
  room.aram = { hands: ['cat', 'rabbit', 'frog', 'dog', 'tea'], dice: 2, bench: [] }
  room.members[1].ready = false
  update(room)
  assert(all('ml-seat').every((b) => b.disabled))
  assert.equal(all('ml-swap').length, 0)
  assert(all('ml-seat')[8].title.includes('奶狗'))
  assert.equal(data('aramHero').dataset.aramHero, 'dog')
  assert.equal(all('ml-seat').filter((c) => c.dataset.aramAlly).length, 4)
  assert.equal(all('ml-portrait').length, 6)
  assert(!canStart(room))
  assert(all('ml-gold')[0].disabled)
  room.members[1].ready = true
  update(room)
  assert(!all('ml-gold')[0].disabled)
  assert.equal(all('ml-gold')[0].title, '開始對戰')
})

test('guest syncs each new hand once, even on the same hero, through rolls, swaps and resume', (t) => {
  const { calls, events, update, all, data } = returning(t)
  const room = party()
  const me = room.members[0]
  const pick = (hero: HeroId) => ({
    name: '夏',
    team: 1,
    lane: 'jungle',
    spell: 'flash',
    hero,
    build: [hero],
    runes: ['guard'],
  })
  update(room)
  all('ml-gold')[0].onclick()
  assert.deepEqual(calls.splice(0), [true])
  room.aram = { hands: ['cat', 'rabbit', 'frog', 'dog', 'tea'], dice: 2, bench: [] }
  update(room)
  update(room)
  assert.deepEqual(calls.splice(0), [pick('dog'), 'voice-dog'])
  data('aramReroll').onclick()
  me.hero = room.aram.hands[3] = 'soy'
  room.aram.bench.push('dog')
  room.aram.dice--
  update(room)
  data('aramBench').onclick()
  me.hero = room.aram.hands[3] = 'dog'
  room.aram.bench[0] = 'soy'
  update(room)
  assert.deepEqual(calls.splice(0), [
    ['dog'],
    pick('soy'),
    'voice-soy',
    ['soy', 'dog'],
    pick('dog'),
    'voice-dog',
  ])
  all('ml-spell')[1].onclick()
  all('ml-prep')[0].onclick()
  all('ml-gold')[0].onclick()
  assert.deepEqual(calls.splice(0), [{ ...pick('dog'), spell: 'smite' }, pick('dog'), true])
  me.ready = true
  events.status('retrying')
  events.status('open')
  update(room)
  assert.deepEqual(calls, [])
  assert.equal(all('ml-gold')[0].title, '取消準備')
  room.aram.dice = 0
  update(room)
  assert(data('aramReroll').disabled)
  assert(!data('aramBench').disabled)
  const rematch = party()
  rematch.round = 3
  update(rematch)
  assert.equal(all('ml-aram-hand').length, 0)
  assert.equal(all('ml-aram-guide').length, 1)
  rematch.aram = { hands: ['frog', 'cat', 'fish', 'dog', 'soy'], dice: 2, bench: [] }
  update(rematch)
  assert.deepEqual(calls, [pick('dog'), 'voice-dog'])
})
