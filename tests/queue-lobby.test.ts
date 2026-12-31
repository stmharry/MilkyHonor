import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import type { Room, RoomClient, RoomEvents } from '../src/net/api.ts'
import type { Lang, Session } from '../src/sim/types.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { Lobby }: typeof import('../src/ui/lobby.ts') = require('../src/ui/lobby.ts')
delete require.extensions['.css']

function match(queue: 'aram' | 'ranked'): Room {
  const room: Room = {
    queue,
    matchId: 'matched-00000001',
    code: '1234',
    mode: queue === 'aram' ? 'aram' : 'classic',
    phase: 'lobby',
    host: 'a',
    banned: [],
    members: [
      {
        key: 'a',
        connected: true,
        ready: false,
        team: 0,
        lane: 'jungle',
        hero: 'dog',
        spell: 'smite',
        name: '春',
      },
    ],
  }
  if (queue === 'aram') {
    room.aram = { hands: ['frog', 'cat', 'rabbit', 'dog', 'tea'], dice: 2, bench: ['soy'] }
    room.draftRemainingMs = 20_000
  } else {
    room.draft = { stage: 'ban', key: 'a', turn: 0, team: 0, remainingMs: 15_000, slots: [] }
  }
  return room
}

// Record controls from the real initial render as well as subsequent room messages.
function adopt(t: TestContext, room: Room, lang: Lang = 'en') {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  class Control {
    className = ''
    dataset: Record<string, string> = {}
    title = ''
    textContent = ''
    disabled = false
    classList = { toggle() {}, add() {} }
    children: Control[] = []
    constructor(readonly tag = '') {}
    append(...items: (Control | string)[]) {
      for (const item of items) {
        if (typeof item === 'string') this.textContent += item
        else this.children.push(item)
      }
    }
    querySelectorAll(tag: string): Control[] {
      return this.children.flatMap((c) => [...(c.tag === tag ? [c] : []), ...c.querySelectorAll(tag)])
    }
    contains() {
      return false
    }
    querySelector() {}
    replaceChildren() {}
    remove() {}
    setAttribute() {}
    onclick() {}
  }
  const nodes: Control[] = []
  const globals = {
    window: globalThis,
    location: new URL('https://game.invalid/'),
    HTMLButtonElement: Control,
    document: {
      createElement(tag: string) {
        const node = new Control(tag)
        nodes.push(node)
        return node
      },
    },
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
  const calls: unknown[] = []
  let events!: RoomEvents
  const unexpected = () => assert.fail('unexpected private room command')
  const client: RoomClient = {
    adopt(e, initial, key) {
      events = e
      calls.push(['adopt', initial, key])
      events.room(initial, key)
    },
    pick(pick) {
      calls.push(['pick', pick.hero, pick.spell])
    },
    aram(...args) {
      calls.push(args)
    },
    choose(...args) {
      calls.push(args)
    },
    leave() {
      calls.push('leave')
    },
    dispose() {
      calls.push('dispose')
    },
    connect: unexpected,
    create: unexpected,
    join: unexpected,
    rematch: unexpected,
    ready: unexpected,
    start: unexpected,
    ban: unexpected,
    swap: unexpected,
    configure: unexpected,
    battlefield: unexpected,
  }
  const lobby = new Lobby(new Control() as unknown as HTMLElement, {
    returning: {
      client,
      url: 'wss://game.invalid/ws',
      mode: room.mode,
      name: '春',
      code: room.code,
      matched: { room, key: 'a' },
    },
    hero: 'dog',
    lang,
    portrait: (hero) => hero,
    loadout: () => ({ build: [], runes: [] }),
    matched: (mode, id) => calls.push([mode, id]),
    play: () => calls.push('play'),
    exit: () => calls.push('exit'),
    toast: (text) => calls.push(text),
    prep(hero) {
      calls.push(['loadout', hero])
    },
    quickLook(hero) {
      calls.push(['looks', hero])
    },
    battlefields() {},
  })
  const all = (name: string) => nodes.filter((n) => n.className.split(' ').includes(name))
  const update = (next: Room) => {
    nodes.length = 0
    events.room(next, 'a')
  }
  const advance = (ms: number) => {
    now += ms
    t.mock.timers.tick(ms)
  }
  assert.deepEqual(calls.splice(0, 2), [
    ['adopt', room, 'a'],
    [room.queue, room.matchId],
  ])
  assert(events.waitForScene)
  assert.equal(all('ml-seat').length, room.phase === 'lobby' ? 10 : 0)
  assert(all('ml-seat').every((seat) => seat.disabled && !seat.title.includes('Host')))
  for (const name of ['ml-entry', 'ml-back', 'ml-code', 'ml-invite', 'ml-invitation', 'ml-party', 'ml-gold'])
    assert.equal(all(name).length, 0, name)
  const status = (value: Parameters<RoomEvents['status']>[0]) => {
    nodes.length = 0
    events.status(value)
  }
  return { events, all, calls, advance, update, status }
}

test('matched ARAM adopts once, keeps the hand playable and follows the server deadline on resume', (t) => {
  const room = match('aram')
  const { events, all, calls, update, advance } = adopt(t, room)
  assert.equal(all('ml-clock')[0].textContent, '20s')
  all('ml-reserve')[0].onclick()
  all('ml-jade')[0].onclick()
  all('ml-spell')[0].onclick()
  assert.deepEqual(calls.splice(0), [
    ['pick', 'dog', 'smite'],
    ['dog', 'soy'],
    ['dog'],
    ['pick', 'dog', 'flash'],
  ])
  events.status('retrying')
  events.status('open')
  update({ ...room, draftRemainingMs: 1150 })
  assert.equal(all('ml-clock')[0].textContent, '2s')
  advance(151)
  assert.equal(all('ml-clock')[0].textContent, '1s')
  advance(1000)
  assert.equal(all('ml-clock')[0].textContent, '0s')
  assert(all('ml-reserve')[0].disabled)
  assert.equal(all('ml-skills')[0].disabled, false)
  all('ml-jade')[0].onclick()
  all('ml-spell')[0].onclick()
  assert.deepEqual(calls, [])
  update({ ...room, phase: 'match', aram: undefined })
  assert.equal(all('ml-clock').length, 0)
  events.play({} as Session)
  assert.deepEqual(calls, ['play'])
})

test('matched ranked uses the assigned lane, turn clock and draft actions through automatic launch', (t) => {
  const room = match('ranked')
  const { events, all, calls, update } = adopt(t, room, 'tw')
  assert.match(all('ml-title')[0].textContent, /排位賽 · 打野/)
  assert.equal(all('ml-clock')[0].textContent, '15s')
  all('ml-hero')
    .find((b) => b.dataset.draftHero === 'cat')!
    .onclick()
  assert.deepEqual(calls, [], 'first tap previews a ban')
  const ban = all('ui-btn--danger')[0]
  assert.match(ban.textContent, /禁用 · 奶貓/)
  ban.onclick()
  ban.onclick()
  assert.equal(ban.disabled, true)
  update({ ...room, draft: { ...room.draft!, turn: 2, stage: 'pick', lane: 'jungle' } })
  all('ml-hero')
    .find((b) => b.dataset.draftHero === 'dog')!
    .onclick()
  const lock = all('ui-btn--hero')[0]
  assert.match(lock.textContent, /鎖定 · 奶狗/)
  assert.deepEqual(calls, [[0, 'cat']], 'pick also needs explicit confirmation')
  lock.onclick()
  lock.onclick()
  assert.deepEqual(calls.splice(0), [
    [0, 'cat'],
    [
      2,
      'dog',
      {
        hero: 'dog',
        name: '春',
        team: 0,
        lane: 'jungle',
        spell: 'smite',
        build: [],
        runes: [],
      },
    ],
  ])
  update({ ...room, draft: { ...room.draft!, stage: 'locked', remainingMs: 0 } })
  assert.equal(all('ml-gold').length, 0)
  update({ ...room, phase: 'match', draft: undefined })
  assert.equal(all('ml-hero').length, 0)
  events.play({} as Session)
  assert.deepEqual(calls, ['play'])
})

test('ranked inspection survives broadcasts without granting permission to choose or edit', (t) => {
  const room = match('ranked')
  room.banned = ['cat']
  room.draft = {
    ...room.draft!, stage: 'pick', turn: 3, key: 'b', lane: 'mid',
    slots: [{ team: 1, lane: 'clash', hero: 'rabbit' }],
  }
  const { all, calls, update, advance, status } = adopt(t, room)
  const tile = (id: string) => all('ml-hero').find((b) => b.dataset.draftHero === id)!
  const name = () => all('ml-draft-selection')[0].children[0].textContent
  const editors = () => all('ui-btn--secondary').filter((b) => ['loadout', 'looks'].includes(b.dataset.draftTool))
  const gated = () => {
    assert.equal(all('ml-skills')[0].disabled, false)
    const actions = [...all('ui-btn--hero'), ...editors()]
    assert.equal(actions.length, 3)
    for (const b of actions) {
      assert(b.disabled)
      b.onclick() // Even a stale or programmatic activation must be harmless.
    }
    assert.deepEqual(calls, [])
  }
  const preview = (id: string) => {
    const button = tile(id)
    assert(!button.disabled && 'unavailable' in button.dataset)
    button.onclick()
    gated()
  }
  const initial = name()
  gated()
  preview('frog')
  const frog = name()
  assert.notEqual(initial, frog)
  update({ ...room })
  assert.equal(name(), frog)
  gated()
  const turn = { ...room, draft: { ...room.draft, turn: 4, key: 'a', lane: 'jungle' as const } }
  update(turn)
  assert.equal(name(), initial)
  gated()
  preview('cat')
  preview('rabbit')
  tile('frog').onclick()
  assert(!all('ui-btn--hero')[0].disabled)
  for (const b of editors()) {
    assert(!b.disabled)
    b.onclick()
  }
  assert.deepEqual(calls.splice(0), [['loadout', 'frog'], ['looks', 'frog']])
  all('ui-btn--hero')[0].onclick()
  assert.equal(calls.splice(0).length, 1)
  preview('dog')
  update({ ...turn })
  gated()
  status('retrying')
  status('open')
  preview('frog')
  update(turn)
  gated()
  tile('frog').onclick()
  advance(15_001)
  preview('frog')
  update(turn)
  gated()
  update({ ...turn, draft: { ...turn.draft, stage: 'locked', remainingMs: 0 } })
  tile('frog').onclick()
  assert.equal(name(), frog)
  assert.equal(all('ml-skills')[0].disabled, false)
  assert.deepEqual(calls, [])
})

test('a lost match exits without offering its internal code for private re-entry', (t) => {
  const { events, all, calls } = adopt(t, match('ranked'), 'cn')
  assert.match(all('ml-title')[0].textContent, /排位赛/)
  events.status('closed')
  assert.deepEqual(calls, ['leave', 'dispose', 'exit', '无法连接，请检查服务器。'])
  assert.equal(all('ml-entry').length, 0)
})

test('rejoining a live ranked game skips the draft without sending another pick', (t) => {
  const { events, all, calls } = adopt(t, { ...match('ranked'), phase: 'match', draft: undefined })
  assert.equal(all('ml-entering').length, 1)
  assert.equal(all('ml-hero').length, 0)
  events.play({} as Session)
  assert.deepEqual(calls, ['play'])
})
