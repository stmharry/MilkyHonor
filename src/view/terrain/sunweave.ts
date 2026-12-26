import * as THREE from 'three'
import type { Arena, Vec } from '../../sim/types.ts'
import { release } from '../surface.ts'
import { garden, sampler, tau, type Point } from './garden.ts'
import { floorCanvas, floorMaps } from './paving-cache.ts'
import { inlay } from './inlay.ts'

const { cos, sin, PI } = Math
const ivory = 0xffe1a9, amber = 0xf6b950, timber = 0x9e4630
const stone = 0xc0b28c, jade = 0x34857e, slate = 0x285763

// A shallow painting well below the deck. The deeper parts of the pillars
// fade towards the same blue as their feet meet the cloud layer.
function gorge() {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 384
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const random = sampler(827)
  const sky = c.createLinearGradient(0, 0, 0, 384)
  sky.addColorStop(0, '#ffe4ab')
  sky.addColorStop(0.28, '#bbf5e7')
  sky.addColorStop(0.5, '#5eb7c9')
  sky.addColorStop(0.72, '#bbf5e7')
  sky.addColorStop(1, '#ffe4ab')
  c.fillStyle = sky
  c.fillRect(0, 0, 768, 384)
  for (let i = 0; i < 220; i++) {
    const x = random() * 768, z = random() * 384, r = 12 + 42 * random()
    c.fillStyle = i % 3 ? '#fffae932' : '#439aaf20'
    c.beginPath()
    c.moveTo(x - r, z)
    c.quadraticCurveTo(x - r * 0.46, z - r * 0.06, x, z - r * 0.29)
    c.bezierCurveTo(x + r * 0.44, z - r * 0.51, x + r * 0.26, z - r * 0.12, x + r, z)
    c.quadraticCurveTo(x, z + r * 0.17, x - r, z)
    c.fill()
  }
  return canvas
}

export function sunweave(arena: Arena, compact = false) {
  const { width: w, height: h } = arena
  const root = new THREE.Group()
  root.name = 'Sunweave viaduct'
  const clock = { value: 0 }
  const art = garden(clock)
  const random = sampler(2791)
  const at = art.at

  // A stack of polygonal courses, with a final cap. A four-sided section
  // aligns its faces to the grid so the same routine also makes rail beams.
  function courses(
    x: number, y: number, z: number, n: number,
    radius: number, profile: [height: number, radius: number, tint: number][],
    cap: number, depth = 1,
  ) {
    const b = at(x, z)
    const point = (i: number, level: number, r: number): Point => {
      const a = (i + 0.5) * tau / n
      const d = n === 4 ? r * Math.SQRT2 : r
      return [x + d * cos(a), level, z + depth * d * sin(a)]
    }
    for (const [level, r, color] of profile) {
      for (let i = 0; i < n; i++) {
        const left = point(i, y, radius), right = point(i + 1, y, radius)
        const a = point(i, level, r), d = point(i + 1, level, r)
        if (y < -10) {
          // Blend the foot of the pier into the gorge without a fog pass.
          b.vertex(left, 0xb9f2ea, 1.38, 0)
          b.vertex(a, color, 1, 0)
          b.vertex(d, color, 1, 0)
          b.vertex(d, color, 1, 0)
          b.vertex(right, 0xb9f2ea, 1.38, 0)
          b.vertex(left, 0xb9f2ea, 1.38, 0)
        } else b.quad(left, right, d, a, color, 0.7, 1)
      }
      y = level
      radius = r
    }
    for (let i = 0; i < n; i++)
      b.tri([x, y, z], point(i, y, radius), point(i + 1, y, radius), cap, 1.1, 1)
  }

  function beam(x: number, y: number, z: number, dx: number, dy: number, dz: number, color: number) {
    courses(x, y, z, 4, dx / 2, [[y + dy, dx / 2, color]], color, dz / dx)
  }

  function lantern(x: number, y: number, z: number, s: number) {
    courses(x, y, z, 6, 0.12 * s, [
      [y + s * 0.12, s * 0.18, timber],
      [y + s * 0.28, s * 0.33, 0xff8b30],
      [y + s * 0.69, s * 0.33, 0xffe564],
      [y + s * 0.84, s * 0.18, 0xffad36],
      [y + s * 0.96, s * 0.18, timber],
    ], amber)
    const b = at(x, z).extra()
    for (let i = 0; i < 6; i++) {
      const a = tau * i / 6
      const p = (u: number, v: number): Point =>
        [x + s * (0.29 * cos(a) + u * sin(a)), y + s * v, z + s * (0.29 * sin(a) - u * cos(a))]
      b.quad(p(-0.031, 0.28), p(0.031, 0.28), p(0.031, 0.69), p(-0.031, 0.69), 0xfff4ab, 1.6)
    }
  }

  // Sweep each tiled face down in two pitches. The eaves curve back up
  // at the corners and meet over a narrow band of gold-edged red lacquer.
  function roof(x: number, y: number, z: number, s: number) {
    const b = at(x, z)
    for (let face = 0; face < 4; face++) {
      const a = face * PI / 2
      const p = (u: number, depth: number, level: number): Point => [
        x + s * depth * (cos(a) - u * sin(a)),
        y + s * level,
        z + s * depth * (sin(a) + u * cos(a)),
      ]
      const edge = (u: number) => 0.24 * u ** 4
      for (let j = 0; j < 8; j++) {
        const u = j / 4 - 1, v = u + 0.25
        const top = (t: number) => p(t, 0.12, 0.66)
        const bend = (t: number) => p(t, 0.53, 0.17 + edge(t) * 0.35)
        const rim = (t: number, offset: number) => p(t, 1, edge(t) + offset)
        const tint = j % 2 ? 0x317f83 : 0x398d8b
        b.quad(top(u), top(v), bend(v), bend(u), tint, 1.28, 0.64)
        b.quad(bend(u), bend(v), rim(v, 0), rim(u, 0), tint, 0.64, 1.24)
        b.quad(rim(u, 0), rim(v, 0), rim(v, -0.045), rim(u, -0.045), amber)
        b.quad(rim(u, -0.045), rim(v, -0.045), rim(v, -0.11), rim(u, -0.11), timber)
      }
      b.quad(p(0.92, 0.12, 0.69), p(1, 0.12, 0.69), p(1, 0.53, 0.28), p(0.92, 0.53, 0.28), amber)
      b.quad(p(0.92, 0.53, 0.28), p(1, 0.53, 0.28), p(1, 1.08, 0.31), p(0.92, 1.08, 0.31), amber)
    }
    courses(x, y + 0.64 * s, z, 6, s * 0.19, [
      [y + 0.72 * s, s * 0.14, slate],
      [y + 0.81 * s, s * 0.17, amber],
      [y + 1.08 * s, s * 0.016, amber],
    ], ivory)
  }

  arena.brush.forEach(art.grass)
  arena.rocks.forEach(({ x, z, r }, i) => {
    // Only the collider footprint is raised. Stagger the rims slightly
    // where neighbouring planters overlap so their caps never z-fight.
    const y = 0.72 + (i % 4) * 0.055
    courses(x, -0.02, z, 20, r, [
      [0.22, r - 0.08, slate],
      [0.32, r - 0.19, ivory],
      [y - 0.18, r - 0.19, jade],
      [y - 0.12, r - 0.05, amber],
      [y, r - 0.08, stone],
      [y, r - 0.37, ivory],
      [y - 0.09, r - 0.4, slate],
    ], 0x659447)
    const b = at(x, z)
    const k = i % 9
    if (k === 2 || k === 5 || k === 8) {
      lantern(x, y - 0.08, z, 1.24)
      roof(x, y + 1.13, z, 0.83)
    } else {
      art.tree([x, y - 0.13, z], Math.min(1.14, r * 0.4), [2, 0, 3, 3, 2, 0, 1, 3][k])
    }
    for (let j = 0; j < 11; j++) {
      const a = j * tau / 11
      const q = x + (r - 0.94) * cos(a), t = z + (r - 0.94) * sin(a)
      art.mass(b, [q, y - 0.21, t], 0.59, 0.46 + random() * 0.34, 0x38805a,
        j % 2 ? 0x90bc42 : 0x6bb34e, true, 5)
      if (j % 2) art.tuft(q, y + 0.21, t, 0.46, true)
    }
  })

  // Long galleries on the two outside edges. Open diamonds between the
  // rails let the mist show through. All posts stay outside the playfield.
  for (const side of [-1, 1]) {
    const z = side < 0 ? -0.56 : h + 0.56
    for (let i = 0; i < w; i += 4) {
      const x = i + 2, b = at(x, z)
      beam(x, -0.84, z, 4, 0.84, 1.12, slate)
      beam(x, -0.43, z, 4, 0.12, 1.24, amber)
      beam(x, 0, z, 4, 0.23, 0.44, stone)
      beam(x, 0.79, z, 4, 0.15, 0.34, ivory)
      for (let j = 0; j < 3; j++) {
        const center = x + (j - 1) * 1.14
        for (const dir of [-1, 1]) {
          const p: Point = [center + dir * 0.58, 0.51, z]
          const q: Point = [center + dir * 0.37, 0.51, z]
          b.quad(p, q, [center, 0.7, z], [center, 0.84, z], jade)
          b.quad(p, q, [center, 0.33, z], [center, 0.19, z], jade)
        }
      }
      // Deep arch spandrels beneath the bridge.
      for (const dir of [-1, 1]) {
        const point = (u: number, level: number): Point => [x + dir * u, level, z + side * 0.5]
        b.quad(point(0, -0.81), point(1.56, -0.81), point(1.56, -2.56), point(0, -1.16), slate)
        b.quad(point(0, -1.16), point(1.56, -2.56), point(1.56, -2.79), point(0, -1.36), stone)
      }
    }
    for (let x = 0; x <= w; x += 4) {
      const tall = x % 8 === 0
      const y = tall ? 1.44 : 1.03
      courses(x, -10.5, z, 4, 0.54, [
        [-1.8, 0.48, 0x699699], [-0.57, 0.61, slate], [0.26, 0.44, stone],
        [0.34, 0.28, amber], [y, 0.26, tall ? timber : stone],
        [y + 0.1, 0.43, jade], [y + 0.21, 0.38, ivory],
      ], ivory)
      if (tall) {
        lantern(x, y + 0.21, z, 0.85)
        roof(x, y + 1.03, z, 0.55)
      }
    }
    for (let x = 12; x < w; x += 24) {
      art.banner(x, z + side * 0.96, x < w / 2 ? 0 : 1, side)
      beam(x, -1.4, z + side * 0.96, 1, 1.4, 1, stone)
    }
  }

  function pavilion(x: number, y: number, z: number, s: number) {
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      const a = x + dx * s * 0.56, t = z + dz * s * 0.56
      courses(a, y, t, 6, s * 0.14, [
        [y + 0.24 * s, 0.11 * s, ivory],
        [y + 0.29 * s, 0.084 * s, amber],
        [y + 1.09 * s, 0.074 * s, timber],
        [y + 1.21 * s, 0.17 * s, amber],
      ], timber)
      lantern(x + dx * 0.86 * s, y + 0.69 * s, z + dz * 0.86 * s, s * 0.46)
    }
    beam(x, y + 1.1 * s, z, 1.5 * s, 0.19 * s, 1.5 * s, timber)
    roof(x, y + 1.25 * s, z, s)
    beam(x, y + 1.59 * s, z, s * 0.65, 0.49 * s, s * 0.65, timber)
    roof(x, y + 2.03 * s, z, s * 0.66)
  }

  // The gatehouses behind spawn face down the bridge. Short runs of
  // suspended festival lanterns lead from their eaves to the banner poles.
  arena.bases.forEach(({ z }, team) => {
    const side = team ? 1 : -1, end = team ? w : 0
    const x = end + side * 3.56
    beam(x, -10.6, z, 7.12, 10.55, h, slate)
    beam(x, -0.38, z, 7.08, 0.38, h, stone)
    pavilion(x, 0, z, 3.09)
    for (const dir of [-1, 1]) {
      art.banner(end + side * 0.74, z + dir * 5.1, team, side)
      art.tree([x, 0, z + dir * 6.63], 2.27, dir === side ? 2 : 3)
      art.tree([x, 0, z + dir * 12.44], 2.1, 1)
      const b = at(x, z)
      const cord = (t: number, dy = 0): Point => [
        x - side * 2.35, 3.87 - 1.96 * sin(PI * t) + dy, z + dir * (2.63 + t * 11.2),
      ]
      for (let j = 0; j < 12; j++) {
        const u = j / 12, v = (j + 1) / 12
        b.quad(cord(u), cord(v), cord(v, 0.046), cord(u, 0.046), timber)
        if (j % 2) {
          const [a, y, t] = cord(u)
          lantern(a, y - 0.76, t, 0.82)
        }
      }
      beam(x - side * 2.35, 0, z + dir * 13.83, 0.22, 3.95, 0.22, timber)
    }
  })

  // Stepped tea plots on isolated bastions. Leave alternating gaps of open
  // sky and keep the highest silhouettes clear of either team's sightline.
  function terraces(x: number, z: number, y: number, r: number, index: number) {
    const b = at(x, z)
    for (let row = 0; row < 4; row++) {
      const level = y - row * 1.28
      const radius = r * (0.52 + 0.16 * row)
      courses(x, row === 3 ? -11 : level - 1.3, z, 14, radius * 0.93, [
        [level - 0.29, radius, row === 3 ? 0x6c9da2 : 0x73947d],
        [level, radius, 0x94bb61],
      ], row === 0 ? 0xb4d472 : 0x94ba62)
      if (!row) continue
      for (let i = 0; i < 16; i++) {
        const p = (angle: number, d: number, dy: number): Point =>
          [x + cos(angle) * (radius - d), level + dy, z + sin(angle) * (radius - d)]
        const a = i * tau / 16, t = (i + 1) * tau / 16
        b.quad(p(a, 0.21, 0), p(t, 0.21, 0), p(t, 0.33, 0.48), p(a, 0.33, 0.48), 0x378661)
        b.quad(p(a, 0.33, 0.48), p(t, 0.33, 0.48), p(t, 0.75, 0.39), p(a, 0.75, 0.39),
          i % 3 ? 0x69ad53 : 0x80be59)
      }
    }
    if (index % 2) pavilion(x, y, z, r * 0.32)
    else art.tree([x, y, z], r * 0.3, index % 3 ? 3 : 2)
    art.tree([x + r * 0.41, y - 0.24, z - r * 0.12], 1.29, 0)
  }
  for (const side of [-1, 1]) {
    const z = side < 0 ? 0 : h
    for (let j = 0; j < 5; j++) {
      const x = 8 + j * 20
      terraces(x, z + side * (9.5 + random() * 1.9), -1.9 + random() * 1.8, 6.5 + random(), j)
      // Ginkgo and maple crowns peeking over the wall from the ledge below.
      for (const dir of [-1, 1]) {
        const a = x + dir * 2.2, t = z + side * 3.65
        art.mass(at(a, t), [a, -10.7, t], 2.6, 8.38, 0x709b93, 0x86b974)
        art.tree([a, -2.43, t], 1.94, dir === side ? 3 : 2)
      }
    }
    terraces(side < 0 ? -12 : w + 12, h / 2, -1.8, 7.13, 2)
  }

  const scenery = art.finish(root)
  const density = Math.min(compact ? 24 : 28, Math.floor(2688 / Math.max(w, h)))
  const canvas = floorCanvas(arena, [], density, () => inlay(arena, density))
  const { map: deck, companion: sky, release: releaseMaps } = floorMaps(canvas, () => {
    const texture = new THREE.CanvasTexture(gorge())
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  })
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h).rotateX(-PI / 2),
    new THREE.MeshLambertMaterial({ map: deck }),
  )
  floor.position.set(w / 2, 0, h / 2)
  floor.receiveShadow = true
  const mist = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 128, h + 128).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({ map: sky }),
  )
  mist.position.set(w / 2, -10.4, h / 2)
  root.add(floor, mist)
  let disposed = false
  return {
    root,
    update(time: number, _focus: Vec, low: boolean) {
      clock.value = time
      scenery.detail(low)
    },
    dispose() {
      if (disposed) return
      disposed = true
      release(root)
      releaseMaps()
    },
  }
}
