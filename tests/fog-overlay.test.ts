import assert from 'node:assert/strict'
import test from 'node:test'
import { arenas } from '../src/sim/maps.ts'
import type { Arena, Frame, Team, Vec } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import type { Battle } from '../src/view/battle.ts'
import { Overlay, pitch } from '../src/view/field-overlay.ts'

type Box = { left: number; top: number; right: number; bottom: number }
type Op = { name: 'clear' | 'image' | 'text' | 'upload'; mode: string; box?: Box }

// Track only what the fog pass uses. Boxes are in backing pixels.
class Context {
  ops: Op[] = []
  globalCompositeOperation = 'source-over'
  pixels: Uint32Array = new Uint32Array(0)
  private m = [1, 1, 0, 0]
  private stack: { m: number[]; mode: string }[] = []
  canvas = { width: 0, height: 0, after() {}, remove() {}, getContext: () => this }
  setTransform(a: number, _b: number, _c: number, d: number, e: number, f: number) {
    this.m = [a, d, e, f]
  }
  translate(x: number, y: number) {
    const [a, d, e, f] = this.m
    this.m = [a, d, e + a * x, f + d * y]
  }
  scale(x: number, y: number) {
    const [a, d, e, f] = this.m
    this.m = [a * x, d * y, e, f]
  }
  save() {
    this.stack.push({ m: this.m, mode: this.globalCompositeOperation })
  }
  restore() {
    const last = this.stack.pop()!
    this.m = last.m
    this.globalCompositeOperation = last.mode
  }
  private log(name: Op['name'], x: number, y: number, w: number, h: number) {
    const [a, d, e, f] = this.m
    const xs = [e + a * x, e + a * (x + w)],
      ys = [f + d * y, f + d * (y + h)]
    this.ops.push({
      name,
      mode: this.globalCompositeOperation,
      box: { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) },
    })
  }
  clearRect(x: number, y: number, w: number, h: number) {
    this.log('clear', x, y, w, h)
  }
  drawImage(_: unknown, x: number, y: number, w: number, h: number) {
    this.log('image', x, y, w, h)
  }
  createImageData(width: number, height: number) {
    return { width, height, data: new Uint8ClampedArray(width * height * 4) }
  }
  putImageData(image: { data: Uint8ClampedArray }) {
    this.pixels = new Uint32Array(image.data.buffer.slice(0))
    this.ops.push({ name: 'upload', mode: '' })
  }
  fillText() {
    this.ops.push({ name: 'text', mode: this.globalCompositeOperation })
  }
  strokeText() {}
  fillRect() {}
  beginPath() {}
  arc() {}
  fill() {}
  stroke() {}
}

const sin = Math.sin(pitch)
function setup(
  arena: Arena,
  dpr: number,
  flip: number,
  run: (kit: {
    b: Battle
    f: Frame
    field: Context
    fog: Context
    draw: (vision?: Team | 'full', named?: boolean) => { field: Op[]; uploads: number }
  }) => void,
) {
  const made: Context[] = []
  Object.defineProperty(globalThis, 'devicePixelRatio', { configurable: true, value: dpr })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => {
        const c = new Context()
        made.push(c)
        return c.canvas
      },
    },
  })
  const surface = {
    width: 852,
    height: 393,
    low: false,
    tier: 0,
    detail: false,
    gl: { domElement: { after() {} } },
  }
  const view = {
    ppm: surface.height / 17,
    focus: { x: arena.width / 2, z: arena.height / 2 },
  }
  const b = Object.assign(view, {
    surface,
    arena,
    flip,
    team: 0,
    screen(p: Vec, _: number, out: { x: number; y: number }) {
      out.x = surface.width / 2 + (p.x - view.focus.x) * view.ppm * flip
      out.y = surface.height / 2 + (p.z - view.focus.z) * flip * sin * view.ppm
      return out
    },
  }) as unknown as Battle
  const u = unit(1, 'hero', 0, { x: arena.width / 2, z: arena.height / 2 })
  u.hero = 'tea'
  u.name = 'Milk'
  const f = { mode: arena.mode, units: [u], roster: [u], events: [], walls: [], time: 10 } as unknown as Frame
  try {
    const overlay = new Overlay(b, 'en')
    // Mist owns a canvas created after the visible one.
    const field = made[0]
    const fog = made[1]
    const draw = (vision: Team | 'full' = 0, named = true) => {
      field.ops = []
      fog.ops = []
      overlay.draw(f, undefined, named ? [{ u, x: u.x, z: u.z, height: 2 }] : [], null, vision)
      return { field: field.ops, uploads: fog.ops.length }
    }
    run({ b, f, field, fog, draw })
    overlay.dispose()
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'devicePixelRatio')
  }
}

const passes = (ops: Op[]) => ops.filter((op) => op.name === 'clear' || op.name === 'image')
function covers(box: Box, c: Context, margin: number) {
  const { width, height } = c.canvas
  assert.ok(box.left <= -margin && box.top <= -margin * sin, JSON.stringify(box))
  assert.ok(box.right >= width + margin && box.bottom >= height + margin * sin, JSON.stringify(box))
}

test('the field canvas rounds down with the scene on fractional and sub-native scales', () => {
  for (const [width, height, dpr] of [[874, 402, 3], [1440, 900, 2], [1920, 1080, 1]]) {
    setup(arenas.classic, dpr, 1, ({ b, field, draw }) => {
      Object.assign(b.surface, { width, height, tier: 2, low: true })
      draw()
      const ratio = Math.min(1.125, Math.sqrt(1_000_000 / (width * height)))
      assert.equal(field.canvas.width, Math.floor(width * ratio))
      assert.equal(field.canvas.height, Math.floor(height * ratio))
    })
  }
})

test('fog replaces the last frame in one covering pass at every DPR, flip, size and pan', () => {
  for (const arena of Object.values(arenas))
    for (const dpr of [1, 1.25, 2, 2.2, 3])
      for (const flip of [1, -1])
        setup(arena, dpr, flip, ({ b, f, field, draw }) => {
          for (const [width, height] of [
            [852, 393],
            [568, 320],
            [1511, 983],
          ]) {
            Object.assign(b.surface, { width, height })
            b.ppm = height / 17
            for (let i = 0; i < 40; i++) {
              // Drift within the pan allowance between timed repaints.
              b.focus.x = arena.width / 2 + 4 * Math.sin(i * 0.37)
              b.focus.z = arena.height / 2 + 4 * Math.cos(i * 0.29)
              f.time += 1 / 60
              const { field: ops } = draw()
              const [pass, ...more] = passes(ops)
              assert.equal(more.length, 0)
              assert.equal(pass.name, 'image')
              assert.equal(pass.mode, 'copy')
              // Two unfeathered guard cells and a half-cell filter stay out of view.
              covers(pass.box!, field, 2.5 * b.ppm * (field.canvas.width / width))
              const text = ops.filter((op) => op.name === 'text')
              assert.ok(text.length)
              assert.ok(text.every((op) => op.mode === 'source-over'))
              assert.ok(ops.indexOf(pass) < ops.indexOf(text[0]))
            }
          }
        })
})

test('full vision and a fully lit view clear once without drawing or uploading fog', () => {
  setup(arenas.classic, 2.2, 1, ({ b, f, field, draw }) => {
    const clearOnly = (vision: Team | 'full') => {
      const { field: ops, uploads } = draw(vision)
      const all = passes(ops)
      assert.deepEqual(
        all.map((op) => op.name),
        ['clear'],
      )
      assert.equal(all[0].mode, 'source-over')
      covers(all[0].box!, field, 0)
      assert.equal(uploads, 0)
    }
    clearOnly('full')
    // Outside the arena there is nothing to shade.
    b.focus.x = b.focus.z = -100
    clearOnly(0)
    // Returning to the shade must upload before the first copy.
    b.focus.x = b.focus.z = 24
    f.time += 0.01
    const { field: ops, uploads } = draw()
    assert.equal(uploads, 1)
    assert.equal(passes(ops)[0].mode, 'copy')
  })
})

test('a team switch, full view or replay seek never reuses another sight mask', () => {
  setup(arenas.classic, 1, 1, ({ f, fog, draw }) => {
    const mask = () => fog.pixels.map(Number)
    assert.equal(draw(0).uploads, 1)
    const blue = mask()
    f.time += 0.01
    assert.equal(draw(0).uploads, 0)
    // Red has no unit here and cannot inherit Blue's sight.
    assert.equal(draw(1).uploads, 1)
    assert.notDeepEqual(mask(), blue)
    assert.ok(mask().filter(Boolean).length > blue.filter(Boolean).length)
    draw('full')
    assert.equal(draw(1).uploads, 1)
    f.time = 100
    draw(0)
    f.time = 40
    f.units = []
    assert.equal(draw(0).uploads, 1, 'seeking back must repaint before the old deadline')
    assert.ok(mask().filter(Boolean).length > blue.filter(Boolean).length)
  })
})

test('sixty fogged frames submit sixty full-canvas passes', () => {
  setup(arenas.classic, 3, 1, ({ f, draw }) => {
    let clears = 0,
      images = 0,
      uploads = 0
    for (let i = 0; i < 60; i++) {
      f.time = 10 + i / 60
      const frame = draw()
      clears += passes(frame.field).filter((op) => op.name === 'clear').length
      images += passes(frame.field).filter((op) => op.name === 'image').length
      uploads += frame.uploads
    }
    assert.deepEqual({ clears, images }, { clears: 0, images: 60 })
    assert.ok(uploads <= 7, 'uploads stay on the mist cadence')
  })
})
