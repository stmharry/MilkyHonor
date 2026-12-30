import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import type { Member, Room, RoomClient, RoomEvents } from '../src/net/api.ts'
import type { Session } from '../src/sim/types.ts'
import { canStart, chooseHero, partyRules, validParty } from '../src/ui/lobby/party.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { Lobby }: typeof import('../src/ui/lobby.ts') = require('../src/ui/lobby.ts')
delete require.extensions['.css']

function party(): Room {
  const host: Member = {
    key: 'a',
    name: '春',
    team: 1,
    lane: 'jungle',
    hero: 'dog',
    spell: 'smite',
    ready: false,
    connected: true,
  }
  return {
    mode: 'classic',
    code: '0123',
    round: 2,
    phase: 'lobby',
    host: host.key,
    banned: [],
    members: [host, { ...host, key: 'b', name: '夏', team: 0, lane: 'mid', hero: 'cat', ready: true }],
  }
}

test('party rules default to standard AI and free picks and cannot enable draft in a duel', () => {
  const room = party()
  assert.deepEqual(partyRules(room), { difficulty: 'normal', draft: false })
  room.rules = { difficulty: 'hard', draft: true }
  assert.deepEqual(partyRules(room), room.rules)
  room.mode = 'duel'
  assert.deepEqual(partyRules(room), { difficulty: 'hard', draft: false })
})

test('start waits for connected and returned seats, with no second ready check after lock', () => {
  const room = party()
  const [host, guest] = room.members
  assert(canStart(room))
  guest.pending = true
  assert(!canStart(room))
  guest.pending = false
  guest.ready = false
  assert(!canStart(room))
  guest.ready = true
  room.draft = { turn: 1, team: 1, stage: 'ban', key: host.key, remainingMs: 18000, slots: [] }
  assert(!canStart(room))
  room.draft.stage = 'pick'
  assert(!canStart(room))
  guest.ready = false
  room.draft.stage = 'locked'
  assert(canStart(room))
  guest.connected = false
  assert(!canStart(room))
  guest.connected = true
  host.pending = true
  assert(!canStart(room))
  host.pending = false
  room.phase = 'match'
  assert(!canStart(room))
})

test('only the actor can ban or lock an available hero using the current seat and new loadout', () => {
  const room = party()
  const [host, guest] = room.members
  const calls: Parameters<RoomClient['choose']>[] = []
  const client = { choose: (...args: Parameters<RoomClient['choose']>) => calls.push(args) }
  const never = () => assert.fail('unexpected loadout request')
  room.draft = { stage: 'ban', turn: 1, team: 1, key: host.key, remainingMs: 15000, slots: [] }
  chooseHero(client, room, guest, 'dog', never)
  chooseHero(client, room, host, 'frog', never)
  assert.deepEqual(calls, [[1, 'frog']])
  room.banned.push('frog', 'mouse')
  const slots = [{ team: 0, lane: 'mid', hero: 'cat' }] as const
  room.draft = { ...room.draft, stage: 'pick', turn: 8, lane: 'jungle', slots: [...slots] }
  assert(validParty(room))
  chooseHero(client, room, guest, 'egg', never)
  chooseHero(client, room, host, 'frog', never)
  chooseHero(client, room, host, 'cat', never)
  chooseHero(client, room, host, 'egg', (hero, mode) => {
    assert.equal(hero, 'egg')
    assert.equal(mode, 'classic')
    return { build: ['boots'], runes: ['force'], skin: 'peach' }
  })
  room.draft.remainingMs = 0
  chooseHero(client, room, host, 'bean', never)
  room.draft.remainingMs = 1000
  room.draft.stage = 'locked'
  chooseHero(client, room, host, 'bean', never)
  assert.deepEqual(calls.slice(1), [
    [
      8,
      'egg',
      {
        name: '春',
        team: 1,
        lane: 'jungle',
        spell: 'smite',
        hero: 'egg',
        build: ['boots'],
        runes: ['force'],
        skin: 'peach',
      },
    ],
  ])
  room.draft.remainingMs = NaN
  assert(!validParty(room))
})

// Stub the view only. Exercise the same lobby lifecycle the result screen enters.
function returning(t: TestContext) {
  const stub = { append() {}, querySelector() {}, replaceChildren() {}, remove() {} }
  const globals = {
    document: { createElement: () => stub },
    window: globalThis,
    location: new URL('https://game.invalid/'),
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
  t.mock.method(Lobby.prototype as unknown as { render(): void }, 'render', () => {})
  t.mock.method(Lobby.prototype as unknown as { discover(): Promise<void> }, 'discover', async () => {})
  let events!: RoomEvents
  const calls: string[] = []
  const client: RoomClient = {
    aram() {},
    connect() {
      calls.push('connect')
    },
    create() {},
    battlefield() {},
    ban() {},
    configure() {},
    choose() {},
    swap() {},
    ready() {},
    start() {},
    rematch(e: RoomEvents) {
      events = e
    },
    join() {
      calls.push('join')
    },
    pick() {
      calls.push('pick')
    },
    leave() {
      calls.push('leave')
    },
    dispose() {
      calls.push('dispose')
    },
  }
  const lobby = new Lobby(stub as unknown as HTMLElement, {
    returning: { client, code: '0123', mode: 'classic', name: '春', url: 'wss://room.invalid/ws' },
    lang: 'tw',
    hero: 'frog',
    portrait: () => '',
    toast() {},
    prep() {},
    exit() {},
    battlefields() {},
    loadout: () => assert.fail('return must preserve the server seat'),
    play: () => calls.push('play'),
  })
  events.status('open')
  return { lobby, events, calls }
}

test('rematch retains the existing socket and seat through resume and the next match', (t) => {
  const { events, calls } = returning(t)
  events.room(party(), 'a')
  events.status('retrying')
  events.status('open')
  events.room(party(), 'a')
  events.play({} as Session)
  assert.deepEqual(calls, ['play'])
})

test('a failed return retains the code but discards the previous socket destination and seat name', (t) => {
  const { lobby, events, calls } = returning(t)
  events.error('expired')
  assert.equal(lobby['room'], undefined)
  assert.equal(lobby['retry'], 'join')
  assert.equal(lobby['page'].origin, 'https://game.invalid')
  assert.equal(lobby['code'], '0123')
  assert.equal(lobby['playerName'](), '奶蛙')
  assert.deepEqual(calls, ['dispose'])
})
