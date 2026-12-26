import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import type { Bridge } from '../src/bridge.ts'
import { arenas } from '../src/sim/maps.ts'
import type { Frame, HeroId, Unit } from '../src/sim/types.ts'
import { Minimap } from '../src/ui/hud/minimap.ts'

test('minimap decodes the public lineup once and only draws live visible heroes', async (t) => {
  const decoded: string[] = [], drawn: string[] = []
  let reject!: () => void
  const late = new Promise<void>((_, fail) => { reject = fail })
  class Photo {
    src = ''
    complete = true
    naturalWidth = 32
    decode() {
      decoded.push(this.src)
      return this.src === 'tea' ? late : Promise.resolve()
    }
  }
  class Canvas extends EventTarget {
    getContext() {
      return new Proxy({
        canvas: this,
        drawImage(source: Canvas | Photo) {
          if (source instanceof Photo) drawn.push(source.src)
        },
        createImageData(width: number, height: number) {
          return { width, height, data: new Uint8ClampedArray(width * height * 4) }
        },
      }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) })
    }
  }
  Object.assign(globalThis, { Image: Photo, window: new EventTarget(), document: { createElement: () => new Canvas() } })
  t.after(() => {
    for (const key of ['Image', 'window', 'document']) Reflect.deleteProperty(globalThis, key)
  })
  const me = {
    id: 1, kind: 'hero', team: 0, hero: 'frog', x: 10, z: 10, hp: 4, cd: [0, 0, 1], dir: { x: 1, z: 0 },
  } as Unit
  const enemy = { ...me, team: 1, id: 2, hero: 'cat', x: 20 } as Unit
  const dead = { ...enemy, id: 3, hero: 'tea', hp: 0 } as Unit
  const f = {
    time: 20, tick: 400, mode: 'aram', units: [me, dead], roster: [me, enemy, dead, { ...me, id: 4 }],
    walls: [], events: [], runes: [],
  } as unknown as Frame
  const b = {
    arena: arenas.aram, mode: f.mode, team: 0, id: me.id, frame: () => f, blocked: () => false,
    viewport: { width: 400, height: 200 }, world: (x: number, z: number) => ({ x, z }),
    portrait: (hero: HeroId) => hero,
  } as unknown as Bridge
  const map = new Minimap(new Canvas() as unknown as HTMLCanvasElement, b)
  assert.deepEqual(decoded, ['frog', 'cat', 'tea'])
  map.update(f)
  assert.deepEqual(drawn, ['frog'])
  map.update({ ...f, tick: 401, units: [me, enemy] })
  assert.deepEqual(drawn, ['frog', 'cat', 'frog'])
  assert.equal(decoded.length, 3)
  map.dispose()
  reject()
  await flush()
  map.update({ ...f, tick: 402 })
  assert.equal(map['photos'].size, 0)
  assert.equal(drawn.length, 3)
})
