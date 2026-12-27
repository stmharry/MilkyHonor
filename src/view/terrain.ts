import * as THREE from 'three'
import type { Arena } from '../sim/types.ts'
import { add, dir, dist } from '../sim/math.ts'
import { gardenSurface } from './terrain/light.ts'
import { courts } from './terrain/courts.ts'
import { garden, sampler } from './terrain/garden.ts'
import { paving, margin } from './terrain/paving.ts'
import { floorMaps } from './terrain/paving-cache.ts'
import { sunweave } from './terrain/sunweave.ts'

// A repeatable plate of curved glints and broad, overlapping ribbons. Two
// samples drift across one another on the river and the surrounding lagoon.
function reflections() {
  const random = sampler(417)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.fillStyle = '#111'
  c.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 142; i++) {
    const x = random() * 256,
      y = random() * 256,
      r = 4 + random() * 22
    c.fillStyle = i < 55 ? '#94949452' : i % 3 ? '#dbdbdb85' : '#fff'
    for (const dx of [-256, 0, 256])
      for (const dy of [-256, 0, 256]) {
        const a = x + dx,
          b = y + dy
        if (a + r < 0 || a - r > 256 || b + 20 < 0 || b - 20 > 256) continue
        c.beginPath()
        c.moveTo(a - r, b)
        c.quadraticCurveTo(a, b + 7, a + r, b - 2)
        c.quadraticCurveTo(a, b + (i < 55 ? -16 : 2), a - r, b)
        c.fill()
      }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

export function makeTerrain(arena: Arena, compact = false) {
  if (arena.mode === 'aram') return sunweave(arena, compact)
  const root = new THREE.Group()
  const duel = arena.mode === 'duel'
  root.name = duel ? 'Marble causeway' : 'Terraced tea gardens'
  const random = sampler(931)
  const clock = { value: 0 },
    tier = { value: 0 }
  const { width: w, height: h } = arena
  const art = garden(clock)
  arena.rocks.forEach(art.rock)
  arena.brush.forEach(art.grass)

  function pads(x: number, z: number) {
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4,
        r = 0.43 * Math.sqrt(i)
      art.lily(x + r * Math.cos(a), z + r * Math.sin(a), 0.16 + random() * 0.27, i === 0 || i === 3)
    }
  }
  for (let i = 1; i < arena.river.length; i++) {
    const a = arena.river[i - 1],
      b = arena.river[i],
      d = dir(a, b)
    for (const side of [-1, 1]) {
      const p = add(
        add(a, d, dist(a, b) * (0.23 + 0.57 * random())),
        { x: -d.z, z: d.x },
        side * (arena.riverWidth * 0.5 - 1.01),
      )
      pads(p.x, p.z)
      const q = add(p, { x: -d.z, z: d.x }, side * 1.36)
      art.tuft(q.x, 0.01, q.z, 0.49, true)
    }
  }

  // Low near the southern lip, taller at the back. Leave coves between
  // islands so the contour is still clear from directly overhead.
  const falls = duel ? [w * 0.39, w * 0.76] : [w * 0.19, w * 0.5, w * 0.81]
  for (const x of falls) art.falls(x, -4.8, duel ? 4.1 : 5.62, 4.35 + random() * 1.4)
  if (duel) {
    for (const { x, z, r } of arena.rocks) pads(x + r * 0.82, z + (z < h / 2 ? -1 : 1) * r * 0.84)
  }
  const rim = [
    [0, 0, 1, 0, w],
    [w, 0, 0, 1, h],
    [w, h, -1, 0, w],
    [0, h, 0, -1, h],
  ]
  for (const [x, z, dx, dz, length] of rim) {
    for (let i = 0; i < length; i += (duel ? 5.2 : 3.25) + random() * 2.12) {
      const a = x + i * dx,
        b = z + i * dz
      if (dx === 1 && falls.some((k) => Math.abs(k - a) < 5.58)) continue
      if (arena.bases.some((p) => Math.hypot(p.x - a, p.z - b) < (duel ? 7.5 : 10.5))) continue
      const r = 1.72 + random() * 1.68,
        d = r + (dx === -1 ? 1.63 : 0.48) + random() * 2.64
      const height = (dx === -1 ? 0.43 : 1) * (1.36 + random() * 3.48)
      art.cliff(a + d * dz, b - d * dx, r, height, Math.floor(random() * 50))
      if (random() < 0.68) pads(a + dz * 1.79, b - dx * 1.79)
    }
    for (let i = -12; i < length + 12; i += 5.54 + random() * 3.4) {
      const d = 10 + random() * 4
      art.cliff(
        x + i * dx + dz * d,
        z + i * dz - dx * d,
        3.6 + random() * 2.81,
        2.5 + random() * 4.7,
        Math.floor(random() * 50),
        true,
      )
    }
    for (let i = -24; i < length + 24; i += 7 + random() * 4.6) {
      const d = 19 + random() * 6
      art.cliff(x + i * dx + dz * d, z + i * dz - dx * d, 4 + random() * 4, 3 + random() * 5.1, 0, true)
    }
    for (let i = 0.4; i < length; i += 0.62 + random() * 0.85) {
      const d = 0.25 + random() * 0.42
      art.tuft(x + i * dx + dz * d, 0.006, z + i * dz - dx * d, 0.25 + random() * 0.32, random() < 0.51)
    }
  }

  courts(arena, art)
  const scenery = art.finish(root)
  const { map, companion: ripple, release } = floorMaps(paving(arena, art.islands, compact), reflections)
  const ground = new THREE.MeshLambertMaterial({ map })
  const extent = new THREE.Vector2(w + margin * 2, h + margin * 2)
  // Clamp the uniform outermost strip of ocean to extend the painted map
  // into the distance, while keeping the water pattern in world coordinates.
  const reach = 56
  map.repeat.set((w + reach * 2) / extent.x, (h + reach * 2) / extent.y)
  map.offset.set((margin - reach) / extent.x, (margin - reach) / extent.y)
  gardenSurface(ground, clock, ripple, extent, tier)
  const plane = new THREE.PlaneGeometry(w + 2 * reach, h + 2 * reach)
  plane.rotateX(-Math.PI / 2)
  const floor = new THREE.Mesh(plane, ground)
  floor.position.set(w / 2, 0, h / 2)
  floor.receiveShadow = true
  root.add(floor)
  let disposed = false
  return {
    root,
    update(time: number, camera: THREE.Camera, low: boolean, level = low ? 2 : 0) {
      tier.value = level
      clock.value = time
      return 1 + scenery.detail(low, camera) // shore and visible strips
    },
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      for (const object of root.children) if (object instanceof THREE.Mesh) object.geometry.dispose()
      ground.dispose()
      scenery.material.dispose()
      release()
      root.clear()
    },
  }
}
