import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import type { Aim, Bridge } from '../src/bridge.ts'
import type { ActionCue } from '../src/net/feedback.ts'
import { norm } from '../src/sim/math.ts'
import type { GameEvent, Input } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

// Exercise the real input listeners and deck without loading the browser stylesheet.
const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { Control }: typeof import('../src/ui/control.ts') = require('../src/ui/control.ts')
delete require.extensions['.css']

class ElementStub extends EventTarget {
  dataset: Record<string, string> = {}
  classes = new Set<string>()
  classList = {
    contains: (k: string) => this.classes.has(k),
    toggle: (k: string, on: boolean) => (on ? this.classes.add(k) : this.classes.delete(k)),
    add: (k: string) => this.classes.add(k),
    remove: (k: string) => this.classes.delete(k),
  }
  css = new Map<string, string>()
  style = { setProperty: (name: string, value: string) => this.css.set(name, value) }
  offsetWidth = 120
  querySelector() {
    return new ElementStub()
  }
  closest() {
    return this
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 40, height: 40 }
  }
  hasPointerCapture() {
    return false
  }
  setPointerCapture() {}
  setAttribute() {}
  removeAttribute() {}
  append() {}
  remove() {}
}

function setup(t: TestContext, online = true) {
  const win = new EventTarget()
  let upright = false
  const doc = Object.assign(new EventTarget(), {
    createElement: () => new ElementStub(),
    createTextNode: (data: string) => ({ data }),
    body: { hasAttribute: (name: string) => name === 'data-rotate' && upright },
  })
  const pad = {
    id: '',
    mapping: 'standard',
    connected: true,
    index: 0,
    axes: [0, 0],
    buttons: [] as { pressed: boolean; value: number }[],
  }
  const globals = { window: win, document: doc, Element: ElementStub, innerWidth: 800, innerHeight: 600 }
  Object.assign(globalThis, globals)
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
  t.after(() => {
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key)
    Reflect.deleteProperty(navigator, 'getGamepads')
  })
  let now = 100
  t.mock.method(performance, 'now', () => now)
  const me = unit(1, 'hero', 0, { x: 10, z: 10 })
  me.hero = 'cat'
  me.items = ['sky']
  me.mp = 400
  const sent: Input[] = [],
    sounds: string[] = [],
    cues: ActionCue[] = []
  let shop = false,
    aim: Aim | null = null
  const bridge = {
    online,
    lang: 'en',
    me: () => me,
    frame: () => ({ winner: null, time: 1, units: [me] }),
    feedback: online ? { cues } : undefined,
    send: (input: Input) => sent.push(input),
    sound: (cue: string) => sounds.push(cue),
    vector: (x: number, z: number) => norm({ x, z }),
    aim: (a: Aim | null) => {
      aim = a
    },
    blocked: () => shop,
    shopOpen: () => shop,
  } as unknown as Bridge
  const control = new Control(new ElementStub() as unknown as HTMLElement, bridge)
  const deck = control['deck']
  const button = (key: string) => deck.buttons.find((b) => b.key === key)!.btn
  const lit = () => deck.buttons.filter((b) => b.btn.classList.contains('mc-held')).map((b) => b.key)
  const key = (code: string, down = true) =>
    win.dispatchEvent(
      Object.assign(new Event(down ? 'keydown' : 'keyup'), { code, getModifierState: () => false }),
    )
  const pointer = (
    type: string, id: number, x: number, y: number, target?: HTMLElement, mods?: Partial<MouseEvent>,
  ) => {
    const event = Object.assign(new Event('pointer' + type), {
      pointerId: id,
      clientX: x,
      clientY: y,
      button: 0,
      ...mods,
    })
    Object.defineProperty(event, 'timeStamp', { value: now })
    if (target) Object.defineProperty(event, 'target', { value: target })
    const receiver = target ? deck.root : win
    receiver.dispatchEvent(event)
  }
  function cue(type: GameEvent['type'], fields: Partial<GameEvent> = {}) {
    const seq = cues.length + 1
    cues.push({
      seq,
      age: 0,
      event: { type, id: -seq, time: 1, source: 1, target: 0, team: 0, x: 10, z: 10, ...fields },
    })
  }
  return {
    bridge,
    control,
    sent,
    sounds,
    me,
    cues,
    cue,
    key,
    pointer,
    button,
    lit,
    pad,
    rotate: (portrait: boolean) => {
      upright = portrait
      if (portrait) win.dispatchEvent(new Event('milky-rotate'))
      win.dispatchEvent(new Event('resize'))
    },
    field: deck.field,
    openShop: () => {
      shop = true
    },
    aim: () => aim,
    elapse: (ms: number) => {
      now += ms
    },
  }
}

test('keyboard chords send all turns before the next paint, with no repeats', (t) => {
  const { key, control, sent } = setup(t)
  key('KeyW')
  key('KeyD')
  key('KeyW', false)
  control.update()
  key('KeyD', false)
  control.update()
  assert.deepEqual(sent, [
    { move: { x: 0, z: -1 } },
    { move: norm({ x: 1, z: -1 }) },
    { move: { x: 1, z: 0 } },
    { move: { x: 0, z: 0 } },
  ])
})

test('turning upright releases a held stick once and ignores its remaining movement and release', (t) => {
  const { control, pointer, field, rotate, sent } = setup(t)
  pointer('down', 1, 100, 100, field)
  pointer('move', 1, 300, 100)
  rotate(true)
  control.update()
  pointer('move', 1, 90, 150)
  pointer('down', 2, 150, 100, field)
  pointer('move', 2, 150, 300)
  rotate(false)
  pointer('move', 1, 100, 300)
  pointer('up', 1, 100, 300)
  pointer('up', 2, 150, 300)
  control.update()
  assert.deepEqual(sent, [{ move: { x: 1, z: 0 } }, { move: { x: 0, z: 0 } }])
  pointer('down', 3, 100, 100, field)
  pointer('move', 3, 100, 300)
  assert.deepEqual(sent.at(-1), { move: { x: 0, z: 1 } })
})

test('holding D alone waits for the strafe threshold and releases without a spell', (t) => {
  const { key, control, sent, elapse } = setup(t)
  key('KeyD')
  elapse(124)
  control.update()
  assert.equal(sent.length, 0)
  elapse(1)
  control.update()
  key('KeyD', false)
  assert.deepEqual(sent, [{ move: { x: 1, z: 0 } }, { move: { x: 0, z: 0 } }])
})

test('captured stick keeps small turns through shop multitouch and stops once', (t) => {
  const { control, pointer, field, openShop, sent } = setup(t)
  pointer('down', 1, 100, 100, field)
  pointer('move', 1, 300, 100)
  pointer('move', 1, 300, 101)
  pointer('move', 1, 300, 101)
  openShop()
  control.update()
  pointer('move', 2, 50, 50)
  pointer('move', 1, 100, 200)
  pointer('up', 1, 100, 200)
  control.update()
  assert.deepEqual(sent, [
    { move: { x: 1, z: 0 } },
    { move: norm({ x: 200, z: 1 }) },
    { move: { x: 0, z: 1 } },
    { move: { x: 0, z: 0 } },
  ])
})

test('the exposed stick and skill buttons can take new contacts beside an open shop', (t) => {
  const { control, pointer, field, button, openShop, sent } = setup(t)
  openShop()
  control.update()
  pointer('down', 1, 100, 100, field)
  pointer('move', 1, 200, 100)
  pointer('down', 2, 500, 400, button('q'))
  pointer('up', 2, 500, 400)
  pointer('up', 1, 200, 100)
  assert.deepEqual(sent[0].move, { x: 1, z: 0 })
  assert.ok(sent.some((cmd) => cmd.action?.type === 'skill'))
  assert.deepEqual(sent.at(-1)?.move, { x: 0, z: 0 })
})

test('a released cast or D tap lights on the first paint without faking cooldowns', (t) => {
  const { control, key, pointer, button, lit, sent, cue, cues, me } = setup(t)
  pointer('down', 1, 500, 400, button('q'))
  pointer('up', 1, 500, 400)
  key('KeyD')
  key('KeyD', false)
  assert.deepEqual(
    sent.map((i) => i.action?.type),
    ['skill', 'spell'],
  )
  cue('cast', { slot: 0 })
  cue('spell', { tag: 'flash' })
  control.update()
  assert.deepEqual(lit(), ['q', 'spell'])
  assert.equal(button('q').ariaDisabled, 'false')
  assert.equal(button('q').classList.contains('mc-cooling'), false)
  cue('cast', { slot: 1 })
  cue('cast', { slot: 2 })
  control.update()
  assert.deepEqual(lit(), ['q', 'e', 'r', 'spell'])
  me.cd[0] = 3
  for (const c of cues) c.age = 0.15
  control.update()
  assert.deepEqual(lit(), [])
  assert.equal(button('q').ariaDisabled, 'true')
  assert.equal(sent.length, 2)
})

test('attack targeting, regen, recall and equipment cues respect held inputs and ignore buys', (t) => {
  const { control, key, lit, cue, cues, sent } = setup(t)
  key('KeyX')
  key('KeyX', false)
  cue('attack')
  cue('spell', { tag: 'restore' })
  cue('recall')
  cue('effect', { tag: 'item-sky' })
  control.update()
  assert.deepEqual(lit(), ['last', 'recall', 'heal', 'active'])
  key('Space')
  cues.length = 0
  cue('buy')
  cue('effect', { tag: 'unrelated' })
  control.update()
  assert.deepEqual(lit(), ['attack'])
  key('Space', false)
  control.update()
  assert.deepEqual(lit(), [])
  assert.deepEqual(sent, [{ action: { type: 'last' } }, { action: { type: 'attack' } }])
})

test('offline stick takes priority over gamepad, and drag cancellation sends no cast', (t) => {
  const { control, pad, pointer, field, button, lit, aim, sent, sounds } = setup(t, false)
  pad.axes[0] = 1
  control.update()
  pointer('down', 1, 100, 100, field)
  pointer('move', 1, 100, 200)
  pointer('down', 2, 500, 400, button('e'))
  control.update()
  assert.deepEqual(lit(), ['e'])
  pointer('move', 2, 20, 20)
  assert.equal(aim()?.cancel, true)
  assert.deepEqual(sounds, [])
  pointer('up', 2, 20, 20)
  assert.deepEqual(sounds, ['cancelAim'])
  pointer('up', 1, 100, 200)
  control.update()
  assert.equal(aim(), null)
  assert.deepEqual(lit(), [])
  assert.deepEqual(sent, [
    { move: { x: 1, z: 0 } },
    { move: { x: 0, z: 0 } },
    { move: { x: 0, z: 1 } },
    { move: { x: 1, z: 0 } },
  ])
})

test('pointer loss and an interrupted aim stay silent, an intentional cancel ticks once', (t) => {
  const { pointer, key, button, rotate, sounds, sent } = setup(t)
  pointer('down', 1, 500, 400, button('e'))
  pointer('cancel', 1, 500, 400)
  pointer('down', 2, 500, 400, button('e'))
  rotate(true)
  rotate(false)
  pointer('up', 2, 500, 400)
  assert.deepEqual(sounds, [])
  pointer('down', 3, 500, 400, button('e'))
  key('Escape')
  pointer('up', 3, 500, 400)
  assert.deepEqual(sounds, ['cancelAim'])
  assert.deepEqual(sent, [])
})

test('D alone starts moving immediately while the spell is on cooldown', (t) => {
  const { key, sent, me } = setup(t)
  me.spellCd = 1
  key('KeyD')
  assert.deepEqual(sent, [{ move: { x: 1, z: 0 } }])
  key('KeyD', false)
  assert.deepEqual(sent.at(-1), { move: { x: 0, z: 0 } })
})

test('only online R and spell taps signal, never a hold, drag, cancel or keyboard shortcut', (t) => {
  const { control, pointer, key, button, me, sent, bridge, elapse, aim } = setup(t)
  me.cd[2] = me.spellCd = 1.51
  control.update()
  assert.equal(button('r').ariaDisabled, 'false')
  assert.ok(button('r').classList.contains('mc-cooling'))
  const down = (name: string, mods?: Partial<MouseEvent>) => pointer('down', 2, 500, 400, button(name), mods)
  const up = () => pointer('up', 2, 502, 400)
  down('r')
  assert.equal(aim(), null)
  pointer('move', 2, 520, 400)
  up()
  down('spell')
  pointer('cancel', 2, 500, 400)
  down('r')
  elapse(300)
  up()
  key('KeyR')
  key('KeyR', false)
  bridge.online = false
  down('spell')
  up()
  assert.equal(sent.length, 0)
  bridge.online = true
  down('r')
  me.cd[2] = 0
  up()
  down('spell')
  up()
  me.spellCd = 0
  down('r', { altKey: true })
  up()
  down('spell', { shiftKey: true })
  up()
  assert.deepEqual(sent.map((input) => input.signal?.id), ['ultimate', 'summoner', 'ultimate', 'summoner'])
  me.spellCd = 1.5
  down('spell')
  up()
  assert.equal(sent.at(-1)?.action?.type, 'spell')
})

test('stunned casts reach the buffer once, prediction changes the ring between ticks and Escape keeps steering', (t) => {
  const { control, key, me, sent, bridge, pointer, field } = setup(t)
  me.buffs.stun = { until: 1.1, source: 2, value: 1 }
  me.cd[2] = me.spellCd = me.activeCd = me.healCd = 0.1
  const queued = () =>
    control['deck'].buttons.filter((b) => b.btn.classList.contains('mc-queued')).map((b) => b.key)
  for (const [code, name] of [['KeyR', 'r'], ['KeyD', 'spell'], ['KeyG', 'active'], ['KeyF', 'heal']]) {
    key(code)
    control.update()
    control.update()
    key(code, false)
    Object.assign(bridge, { queued: sent.at(-1)?.action })
    control.update()
    assert.deepEqual(queued(), [name])
  }
  assert.deepEqual(sent.map((i) => i.action?.type), ['skill', 'spell', 'active', 'heal'])
  pointer('down', 1, 100, 100, field)
  pointer('move', 1, 200, 100)
  key('Escape')
  assert.deepEqual(sent.slice(-2), [{ action: { type: 'stop' } }, { move: { x: 1, z: 0 } }])
  Object.assign(bridge, { queued: undefined })
  control.update()
  assert.deepEqual(queued(), [])
})

test('Switch stick deflection, aim fallback, cancel and hot unplug agree with the live controls', (t) => {
  const { pad, control, aim, sent } = setup(t)
  pad.id = 'Joy-Con (L/R)'
  const deck = control['deck']
  const stick = deck.stick as unknown as ElementStub
  const set = (axes: number[], ...keys: number[]) => {
    pad.axes = axes
    pad.buttons = Array.from({ length: 16 }, (_, i) => ({
      pressed: keys.includes(i),
      value: Number(keys.includes(i)),
    }))
    control.update()
  }
  set([0, 0])
  assert.equal(deck.buttons.find((b) => b.key === 'attack')?.hint.textContent, 'ZR / A')
  set([1, 0], 4)
  assert.equal(stick.css.get('--mc-x'), '82.5%')
  assert.ok(stick.classList.contains('mc-drag'))
  assert.equal(deck.cancel.hidden, false)
  assert.ok(aim()!.center.x > 10)
  set([1, 0, 0, -1], 4)
  assert.ok(aim()!.center.z < 10)
  set([1, 0], 0, 4)
  assert.equal(aim(), null)
  set([0, 0])
  assert.equal(stick.css.get('--mc-x'), '0%')
  assert.equal(stick.classList.contains('mc-drag'), false)
  set([0, 1], 4)
  assert.ok(aim())
  pad.connected = false
  control.update()
  assert.equal(deck.cancel.hidden, true)
  assert.equal(aim(), null)
  assert.ok(!sent.some((input) => input.action))
  assert.deepEqual(sent.at(-1), { move: { x: 0, z: 0 } })
})

test('single Joy-Con SR cancels a held cast without also consuming the heal', (t) => {
  const { pad, control, aim, sent } = setup(t)
  pad.id = 'Joy-Con (R)'
  const step = (...keys: number[]) => {
    pad.buttons = Array.from({ length: 16 }, (_, i) => ({
      pressed: keys.includes(i),
      value: Number(keys.includes(i)),
    }))
    control.update()
  }
  step()
  step(2)
  assert.ok(aim())
  step(2, 5)
  assert.equal(aim(), null)
  step(5)
  step()
  assert.deepEqual(sent, [])
  step(5)
  step()
  assert.deepEqual(sent, [{ action: { type: 'heal' } }])
})
