import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import type { Aim, Bridge } from '../src/bridge.ts'
import type { Input } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { Shop } from '../src/ui/hud/shop.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { Control }: typeof import('../src/ui/control.ts') = require('../src/ui/control.ts')
const { watchPads }: typeof import('../src/ui/gamepad.ts') = require('../src/ui/gamepad.ts')
delete require.extensions['.css']

class Button extends EventTarget {
  dataset = {}
  style = { setProperty() {} }
  classList = { add() {}, remove() {}, toggle() {} }
  captured = new Set<number>()
  setPointerCapture(id: number) { this.captured.add(id) }
  hasPointerCapture(id: number) { return this.captured.has(id) }
  releasePointerCapture(id: number) { this.captured.delete(id) }
  closest() { return this }
  querySelector() { return new Button() }
  getBoundingClientRect() { return { left: 0, top: 0, width: 40, height: 40 } }
  append() {}
  remove() {}
  setAttribute() {}
  removeAttribute() {}
}

function setup(t: TestContext) {
  const win = new EventTarget()
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    body: { hasAttribute: () => false },
    createElement: () => new Button(),
    createTextNode: (data: string) => ({ data }),
  })
  const globals = { window: win, document: doc, Element: Button, innerWidth: 800, innerHeight: 400 }
  Object.assign(globalThis, globals)
  const me = unit(1, 'hero', 0, { x: 10, z: 10 })
  me.hero = 'cat'
  me.mp = 400
  const sent: Input[] = [], tips: string[] = []
  let aim: Aim | null = null, time = 1
  const bridge = {
    lang: 'en', mode: 'duel', arena: { mode: 'duel' },
    me: () => me,
    frame: () => ({ winner: null, time, units: [me], roster: [me] }),
    blocked: () => false,
    vector: (x: number, z: number) => ({ x, z }),
    send: (input: Input) => sent.push(input),
    tip: (step: string) => tips.push(step),
    aim: (value: Aim | null) => { aim = value },
    sound() {},
  } as unknown as Bridge
  const control = new Control(new Button() as unknown as HTMLElement, bridge, true)
  t.after(() => {
    control.dispose()
    for (const k of Object.keys(globals)) Reflect.deleteProperty(globalThis, k)
  })
  const deck = control['deck']
  const skill = deck.buttons.find(({ key }) => key === 'q')!.btn
  function pointer(type: string, pointerId: number, clientX: number, target?: HTMLElement) {
    const event = Object.assign(new Event(type), { button: 0, pointerId, clientX, clientY: 20 })
    if (target) Object.defineProperty(event, 'target', { value: target })
    ;(target ? deck.root : win).dispatchEvent(event)
  }
  const key = (code: string, down = true) =>
    win.dispatchEvent(Object.assign(new Event(down ? 'keydown' : 'keyup'), { code, getModifierState: () => false }))
  return { doc, win, control, deck, skill, sent, tips, pointer, key, aim: () => aim, advance: () => time++, me, bridge }
}

for (const event of ['visibilitychange', 'pageshow']) {
  test(`${event} alone cancels old contacts and recovers even without focus`, (t) => {
    const { doc, win, control, deck, skill, sent, tips, pointer, key, aim, advance } = setup(t)
    const resume = () => (event === 'pageshow' ? win : doc).dispatchEvent(new Event(event))
    pointer('pointerdown', 1, 20, deck.field)
    assert.deepEqual(tips, [])
    pointer('pointermove', 1, 40)
    pointer('pointermove', 1, 50)
    key('Space')
    pointer('pointerdown', 2, 80, skill)
    pointer('pointermove', 2, 20)
    assert.equal(aim()?.cancel, true)
    assert.deepEqual(tips, ['move', 'aim'])
    assert.ok(deck.field.hasPointerCapture(1) && skill.hasPointerCapture(2))
    resume()
    assert.equal(aim(), null)
    assert.ok(!deck.field.hasPointerCapture(1) && !skill.hasPointerCapture(2))
    assert.deepEqual(sent.at(-1), { move: { x: 0, z: 0 } })
    const count = sent.length
    advance()
    control.update()
    pointer('pointermove', 1, 100)
    pointer('pointerup', 1, 100)
    pointer('pointerup', 2, 100)
    key('Space', false)
    assert.equal(sent.length, count)

    win.dispatchEvent(new Event('blur'))
    control.update()
    assert.equal(deck.root.inert, true)
    resume()
    assert.equal(deck.root.inert, false)
    pointer('pointerdown', 3, 80, skill)
    pointer('pointerup', 3, 80)
    assert.equal(sent.at(-1)?.action?.type, 'skill')
  })
}

test('hide clears movement and pending keyboard casts before the old keyup', (t) => {
  const { doc, win, sent, key, aim } = setup(t)
  key('KeyW')
  key('KeyQ')
  assert.ok(aim())
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(aim(), null)
  win.dispatchEvent(new Event('pagehide'))
  doc.hidden = false
  win.dispatchEvent(new Event('pageshow'))
  key('KeyW', false)
  key('KeyQ', false)
  assert.deepEqual(sent, [{ move: { x: 0, z: -1 } }, { move: { x: 0, z: 0 } }])
})

test('controller polling resumes without a focus event and probes again on a lone pageshow', (t) => {
  const { win, doc } = setup(t)
  let reads = 0
  Object.defineProperty(navigator, 'getGamepads', {
    configurable: true,
    value: () => { reads++; return [] },
  })
  t.after(() => { Reflect.deleteProperty(navigator, 'getGamepads') })
  const poll = watchPads(() => {})
  win.dispatchEvent(new Event('blur'))
  poll(1)
  assert.equal(reads, 0)
  doc.dispatchEvent(new Event('visibilitychange'))
  poll(2)
  assert.equal(reads, 1)
  win.dispatchEvent(new Event('pageshow'))
  poll(3)
  assert.equal(reads, 2)
})

test('only a validated quick purchase advances the buy tip', (t) => {
  const { bridge, me, tips } = setup(t)
  const shop = new Shop(bridge, Object.assign(new Button(), { ownerDocument: document }) as unknown as HTMLElement)
  me.gold = 0
  shop.buy('flippers', true)
  me.gold = 500
  shop.buy('flippers')
  assert.deepEqual(tips, [])
  shop.buy('flippers', true)
  assert.deepEqual(tips, ['buy'])
})
