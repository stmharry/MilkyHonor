import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import * as T from 'three'
import { arenas } from '../src/sim/maps.ts'
import { Surface } from '../src/view/surface.ts'
import { makeTerrain } from '../src/view/terrain.ts'
import { gardenSurface } from '../src/view/terrain/light.ts'
import { paving, margin } from '../src/view/terrain/paving.ts'

// Record paint passes without requiring WebGL or allocating full-size bitmaps.
class Path {
  moveTo() {}
  lineTo() {}
  closePath() {}
  arc() {}
  ellipse() {}
  bezierCurveTo() {}
  addPath() {}
}
class Context extends Path {
  globalCompositeOperation = 'source-over'
  lineWidth = 1
  fills = 0
  gradients = 0
  images = 0
  stamps = 0
  edge: number[][] = []
  mask: number[][] = []
  riverWidth = 0
  mapScale?: number[]
  mapOrigin?: number[]
  points: number[][] = []
  beginPath() {
    this.points = []
  }
  moveTo(...point: number[]) {
    this.points.push(point)
  }
  lineTo(...point: number[]) {
    this.points.push(point)
  }
  fill(rule?: string) {
    this.fills++
    if (rule === 'evenodd') {
      if (this.globalCompositeOperation === 'destination-out') this.mask = this.points
      else this.edge = this.points
    }
  }
  stroke() {
    if (this.globalCompositeOperation === 'destination-out') this.riverWidth = this.lineWidth
  }
  createRadialGradient() {
    this.gradients++
    return { addColorStop() {} }
  }
  createLinearGradient() {
    return { addColorStop() {} }
  }
  drawImage(source: HTMLCanvasElement, ...args: number[]) {
    this.images++
    if (args.length !== 8) return
    const [x, y, w, h, , , width, height] = args
    assert(x >= 0 && x + w <= source.width && y >= 0 && y + h <= source.height)
    if (w === 2 * width * this.mapScale![0] && h === 2 * height * this.mapScale![1]) {
      assert.equal(source.width, w, 'Snapshot only the current stamp')
      assert.equal(source.height, h)
      this.stamps++
    }
  }
  scale(x: number, y: number) {
    this.mapScale ??= [x, y]
  }
  translate(x: number, y: number) {
    this.mapOrigin ??= [x, y]
  }
  rotate() {}
  save() {}
  restore() {}
  fillRect() {}
  clearRect() {}
  rect() {}
  clip() {}
  quadraticCurveTo() {}
}
const contexts: Context[] = []
const originals = ['document', 'Path2D'].map(
  (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
)
Object.assign(globalThis, {
  Path2D: Path,
  document: {
    createElement(name: string) {
      assert.equal(name, 'canvas')
      const context = new Context()
      contexts.push(context)
      return { getContext: () => context }
    },
  },
})
after(() => {
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else Reflect.deleteProperty(globalThis, key)
  }
})

for (const mode of ['classic', 'duel'] as const)
  test(mode + ' batches the seeded lawn and reuses the water mask', () => {
    const arena = arenas[mode]
    const start = contexts.length
    const full = paving(arena, [])
    const density = mode === 'classic' ? 23 : 32
    assert.equal(full.width, (arena.width + 2 * margin) * density)
    assert.equal(full.height, (arena.height + 2 * margin) * density)
    const cold = contexts.slice(start)
    assert.deepEqual(cold[0].mapScale, [density, density])
    assert.deepEqual(cold[0].mapOrigin, [margin, margin])
    assert.ok(cold.reduce((n, c) => n + c.fills, 0) < (mode === 'classic' ? 10000 : 1900))
    assert.ok(cold.reduce((n, c) => n + c.gradients, 0) < 24)
    assert.ok(cold[0].images > 100)
    const camps = arena.camps.filter((p) => !['overlord', 'tyrant', 'sprite'].includes(p.kind))
    const plaques = arena.structures.length + arena.bases.length + camps.length
    assert.equal(cold[0].stamps, mode === 'classic' ? plaques : 0)
    const rim = cold[0].edge
    if (mode === 'duel') {
      // Reflections wrap both ends of the marble beyond the fountains.
      const xs = rim.map(([x]) => x)
      assert(Math.min(...xs) < -1.8 && Math.max(...xs) > arena.width + 1.8)
      assert(rim.every(([, z]) => z > 8 && z < 22))
    } else assert.equal(rim.length, 2 * (arena.width + arena.height))
    assert.deepEqual(cold[0].mask, cold[0].edge)
    assert.equal(cold[0].riverWidth, arena.riverWidth)
    const warm = contexts.length
    assert.equal(paving(structuredClone(arena), [], false), full)
    assert.equal(contexts.length, warm)
    const compact = paving(arena, [], true)
    assert.notEqual(compact, full)
    assert.deepEqual(contexts[warm].mask, cold[0].mask)
    if (mode === 'classic') {
      assert.deepEqual([full.width, full.height], [3128, 3128])
      assert.deepEqual([compact.width, compact.height], [2176, 2176])
      assert.equal(contexts[warm].stamps, plaques)
    } else {
      assert.equal(compact.width, (arena.width + 2 * margin) * 22)
      assert.equal(compact.height, (arena.height + 2 * margin) * 22)
    }
    assert.equal(paving(arena, [], true), compact)
  })

test('garden lighting composes with the existing floor shader and program key', () => {
  const material = new T.MeshStandardMaterial()
  const renderer = {} as T.WebGLRenderer
  const ripple = new T.Texture()
  const clock = { value: 0 }
  const extent = new T.Vector2(136, 136)
  material.customProgramCacheKey = () => 'floor-base'
  material.onBeforeCompile = function (shader, gl) {
    assert.equal(this, material)
    assert.equal(gl, renderer)
    shader.uniforms.baseTint = { value: 1 }
  }
  gardenSurface(material, clock, ripple, extent, { value: 0 })
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  material.onBeforeCompile(shader, renderer)
  assert.match(material.customProgramCacheKey(), /^floor-base-.+/)
  assert.equal(shader.uniforms.baseTint.value, 1)
  assert.equal(shader.uniforms.waterTime, clock)
  assert.equal(shader.uniforms.extent.value, extent)
  assert.equal(shader.uniforms.reflections.value, ripple)
  material.dispose()
  ripple.dispose()
})

test('the rematch slot distinguishes layouts, mode and generated cliff shadows', () => {
  const arena = structuredClone(arenas.duel)
  const islands = [{ x: 1, z: 2, r: 1 }]
  const first = paving(arena, islands)
  assert.equal(paving(arena, structuredClone(islands)), first)
  islands[0].r++
  const moved = paving(arena, islands)
  assert.notEqual(moved, first)
  arena.roads.mid![1].z++
  const bent = paving(arena, islands)
  assert.notEqual(bent, moved)
  assert.notEqual(paving({ ...arena, mode: 'classic' }, islands), bent)
  assert.equal(paving(arena, islands), bent, 'switching modes should reuse the original floor')
})

function ground(scene: ReturnType<typeof makeTerrain>) {
  const floor = scene.root.children.find(
    (o) => o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial && o.material.map,
  )
  assert.ok(floor instanceof T.Mesh && floor.material instanceof T.MeshStandardMaterial)
  const map = floor.material.map
  assert.ok(map instanceof T.CanvasTexture)
  return { floor, map }
}

test('Classic bakes a compact plate only when starting in Battery, even after an Auto downshift', () => {
  const surface: Surface = Object.assign(Object.create(Surface.prototype), { size() {} })
  for (const [quality, tier] of [
    ['auto', 0], ['auto', 1], ['auto', 2], ['detail', 0], ['battery', 2], ['auto', 0],
  ] as const) {
    surface.quality(quality)
    if (quality === 'auto') for (let i = 0; i < tier * 3; i++) surface.sample(0.6, 5)
    assert.equal(surface.tier, tier)
    const terrain = makeTerrain(arenas.classic, surface)
    try {
      const { width, height } = ground(terrain).map.image
      const edge = quality === 'battery' ? 2176 : 3128
      assert.deepEqual([width, height], [edge, edge], quality)
    } finally {
      terrain.dispose()
    }
  }
})

test('rematches keep the upload, release private resources and retire shared maps on mode change', () => {
  const first = makeTerrain(arenas.duel, { battery: true })
  const { floor, map } = ground(first)
  assert.equal(map.generateMipmaps, false)
  assert.equal(map.minFilter, T.LinearFilter)
  assert.equal(map.colorSpace, T.SRGBColorSpace)
  assert.equal(map.wrapS, T.ClampToEdgeWrapping)
  assert.ok(map.offset.x < 0 && map.repeat.x > 1)
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  floor.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
  const ripple: T.Texture = shader.uniforms.reflections.value
  let released = 0,
    retired = 0
  floor.geometry.addEventListener('dispose', () => released++)
  floor.material.addEventListener('dispose', () => released++)
  for (const texture of [map, ripple]) texture.addEventListener('dispose', () => retired++)
  first.dispose()
  first.dispose()
  assert.equal(released, 2)
  assert.equal(retired, 0)
  const warm = contexts.length
  const second = makeTerrain(arenas.duel, { battery: true })
  assert.equal(ground(second).map, map)
  assert.equal(contexts.length, warm)
  const bridge = makeTerrain(arenas.aram)
  const deck = ground(bridge).map
  assert.notEqual(deck, map)
  assert.equal(retired, 0)
  second.dispose()
  assert.equal(retired, 2)
  bridge.dispose()
  deck.addEventListener('dispose', () => retired++)
  const again = makeTerrain(arenas.aram)
  assert.equal(ground(again).map, deck)
  again.dispose()
  const returned = makeTerrain(arenas.duel, { battery: true })
  assert.equal(retired, 3)
  const refreshed = ground(returned).map
  assert.notEqual(refreshed, map)
  assert.equal(refreshed.image, map.image, 're-upload the cached canvas after a map switch')
  returned.dispose()
})
