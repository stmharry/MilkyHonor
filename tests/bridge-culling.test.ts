import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import * as T from 'three'
import { arenas } from '../src/sim/maps.ts'

// The map painters only need a canvas that accepts every call.
const context: object = new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : context),
  apply: () => context,
  construct: () => context,
  set: () => true,
})
Object.assign(globalThis, {
  document: { createElement: () => ({ width: 1, height: 1, getContext: () => context }) },
  Path2D: class {
    constructor() {
      return context
    }
  },
})
const { sunweave } = await import('../src/view/terrain/sunweave.ts')
const { lands, viewpoint } = await import('../src/view/terrain/strips.ts')
after(() => {
  Reflect.deleteProperty(globalThis, 'document')
  Reflect.deleteProperty(globalThis, 'Path2D')
})

const arena = arenas.aram
const pitch = (50 * Math.PI) / 180
const sin = Math.sin(pitch),
  cos = Math.cos(pitch)
const width = 874,
  height = 402
const halfY = 8.75,
  halfX = (halfY * width) / height

function look(x: number, z: number, flip: number) {
  const camera = new T.OrthographicCamera(-halfX, halfX, halfY, -halfY, 0.1, 135)
  camera.position.set(x, 60 * sin, z + 60 * cos * flip)
  camera.lookAt(x, 0, z)
  camera.updateMatrixWorld()
  return camera
}
// The lane from both teams, each gate, and the closest approach to a rail.
const shots = [1, -1].flatMap((flip) => [
  ...[6.6, 27, 48, 69, 89.4].map((x) => [x, 16 - 1.18 * flip, flip]),
  [48, 4.5, flip],
  [48, 27.5, flip],
])

const terrain = sunweave(arena)
const { scenery } = terrain
after(() => terrain.dispose())
const materials = scenery.strips.map((s) => s.mesh.material)

function submitted(mesh: T.Mesh) {
  const g = mesh.geometry
  if (!mesh.visible) return 0
  const n = g.index?.count ?? g.attributes.position.count
  const { start, count } = g.drawRange
  const copies = g instanceof T.InstancedBufferGeometry ? g.instanceCount : 1
  return (Math.max(0, Math.min(n, start + count) - start) / 3) * copies
}

/** Nearest opaque depth at every pixel. `gust` leans the plants as gardenMaterials does. */
function depths(camera: T.Camera, meshes: T.Mesh[], gust: number, trimmed: boolean) {
  const out = new Float32Array(width * height).fill(Infinity)
  const view = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  const p = new T.Vector3()
  const v = new Float64Array(9)
  function fill() {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = v
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (!area) return
    const right = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx)))
    const bottom = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)))
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= bottom; y++)
      for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= right; x++) {
        const s = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area
        const t = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area
        if (s < 0 || t < 0 || s + t > 1) continue
        const z = az + s * (bz - az) + t * (cz - az)
        if (z < out[y * width + x]) out[y * width + x] = z
      }
  }
  for (const mesh of meshes) {
    if (trimmed && !mesh.visible) continue
    const g = mesh.geometry
    const { position, motion } = g.attributes
    const count = g.index?.count ?? position.count
    const start = trimmed ? g.drawRange.start : 0
    const end = trimmed ? Math.min(count, start + g.drawRange.count) : count
    for (let i = start; i < end; i++) {
      const k = g.index ? g.index.getX(i) : i
      p.fromBufferAttribute(position, k).add(mesh.position)
      const m = motion?.getX(k) ?? 0
      const weight = m >= 2 ? m % 2 : Math.max(0, m)
      p.x += weight * gust * 0.23
      p.z -= weight * gust * 0.15
      p.applyMatrix4(view)
      const c = (i - start) % 3
      v[3 * c] = ((p.x + 1) * width) / 2
      v[3 * c + 1] = ((1 - p.y) * height) / 2
      v[3 * c + 2] = p.z
      if (c === 2) fill()
    }
  }
  return out
}

test('trimming the bridge leaves every opaque pixel in place, at rest and in a full gust', () => {
  const floor = terrain.root.children.find(
    (m): m is T.Mesh => m instanceof T.Mesh && m.geometry instanceof T.PlaneGeometry && m.receiveShadow,
  )!
  const opaque = [...scenery.strips, ...scenery.ridges].map((s) => s.mesh as T.Mesh)
  opaque.push(floor)
  scenery.separateDepth = true
  let full = 0,
    drawn = 0
  for (const [x, z, flip] of shots) {
    const camera = look(x, z, flip)
    assert.equal(viewpoint(camera), flip > 0 ? 1 : 2)
    terrain.update(0, camera, false)
    for (const gust of [0, 1]) {
      const before = depths(camera, opaque, gust, false)
      const now = depths(camera, opaque, gust, true)
      let lost = 0
      for (let i = 0; i < before.length; i++) if (Math.abs(before[i] - now[i]) > 1e-6) lost++
      assert.equal(lost, 0, `${lost} pixels changed at ${x}, ${z}, ${flip} with gust ${gust}`)
    }
    for (const mesh of opaque) {
      full += mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count
      drawn += submitted(mesh) * 3
    }
  }
  assert.ok(drawn < 0.25 * full, `phone views submit ${drawn} of ${full} vertices`)
})

test('a culled puff of mist stays off screen or under the deck through its whole drift', () => {
  scenery.separateDepth = true
  const seas = terrain.root.children.filter((m): m is T.Mesh => m.name === 'Wind-swept cloud banks')
  assert.ok(seas.length)
  const all = seas.map((m) => {
    scenery.trimInstances()
    const { data } = m.geometry.attributes.bank as T.InterleavedBufferAttribute
    return { mesh: m, data, original: data.array.slice() }
  })
  const p = new T.Vector3(),
    local = new T.Vector3()
  let hidden = 0
  for (const [x, z, flip] of shots) {
    const camera = look(x, z, flip)
    terrain.update(0, camera, false)
    const eye = new T.Vector3(0, sin, cos * flip)
    for (const { mesh, data, original } of all) {
      const count = (mesh.geometry as T.InstancedBufferGeometry).instanceCount
      const key = (a: ArrayLike<number>, i: number) =>
        Array.from({ length: 8 }, (_, k) => a[8 * i + k]).join()
      const shown = Array.from({ length: count }, (_, i) => key(data.array, i))
      let next = 0
      for (let i = 0; i < original.length / 8; i++) {
        // The survivors keep their back-to-front order.
        if (key(original, i) === shown[next]) {
          next++
          continue
        }
        hidden++
        const [bx, by, bz, , a, b, c] = original.subarray(8 * i, 8 * i + 8)
        const high = T.MathUtils.smoothstep(by, -10, -3)
        for (const roll of [-1, 0, 1])
          for (const gust of [0, 1])
            for (let j = 0; j < 60; j++) {
              // Even points over the entire ellipsoid contain the entry hemisphere.
              local.y = 1 - (2 * j + 1) / 60
              const r = Math.sqrt(1 - local.y ** 2)
              local.x = r * Math.cos(2.4 * j)
              local.z = r * Math.sin(2.4 * j)
              const drift = (0.61 + high) * roll + 0.17 * gust
              p.set(local.x * a, local.y * b, local.z * c)
              p.z -= 0.24 * p.x
              p.x += bx + drift
              p.y += by + 0.16 * gust
              p.z += bz - 0.54 * drift
              const at = p.clone().addScaledVector(eye, -p.y / sin)
              const covered =
                p.y < 0 &&
                at.x > -7.12 &&
                at.x < arena.width + 7.12 &&
                at.z > -1.12 &&
                at.z < arena.height + 1.12
              const { x: u, y: v } = p.clone().project(camera)
              // All of a puff is behind the deck, or all of it is outside one edge.
              if (!covered) assert.ok(Math.abs(u) > 1 || Math.abs(v) > 1, `mist lost at ${p.toArray()}`)
            }
      }
      assert.equal(next, count)
    }
  }
  assert.ok(hidden > 0)
})

test('both shadow passes keep every caster, and an unknown camera falls back to plain culling', () => {
  scenery.separateDepth = false
  const camera = look(48, 14.8, 1)
  terrain.update(0, camera, false)
  const casters = scenery.strips.reduce((n, s) => n + submitted(s.mesh), 0)
  scenery.separateDepth = true
  terrain.update(0, camera, false)
  assert.ok(scenery.strips.reduce((n, s) => n + submitted(s.mesh), 0) < casters)

  const depth = new T.MeshDepthMaterial()
  for (const strip of scenery.strips) {
    const faces = new Set<number>()
    const { moving, rigid } = strip.shadows(depth)
    for (const part of [moving, rigid]) {
      if (!part) continue
      const index = part.mesh.geometry.index!
      for (const { start, end } of part.blocks) for (let i = start; i < end; i += 3) faces.add(index.getX(i))
    }
    assert.equal(faces.size, strip.mesh.geometry.attributes.position.count / 3)
    strip.mesh.castShadow = true
  }
  for (const { mesh, blocks } of scenery.ridges) {
    // The cached sun pass draws the same blocks.
    assert.equal(blocks[0].start, 0)
    blocks.forEach((b, i) => assert.equal(b.end, blocks[i + 1]?.start ?? mesh.geometry.index!.count))
  }
  camera.position.y += 20
  camera.lookAt(48, 0, 14.8)
  assert.equal(viewpoint(camera), 0)
  assert.equal(viewpoint(new T.PerspectiveCamera()), 0)
  depth.dispose()
})

test('only a shadow that ends on the deck is cut short', () => {
  const deck = { minX: 0, maxX: 96, minZ: 0, maxZ: 32 }
  const box = (x: number, y: number, z: number) =>
    new T.Box3().setFromCenterAndSize(new T.Vector3(x, y, z), new T.Vector3(1, 1, 1))
  assert.ok(lands(deck, box(48, 3, 16)))
  assert.ok(!lands(deck, box(95, 3, 16)))
  assert.ok(!lands(deck, box(48, 3, 1)))
  assert.ok(!lands(deck, box(48, -3, 16)))
})

test('battery trims the same bridge with its plain detail alone', () => {
  terrain.update(0, look(48, 14.8, 1), true)
  for (const { mesh } of scenery.strips) if (mesh.visible) assert.ok(Array.isArray(mesh.material))
  terrain.update(0, look(48, 14.8, 1), false)
  scenery.strips.forEach((s, i) => s.mesh.visible && assert.equal(s.mesh.material, materials[i]))
})
