import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { Bridge } from '../src/bridge.ts'
import { arenas } from '../src/sim/maps.ts'
import type { Arena, Frame, GameEvent, Signal, Team, Vec } from '../src/sim/types.ts'
import { Minimap } from '../src/ui/hud/minimap.ts'

// Exercise the canvas listeners with a CSS box offset from the viewport origin.
class Canvas extends EventTarget {
  captured = new Set<number>()
  arcs: (Vec & { r: number })[] = []
  setPointerCapture(id: number) {
    this.captured.add(id)
  }
  hasPointerCapture(id: number) {
    return this.captured.has(id)
  }
  releasePointerCapture(id: number) {
    this.captured.delete(id)
  }
  getBoundingClientRect() {
    return { left: 20, top: 40, width: 160, height: 80 }
  }
  getContext() {
    return {
      canvas: this,
      setTransform() {},
      scale() {},
      save() {},
      restore() {},
      moveTo() {},
      lineTo() {},
      beginPath() {},
      stroke() {},
      fill() {},
      fillRect() {},
      drawImage() {},
      putImageData() {},
      arc: (x: number, z: number, r: number) => this.arcs.push({ x, z, r }),
      createImageData: (width: number, height: number) => ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4),
      }),
    }
  }
  pointer(type: string, time: number, clientX = 60, clientY = 100, pointerId = 2, button = 0) {
    const event = Object.assign(new Event(type), { pointerId, button, clientX, clientY, isPrimary: false })
    Object.defineProperty(event, 'timeStamp', { value: time })
    this.dispatchEvent(event)
  }
}

function setup(t: TestContext, arena: Arena = arenas.classic, team: Team = 0) {
  const canvas = new Canvas()
  const win = new EventTarget()
  Object.assign(globalThis, { window: win, document: { createElement: () => new Canvas() } })
  const peeks: (Vec | null)[] = []
  const sent: Signal[] = []
  const b = {
    arena,
    team,
    mode: arena.mode,
    blocked: () => false,
    peek: (p: Vec | null) => peeks.push(p),
    viewport: { width: 800, height: 400 },
    world: (x: number, z: number) => ({ x, z }),
  } as unknown as Bridge
  const map = new Minimap(canvas as unknown as HTMLCanvasElement, b, (signal) => sent.push(signal))
  t.after(() => {
    map.dispose()
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'document')
  })
  return { canvas, win, map, b, peeks, sent }
}

for (const arena of Object.values(arenas))
  for (const team of [0, 1] as const)
    test(`a quick second-finger tap maps to the ${arena.mode} arena for team ${team}`, (t) => {
      const { canvas, peeks, sent } = setup(t, arena, team)
      const at = { x: arena.width * (team ? 0.75 : 0.25), z: arena.height * (team ? 0.25 : 0.75) }
      canvas.pointer('pointerdown', 10)
      assert.deepEqual(peeks, [])
      assert.ok(canvas.hasPointerCapture(2))
      canvas.pointer('pointermove', 40, 150, 70, 1)
      canvas.pointer('pointerup', 50, 150, 70, 1)
      assert.ok(canvas.hasPointerCapture(2))
      assert.equal(sent.length, 0)
      canvas.pointer('pointermove', 60, 63, 98)
      canvas.pointer('pointerup', 90)
      canvas.pointer('lostpointercapture', 91)
      assert.equal(canvas.captured.size, 0)
      assert.deepEqual(peeks, [null])
      assert.deepEqual(sent, [{ id: 'beacon', at }])
    })

test('peeking clamps outside the map and never pings on a return drag, displaced release or hold', (t) => {
  const { canvas, peeks, sent } = setup(t)
  canvas.pointer('pointerdown', 0)
  canvas.pointer('pointermove', 50, 230, 20)
  assert.deepEqual(peeks.at(-1), { x: arenas.classic.width, z: 0 })
  canvas.pointer('pointerup', 100)
  canvas.pointer('pointerdown', 110)
  canvas.pointer('pointermove', 140, 70, 100)
  canvas.pointer('pointerup', 170)
  canvas.pointer('pointerdown', 200)
  canvas.pointer('pointerup', 260, 70, 100)
  canvas.pointer('pointerdown', 300)
  canvas.pointer('pointerup', 700)
  assert.equal(peeks.filter((p) => p === null).length, 4)
  assert.equal(canvas.captured.size, 0)
  assert.deepEqual(sent, [])
})

test('cancel, capture loss, blur, HUD release, blocking and disposal abandon the tap', (t) => {
  const { canvas, map, win, b, peeks, sent } = setup(t)
  canvas.pointer('pointerdown', 0, 60, 100, 2, 2)
  assert.equal(peeks.length, 0)
  for (const interrupt of [
    () => canvas.pointer('pointercancel', 30),
    () => canvas.pointer('lostpointercapture', 30),
    () => win.dispatchEvent(new Event('blur')),
    () => map.release(),
    () => {
      b.blocked = () => true
    },
    () => map.dispose(),
  ]) {
    canvas.pointer('pointerdown', 10)
    assert.ok(canvas.hasPointerCapture(2))
    interrupt()
    canvas.pointer('pointerup', 50)
    b.blocked = () => false
    assert.equal(peeks.at(-1), null)
    assert.equal(canvas.captured.size, 0)
    assert.deepEqual(sent, [])
  }
})

test('only live teammate pings ripple at their event positions with the whole map in fog', (t) => {
  const { canvas, map } = setup(t, arenas.classic, 1)
  const tags = ['gather', 'retreat', 'missing', 'tyrant', 'overlord', 'beacon', 'nice', 'unknown']
  const events: GameEvent[] = tags.map((tag, i) => ({
    tag,
    id: i,
    type: 'signal',
    source: 12,
    target: 0,
    team: 1,
    x: 5 + i,
    z: 8,
    time: 20,
  }))
  events.push({ ...events[0], id: 8, team: 0, x: 13 }, { ...events[0], id: 9, type: 'effect', x: 14 })
  const draw = (time: number) => {
    canvas.arcs.length = 0
    const frame = { mode: 'classic', tick: time * 20, time, events, units: [], walls: [], runes: [] }
    map.update(frame as unknown as Frame)
    return canvas.arcs.filter((p) => p.z === 8)
  }
  const start = draw(20)
  assert.deepEqual([...new Set(start.map((p) => p.x))], [5, 6, 7, 8, 9, 10])
  assert.notDeepEqual(draw(20.25), start)
  assert.deepEqual(draw(22.5), [])
})

test('a stationary hold starts one peek and releases it without dropping a beacon', async (t) => {
  const { canvas, sent, peeks } = setup(t)
  canvas.pointer('pointerdown', 0)
  canvas.pointer('pointermove', 10, 61, 102)
  assert.deepEqual(peeks, [])
  await new Promise((resolve) => setTimeout(resolve, 280))
  assert.equal(peeks.length, 1)
  assert.ok(peeks[0])
  canvas.pointer('pointerup', 315)
  assert.deepEqual(sent, [])
  assert.equal(peeks.at(-1), null)
})
