import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import type { Bridge } from '../src/bridge.ts'
import { heroes } from '../src/sim/heroes.ts'
import type { Frame, GameEvent, Lang } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { Deck } from '../src/ui/control/deck.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { Clarity }: typeof import('../src/ui/hud/clarity.ts') = require('../src/ui/hud/clarity.ts')
const { Haptics, canVibrate }: typeof import('../src/ui/haptics.ts') = require('../src/ui/haptics.ts')
const { prefs }: typeof import('../src/prefs.ts') = require('../src/prefs.ts')
delete require.extensions['.css']

class NodeStub extends EventTarget {
  dataset: Record<string, string> = {}
  nodes = new Map<string, NodeStub>()
  children: NodeStub[] = []
  removed = false
  hidden = false
  pulses = 0
  title = ''
  textContent = ''
  style = { setProperty() {} }
  classList = {
    toggle() {},
    remove() {},
    add: (name: string) => {
      if (name === 'mc-ready') this.pulses++
    },
  }
  querySelector(key: string): NodeStub {
    if (!this.nodes.has(key)) this.nodes.set(key, new NodeStub())
    return this.nodes.get(key)!
  }
  insertBefore(node: NodeStub) {
    this.children.push(node)
  }
  setAttribute() {}
  append(...nodes: NodeStub[]) {
    this.children.push(...nodes)
  }
  remove() {
    this.removed = true
  }
}

function battle(t: TestContext, lang: Lang = 'en', online = true) {
  const saved = { ...prefs }
  const doc = { hidden: false, createElement: () => new NodeStub(), createTextNode: (data: string) => ({ data }) }
  Object.assign(globalThis, { document: doc })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document')
    Object.assign(prefs, saved)
  })
  const me = unit(1, 'hero', 0, { x: 10, z: 0 })
  me.hero = 'frog'
  me.mp = 400
  const enemy = unit(2, 'hero', 1, { x: 20, z: 0 })
  const f = { roster: [me, enemy], events: [], time: 2, tick: 40, winner: null } as unknown as Frame
  const b = { id: me.id, team: me.team, online, lang, me: () => me } as Bridge
  const root = new NodeStub()
  return { doc, root, host: root as unknown as HTMLElement, me, b, f }
}

for (const [i, lang] of (['tw', 'en', 'cn'] as const).entries()) {
  test(lang + ' skill readiness requires a usable cooldown edge within one life', (t) => {
    const { host, me } = battle(t, lang)
    const deck = new Deck(host, ['r', 'e', 'q', 'attack'])
    const draw = (now: number) => deck.draw(me, now, lang, false, new Set())
    const pulses = () => deck.buttons.map(({ btn }) => (btn as unknown as NodeStub).pulses)
    draw(0)
    assert.deepEqual(pulses(), [0, 0, 0, 0])
    me.cd = [1, 1, 1]
    me.attackCd = 1
    draw(1)
    me.cd[2] = -0.001
    me.attackCd = 0
    draw(2)
    draw(2)
    assert.deepEqual(pulses(), [1, 0, 0, 0])
    assert.equal(
      deck.root.querySelector('.mc-notice')!.textContent,
      heroes.frog.skills[2].name[i] + [' 已就緒', ' ready', ' 已就绪'][i],
    )
    me.hp = 0
    draw(3)
    me.hp = 100
    me.cd[1] = 0
    draw(4)
    me.score.deaths++
    me.cd[0] = 0
    draw(5)
    me.cd[2] = 1
    draw(6)
    me.cd[2] = 0
    me.mp = 0
    draw(7)
    me.mp = 400
    draw(8)
    assert.deepEqual(pulses(), [1, 0, 0, 0])
    me.cd = [1, 1, 1]
    draw(9)
    me.cd = [0, 0, 0]
    draw(10)
    assert.deepEqual(pulses(), [2, 1, 1, 0])
    me.cd[0] = 1
    draw(11)
    me.buffs.silence = { source: 2, until: 13, value: 1 }
    me.cd[0] = 0
    draw(12)
    draw(13)
    assert.deepEqual(pulses(), [2, 1, 1, 0])
  })

  test(lang + ' reconnect and measured FPS update even while simulation time stands still', (t) => {
    const { host, root, b, f } = battle(t, lang)
    let now = 0
    t.mock.method(performance, 'now', () => now)
    const hud = new Clarity(host, b)
    const [pill, shell] = root.children
    assert.equal(pill.dataset.telemetry, '')
    const [rtt, reconnect] = pill.children
    hud.update(f)
    assert.equal(pill.children.length, 2)
    assert.equal(reconnect.hidden, true)
    prefs.showFps = true
    hud.update(f)
    const fps = pill.children[2]
    assert.equal(fps.dataset.fps, '')
    assert.equal(fps.title, ['顯示 FPS', 'Show FPS', '显示帧率'][i])
    assert.equal(fps.textContent, '— FPS')
    for (let n = 0; n < 30; n++) {
      now += 20
      hud.update(f)
    }
    prefs.quality = 'battery'
    Object.assign(b, { reconnecting: true, rttMs: 33 })
    hud.update(f)
    assert.equal(fps.textContent, '50 FPS')
    assert.equal(reconnect.textContent, ['重新連線中…', 'Reconnecting…', '正在重连…'][i])
    assert.ok(!reconnect.hidden && rtt.hidden)
    assert.equal(rtt.dataset.rtt, 'unknown')
    Object.assign(b, { reconnecting: false })
    hud.update(f)
    assert.ok(!reconnect.hidden && rtt.hidden)
    assert.equal(reconnect.dataset.reconnecting, 'restored')
    assert.equal(reconnect.textContent, ['已重新連線', 'Reconnected', '已重新连线'][i])
    now += 700
    Object.assign(b, { reconnecting: true })
    hud.update(f)
    assert.equal(reconnect.dataset.reconnecting, '')
    assert.equal(reconnect.textContent, ['重新連線中…', 'Reconnecting…', '正在重连…'][i])
    Object.assign(b, { reconnecting: false })
    hud.update(f)
    prefs.quality = 'detail'
    now += 2000
    hud.update(f)
    assert.ok(reconnect.hidden && !rtt.hidden)
    assert.equal(rtt.dataset.rtt, 'green')
    assert.equal(fps.textContent, '— FPS')
    assert.equal(root.children.length, 2)
    assert.equal(shell.children.length, 0)
    assert.equal(pill.children.length, 3)
    prefs.showFps = false
    hud.update(f)
    assert.ok(fps.removed)
    hud.dispose()
    assert.ok(root.children.every((n) => n.removed))
  })
}

test('RTT bands use the unrounded sample and preserve missing values', (t) => {
  const { host, b, f, root } = battle(t)
  const hud = new Clarity(host, b)
  for (const [rttMs, status] of [
    [39.99, 'green'],
    [40, 'yellow'],
    [100, 'yellow'],
    [100.01, 'red'],
    [-1, 'unknown'],
    [Infinity, 'unknown'],
    [undefined, 'unknown'],
  ] as const) {
    Object.assign(b, { rttMs })
    hud.update(f)
    assert.equal(root.children[0].children[0].dataset.rtt, status)
  }
  hud.dispose()
})

for (const online of [true, false]) {
  test(
    (online ? 'online' : 'offline') + ' vibration consumes only fresh local skills and hero kills once',
    (t) => {
      const { b, f, doc, me } = battle(t, 'en', online)
      const pulses: number[] = []
      const install = (value: unknown) =>
        Object.defineProperty(navigator, 'vibrate', { configurable: true, value })
      install((ms: number) => pulses.push(ms))
      t.after(() => {
        Reflect.deleteProperty(navigator, 'vibrate')
      })
      const feedback = new Haptics()
      let id = 0
      const append = (fields: Partial<GameEvent> = {}) => {
        f.events.push({
          type: 'cast',
          slot: 1,
          tag: 'frog',
          id: ++id,
          source: b.id,
          target: 2,
          time: f.time,
          team: b.team,
          x: 0,
          z: 0,
          ...fields,
        })
        feedback.update(f, b)
      }
      assert.equal(prefs.haptics, false)
      assert.ok(canVibrate())
      append()
      append()
      prefs.haptics = true
      feedback.update(f, b)
      append({ id: -3 })
      append({ source: 2 })
      append({ type: 'kill', target: 99 })
      append({ type: 'attack' })
      append({ slot: undefined })
      append({ tag: 'cat' })
      append({ time: 1 })
      append({ time: 3 })
      me.bot = true
      append()
      me.bot = false
      assert.deepEqual(pulses, [])
      append({ slot: 2 })
      feedback.update(f, b)
      append({ type: 'kill' })
      assert.deepEqual(pulses, [10, 10])
      const join = new Haptics()
      join.update(f, b)
      join.update(f, b)
      assert.deepEqual(pulses, [10, 10])
      prefs.muted = true
      append()
      prefs.muted = false
      feedback.update(f, b)
      doc.hidden = true
      append()
      doc.hidden = false
      Object.assign(b, { reconnecting: true })
      append()
      Object.assign(b, { reconnecting: false })
      feedback.update(f, b)
      f.tick++
      append()
      f.tick += 60
      f.time += 3
      append()
      assert.deepEqual(pulses, [10, 10])
      append({ slot: 0 })
      assert.deepEqual(pulses, [10, 10, 10])
      f.events.push({ ...f.events.at(-1)!, id: ++id })
      append({ type: 'kill' })
      feedback.update(f, b)
      assert.deepEqual(pulses, [10, 10, 10, 10])
      install(undefined)
      assert.equal(canVibrate(), false)
      append()
      install(() => {
        throw new Error('System policy')
      })
      append()
    },
  )
}

test('legacy and malformed saves opt out, both preferences persist independently of mute', async (t) => {
  let data = '{"muted":true}'
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => data,
      setItem: (_: string, v: string) => {
        data = v
      },
    },
  })
  t.after(() => {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const load = (id: number): Promise<typeof import('../src/prefs.ts')> => import(`../src/prefs.ts?hud=${id}`)
  const legacy = await load(0)
  assert.equal(legacy.prefs.showFps, false)
  assert.equal(legacy.prefs.haptics, false)
  data = '{"muted":true,"showFps":1,"haptics":"yes"}'
  const old = await load(1)
  assert.equal(old.prefs.haptics, false)
  assert.equal(old.prefs.showFps, false)
  old.prefs.showFps = true
  old.prefs.haptics = true
  old.savePrefs()
  const saved = (await load(2)).prefs
  assert.ok(saved.muted && saved.showFps && saved.haptics)
})

test('controller motors use only confirmed hero kills, ultimates, towers and the crystal ending', (t) => {
  const { b, f } = battle(t, 'en', true)
  const pulses: number[][] = []
  const motor = new Haptics((strength, ms) => {
    pulses.push([strength, ms])
  })
  const send = (type: GameEvent['type'], slot?: 0 | 1 | 2) => {
    f.events.push({
      type,
      id: f.events.length + 1,
      time: f.time,
      source: b.id,
      team: b.team,
      x: 0,
      z: 0,
      target: 2,
      tag: 'frog',
      slot,
    })
    motor.update(f, b)
    motor.update(f, b)
  }
  motor.update(f, b)
  send('kill')
  prefs.haptics = true
  send('cast', 1)
  send('cast', 2)
  send('kill')
  send('tower')
  prefs.muted = true
  send('tower')
  prefs.muted = false
  f.winner = b.team
  send('end')
  assert.deepEqual(pulses, [
    [0.26, 65],
    [0.45, 95],
    [0.32, 95],
    [0.58, 165],
  ])
})
