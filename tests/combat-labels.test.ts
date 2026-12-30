import assert from 'node:assert/strict'
import test from 'node:test'
import type { Frame, GameEvent } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { Overlay } from '../src/view/field-overlay.ts'
import type { Battle } from '../src/view/battle.ts'
import { CombatLabels } from '../src/view/combat-labels.ts'

const hit = (id: number): GameEvent => ({
  id,
  type: 'hit',
  time: 2,
  x: 10,
  z: 12,
  amount: 100.25 + id,
  team: 0,
  source: 1,
  target: 2,
})

function fixture() {
  const labels = new CombatLabels()
  const drawn = new Map<string, { x: number; y: number }>()
  let fonts = 0
  const c = {
    set font(_: string) {
      fonts++
    },
    strokeText() {},
    fillText(value: string, x: number, y: number) {
      drawn.set(value, { x, y })
    },
  } as unknown as CanvasRenderingContext2D
  const b = { screen: () => ({ x: 180, y: 175 }), surface: { width: 360, height: 740 } } as unknown as Battle
  return {
    drawn,
    render(events: GameEvent[], now: number, self?: number, bars?: Parameters<CombatLabels['draw']>[5]) {
      fonts = 0
      drawn.clear()
      labels.draw(c, b, events, now, self, bars)
      return fonts
    },
  }
}

test('overlapping hits and heals separate once and keep their paths as old hits disappear', () => {
  const { render, drawn } = fixture()
  const events = Array.from({ length: 8 }, (_, i) => hit(i + 1))
  events[0].time = 1.3
  events[1].type = 'heal'
  events[2].crit = true
  assert.equal(render(events, 2, 1), 2)
  assert.equal(drawn.size, 8)
  for (const a of drawn.values())
    for (const b of drawn.values())
      if (a !== b) assert.ok(Math.abs(a.x - b.x) >= 44 || Math.abs(a.y - b.y) >= 25)
  const heal = drawn.get('+102')!
  render(events.reverse(), 2.1, 1)
  assert.equal(drawn.size, 7)
  assert.equal(drawn.get('+102')!.x, heal.x)
  assert.ok(Math.abs(drawn.get('+102')!.y - heal.y + 3.8) < 0.001)
})

test('an impact clears a health bar and keeps its chosen path when the bar moves', () => {
  const { render, drawn } = fixture()
  render([hit(1)], 2, 1, [{ x: 125, y: 156, w: 110, h: 28 }])
  const placed = drawn.get('101')!
  assert.ok(placed.y < 139 || placed.y > 207 || Math.abs(placed.x - 180) > 76)
  render([hit(1)], 2.1, 1, [])
  assert.ok(Math.abs(drawn.get('101')!.y - placed.y + 3.8) < 0.001)
})

test('a four-tick heal can clear overlapping allied and enemy nameplates', () => {
  const { render, drawn } = fixture()
  const bars = [117, 169].map((y) => ({ x: 75, y, w: 210, h: 28 }))
  const burst = Array.from({ length: 4 }, (_, i) => ({
    ...hit(i + 1),
    type: 'heal' as const,
    time: 2 - i * 0.04,
  }))
  for (const time of [2, 2.45]) {
    render(burst, time, 1, bars)
    assert.equal(drawn.size, 4)
    for (const at of drawn.values())
      for (const bar of bars)
        assert.ok(at.y < bar.y - 16 || at.y - 18 > bar.y + 15, JSON.stringify({ at, bar }))
  }
})

test('redactions, nonlocal hits, invalid amounts and spectators never paint a cached number', () => {
  const { render, drawn } = fixture()
  render([hit(1)], 2, 1)
  assert.equal(drawn.size, 1)
  render(
    [
      { ...hit(1), x: -1 },
      { ...hit(2), z: -1 },
      { ...hit(3), source: 3 },
      { ...hit(4), time: 5 },
      { ...hit(5), target: 0 },
      { ...hit(6), amount: Infinity },
      { ...hit(7), amount: NaN },
      { ...hit(8), amount: 0.2 },
    ],
    2,
    1,
  )
  assert.equal(drawn.size, 0)
  render([hit(1)], 2, 2)
  assert.equal(drawn.size, 1)
  render([hit(1)], 2)
  assert.equal(drawn.size, 0)
})

test('reduced motion freezes the rise without merging simultaneous numbers', () => {
  Object.defineProperty(globalThis, 'matchMedia', { configurable: true, value: () => ({ matches: true }) })
  try {
    const { render, drawn } = fixture()
    const events = [hit(1), hit(2)]
    render(events, 2, 1)
    const first = new Map(drawn)
    assert.notDeepEqual(first.get('101'), first.get('102'))
    render(events, 2.5, 1)
    assert.deepEqual(drawn, first)
  } finally {
    Reflect.deleteProperty(globalThis, 'matchMedia')
  }
})

test('overlay batches fonts across heroes and hits and reuses the low-health gradient until resize', () => {
  let writes = 0,
    gradients = 0
  const text: string[] = []
  const context = {
    set font(_: string) {
      writes++
    },
    createRadialGradient() {
      gradients++
      return { addColorStop() {} }
    },
    fillText(value: string) {
      text.push(value)
    },
    setTransform() {},
    clearRect() {},
    fillRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    strokeText() {},
  }
  const surface = { width: 844, height: 390, tier: 0, gl: { domElement: { after() {} } } }
  const b = {
    surface,
    arena: { width: 80, height: 80, brush: [] },
    team: 0,
    flip: 1,
    screen: (p: { x: number }) => ({ x: p.x * 10, y: 170 }),
  } as unknown as Battle
  const labels = [1, 2, 3, 4].map((id) => {
    const u = unit(id, 'hero', 0, { x: id * 13, z: 5 })
    u.hero = 'tea'
    u.name = 'Milk ' + id
    u.hp = 100
    u.stats.hp = 1000
    u.stats.mp = 100
    return { u, x: u.x, z: u.z, height: 2 }
  })
  const frame = { time: 2, events: [hit(1), hit(2)] } as Frame
  Object.defineProperty(globalThis, 'devicePixelRatio', { configurable: true, value: 1 })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context, remove() {} }) },
  })
  try {
    const overlay = new Overlay(b, 'en')
    const draw = () => overlay.draw(frame, labels[0].u, labels, null, 'full')
    draw()
    draw()
    assert.equal(writes, 6)
    assert.equal(gradients, 1)
    assert.equal(text.length, 20)
    surface.width = 800
    draw()
    assert.equal(gradients, 2)
    overlay.dispose()
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'devicePixelRatio')
  }
})

test('packed Float64Array obstacle path matches Bar[] placement identically and handles bursts past initial capacity', () => {
  const make = () => {
    const labels = new CombatLabels()
    const drawn: { text: string; x: number; y: number; alpha: number; color: string }[] = []
    const ctx = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineJoin: 'round',
      textAlign: 'center',
      textBaseline: 'bottom',
      globalAlpha: 1,
      strokeText() {},
      fillText(value: string, x: number, y: number) {
        drawn.push({ text: value, x, y, alpha: ctx.globalAlpha, color: ctx.fillStyle })
      },
    }
    const c = ctx as unknown as CanvasRenderingContext2D
    const b = {
      screen: (_: unknown, __: number, out: { x: number; y: number }) => {
        out.x = 180
        out.y = 175
        return out
      },
      surface: { width: 360, height: 740 },
    } as unknown as Battle
    return { labels, drawn, c, b }
  }
  const bars = [
    { x: 125, y: 156, w: 110, h: 28 },
    { x: 75, y: 117, w: 210, h: 28 },
  ]
  const rects = new Float64Array([125, 156, 110, 28, 75, 117, 210, 28])
  const events: GameEvent[] = Array.from({ length: 12 }, (_, i) => ({
    ...hit(i + 1),
    type: i % 3 === 0 ? 'heal' : 'hit',
    crit: i % 4 === 0,
    amount: i === 11 ? 5120 : 100 + i,
    time: 2 - i * 0.03,
  }))
  const a = make(),
    p = make()
  for (const now of [2, 2.25, 2.75]) {
    a.drawn.length = p.drawn.length = 0
    a.labels.draw(a.c, a.b, events, now, 1, bars, bars.length)
    p.labels.drawWithRects(p.c, p.b, events, now, 1, rects, bars.length)
    assert.deepEqual(p.drawn, a.drawn)
  }

  // Growth past initial 32 capacity and bounded shrink after draining
  const burst: GameEvent[] = Array.from({ length: 140 }, (_, i) => ({
    ...hit(1000 + i),
    amount: 50 + i,
    time: 5,
  }))
  p.drawn.length = 0
  p.labels.drawWithRects(p.c, p.b, burst, 5, 1, rects, 0)
  assert.equal(p.drawn.length, 140)
  // Mutating an existing id to an invalid amount expires it on that frame
  const edited = [{ ...burst[0], amount: 0.2 }, burst[1]]
  p.drawn.length = 0
  p.labels.drawWithRects(p.c, p.b, edited, 5.1, 1, rects, 0)
  assert.equal(p.drawn.length, 1)
  assert.equal(p.drawn[0].text, '51')
  // Draining to empty works and leaves subsequent draws clean
  p.drawn.length = 0
  p.labels.drawWithRects(p.c, p.b, [], 6, 1, rects, 0)
  assert.equal(p.drawn.length, 0)
  p.labels.drawWithRects(p.c, p.b, [{ ...hit(9999), time: 6 }], 6, 1, rects, 0)
  assert.equal(p.drawn.length, 1)
  assert.equal(p.drawn[0].text, '10099')
})
