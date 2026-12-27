import * as THREE from 'three'
import type { Arena } from '../../sim/types.ts'
import { release } from '../surface.ts'
import { garden, sampler, tau, type Point } from './garden.ts'
import { floorCanvas, floorMaps } from './paving-cache.ts'
import { festivalLights } from './sunweave-lights.ts'
import { inlay, enamel } from './inlay.ts'

const { cos, sin, PI } = Math
const ivory = 0xffe1a9, amber = 0xf6b950, timber = 0xb03922
const stone = 0xd0bd99, jade = 0x2a8a7d, slate = 0x193c43

// Tile a luminous ink wash beneath the arch openings. Each cloud has a
// scalloped, warm rim over a cool shadow, with a long wind-sheared foot.
function gorge() {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 384
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const random = sampler(827)
  c.fillStyle = '#60b5c9'
  c.fillRect(0, 0, 768, 384)
  const cloud = c.createLinearGradient(0, -0.53, 0, 0.19)
  cloud.addColorStop(0, '#fff2ce')
  cloud.addColorStop(0.29, '#fff8eabc')
  cloud.addColorStop(0.72, '#c6e5fa8c')
  cloud.addColorStop(1, '#92aacf00')
  for (let i = 0; i < 158; i++) {
    const x = random() * 768, z = random() * 384, r = 21 + 53 * random()
    for (const dx of [-768, 0, 768]) for (const dz of [-384, 0, 384]) {
      const a = x + dx, b = z + dz
      if (a + r < 0 || a - r > 768 || b + r < 0 || b - r > 384) continue
      c.save()
      c.translate(a, b)
      c.scale(r, r)
      c.fillStyle = cloud
      c.beginPath()
      c.moveTo(-1, 0)
      c.quadraticCurveTo(-0.73, -0.22, -0.55, -0.17)
      c.bezierCurveTo(-0.52, -0.32, -0.39, -0.4, -0.26, -0.36)
      c.bezierCurveTo(-0.14, -0.61, 0.24, -0.57, 0.29, -0.28)
      c.quadraticCurveTo(0.47, -0.33, 0.54, -0.16)
      c.quadraticCurveTo(0.69, -0.1, 1, -0.08)
      c.quadraticCurveTo(0.3, 0.37, -1, 0)
      c.fill()
      c.restore()
    }
  }
  const sky = new THREE.CanvasTexture(canvas)
  sky.colorSpace = THREE.SRGBColorSpace
  sky.wrapS = sky.wrapT = THREE.RepeatWrapping
  return sky
}

function cloudSea(sky: THREE.Texture, clock: { value: number }, tier: { value: number }) {
  const mist = new THREE.MeshBasicMaterial({ map: sky })
  mist.onBeforeCompile = (shader) => {
    shader.uniforms.skyTime = clock
    shader.uniforms.skyTier = tier
    shader.fragmentShader =
      'uniform float skyTime, skyTier;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', `
        vec2 uv = vMapUv * vec2(3.7, 5.3);
        vec3 sea = texture2D(map, uv + skyTime * vec2(-.003, .0004)).rgb;
        if (skyTier < 2.) {
          vec3 wisps = texture2D(map, uv * .51 + skyTime * vec2(-.0048, -.0005)).rgb;
          sea = mix(sea * vec3(.72, .9, 1.), wisps, .6 * wisps.r);
        }
        diffuseColor.rgb *= sea * 1.16;`)
  }
  return mist
}

export function sunweave(arena: Arena, compact = false) {
  const { width: w, height: h } = arena
  const root = new THREE.Group()
  root.name = 'Sunweave viaduct'
  const clock = { value: 0 }
  const art = garden(clock)
  const random = sampler(2791)
  const tier = { value: 0 }
  const lights = festivalLights(arena, clock, tier)
  const { lantern } = lights
  // Share each stretch of embankment with the adjacent deck cell. Only the
  // batch coordinates are clamped, the original silhouettes stay outboard.
  function at(x: number, z: number) {
    return art.at(Math.max(1, Math.min(w - 1, x)), Math.max(4, Math.min(h - 4, z)))
  }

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
        } else b.quad(left, right, d, a, color, 0.51, 1.12)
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

  // Hip roof with a long, raised ridge. The lower courses flare out and
  // reverse pitch at the four tips. Cropped hips leave the lamps in view.
  function roof(x: number, y: number, z: number, s: number) {
    const b = at(x, z)
    const tiles = s > 2.5 ? 18 : 10
    for (const side of [-1, 1]) {
      const p = (u: number, depth: number, rise = 0): Point => [
        x + s * u * (0.57 + 0.52 * depth),
        y + s * (0.49 * (1 - depth) ** 2 + u ** 4 * (0.07 + 0.255 * depth ** 2) + rise),
        z + side * s * 0.78 * depth,
      ]
      for (let j = 0; j < tiles; j++) {
        const u = 2 * j / tiles - 1, v = 2 * (j + 1) / tiles - 1
        const tint = j % 2 ? 0xca6818 : 0xed9622
        b.quad(p(u, 0), p(v, 0), p(v, 0.43), p(u, 0.43), tint, 0.34, 1.08)
        b.quad(p(u, 0.43), p(v, 0.43), p(v, 0.92), p(u, 0.92), tint, 1.08, 1.48)
        b.quad(p(u, 0.92), p(v, 0.92), p(v, 1), p(u, 1), jade, 0.6, 1.35)
        b.quad(p(u, 1), p(v, 1), p(v, 1, -0.042), p(u, 1, -0.042), amber, 1.54, 0.92)
        b.quad(p(u, 1, -0.042), p(v, 1, -0.042), p(v, 1, -0.13), p(u, 1, -0.13), timber, 0.48, 1.3)
        b.quad(p(u, 0, 0.076), p(v, 0, 0.076), p(v, 0.11), p(u, 0.11), jade, 1.5, 0.73)
        if (s > 1) {
          const cap = (f: number, rise: number) => p(u + (v - u) * f, 1.012, rise)
          b.tri(cap(0.5, -0.075), cap(0.17, 0.012), cap(0.83, 0.012), amber, 0.7, 1.53)
          const rib = b.extra()
          rib.quad(p(u, 0.1, 0.014), p(u + 0.022, 0.1), p(u + 0.022, 0.43), p(u, 0.43, 0.023), amber, 1.1, 1.62)
          rib.quad(p(u, 0.43, 0.023), p(u + 0.022, 0.43), p(u + 0.022, 0.92), p(u, 0.92, 0.024), amber, 1.62, 2)
        }
      }
      for (const dir of [-1, 1]) {
        // Close the triangular end with a lacquer gable and curled jade ribs.
        const middle = (d: number): Point => [x + dir * s * (0.57 + 0.52 * d), y + s * (0.56 - 0.54 * d), z]
        b.tri(p(dir, 0), p(dir, 0.43), middle(0.43), timber, 1.21, 0.62)
        b.quad(middle(0.43), p(dir, 0.43), p(dir, 1), middle(1), 0xcd6b28, 0.6, 1.3)
        for (const [a, d] of [[0, 0.43], [0.43, 1], [1, 1.09]]) {
          const r = (t: number, f: number) => p(dir * (1 - f * 0.08), t, (t > 1 ? 0.14 : 0) + (1 - f) * 0.063)
          b.quad(r(a, 0), r(d, 0), r(d, 1), r(a, 1), slate, 1.7, 0.85)
          b.quad(r(a, 0), r(d, 0), p(dir, d), p(dir, a), amber, 1.8, 0.8)
        }
      }
      const tip = (u: number, v: number): Point => [x + side * s * u, y + s * v, z]
      b.quad(tip(0.46, 0.56), tip(0.59, 0.57), tip(0.74, 0.79), tip(0.64, 0.78), amber, 0.77, 1.82)
      b.quad(tip(0.64, 0.78), tip(0.74, 0.79), tip(0.7, 0.93), tip(0.62, 0.87), 0xe58925, 0.84, 1.65)
      b.tri(tip(0.62, 0.87), tip(0.7, 0.93), tip(0.55, 0.84), amber, 1.26, 1.8)
    }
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
      for (const side of [-1, 1]) beam(x + side * 0.58, y - 0.1, z, 0.14, 1.28, 0.14, timber)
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

  // Shallow carved leaves sit outside the pickups' live progress rings.
  for (const { x, z } of arena.runes) {
    const b = at(x, z)
    for (let i = 0; i < 12; i++) {
      const p = (r: number, a: number, y: number): Point =>
        [x + cos((i + a) * tau / 12) * r, y, z + sin((i + a) * tau / 12) * r]
      const heart = p(1.79, 0, 0.144), tip = p(2.23, 0, 0.014)
      const base = p(1.55, 0, 0.038)
      for (const dir of [-1, 1]) {
        const edge = p(1.81, 0.41 * dir, 0.055)
        b.tri(heart, base, edge, dir < 0 ? 0x98f9ce : 0x48c2aa, 1.36, 0.74)
        b.tri(heart, edge, tip, dir < 0 ? 0x399482 : 0x23685f, 1.46, 0.83)
        b.tri(tip, edge, p(1.9, dir * 0.43, 0.006), amber)
      }
    }
  }

  // Cut through the outer bridge face in broad elliptical spans, with a
  // second, projecting archivolt and a gold sun above the central opening.
  function arch(x: number, z: number, side: number, radius: number) {
    const b = at(x, z), center = x === w / 2
    const crown = center ? -2.61 : -1.54
    for (let j = 0; j < 18; j++) {
      const point = (i: number, dy: number, depth: number): Point => {
        const a = PI * (i / 18 - 0.5)
        return [x + (radius - 0.41) * sin(a), crown - 4.64 * (1 - cos(a)) + dy, z + side * depth]
      }
      const head = (i: number): Point => [point(i, 0, 0)[0], -0.81, z + side * 0.5]
      const k = j + 1
      b.quad(head(j), head(k), point(k, 0, 0.5), point(j, 0, 0.5), stone, 0.68, 1.13)
      b.quad(point(j, 0.13, 0.57), point(k, 0.13, 0.57), point(k, -0.42, 0.57), point(j, -0.42, 0.57),
        j % 2 ? ivory : stone, 1.25, 0.85)
      b.quad(point(j, -0.42, 0.57), point(k, -0.42, 0.57), point(k, -0.42, -0.8), point(j, -0.42, -0.8),
        slate, 1.14, 0.58)
    }
    if (!center) return
    const ray = (a: number, r: number, d: number): Point => [x + cos(a) * r, -1.66 + sin(a) * r, z + side * d]
    for (let i = 0; i < 24; i++) {
      const a = i * tau / 24, t = (i + 1) * tau / 24
      b.tri(ray(0, 0, 1.07), ray(a, 0.69, 0.81), ray(t, 0.69, 0.81), amber, 1.65, 1)
      b.quad(ray(a, 0.69, 0.81), ray(t, 0.69, 0.81), ray(t, 0.82, 0.74), ray(a, 0.82, 0.74), ivory)
      if (i % 2) b.tri(ray(a, 0.82, 0.74), ray(t, 0.82, 0.74), ray(t + 0.08, 1.33, 0.65), amber)
    }
    for (const dir of [-1, 1]) {
      const p = (u: number, v: number, d = 0.68): Point => [x + dir * u, -1.88 - u * u * 0.039 + v, z + side * d]
      for (let i = 0; i < 4; i++) {
        const u = 0.73 + i * 1.46
        b.quad(p(u, 0), p(u + 1.46, 0), p(u + 1.46, 0.105), p(u, 0.105), amber, 0.66, 1.9)
        for (let k = 0; k < 6; k++) {
          const q = (j: number) => p(u + 0.62 + j * 0.16, 0.68 + 0.28 * sin(j * PI / 6) - (j === 3 ? 0.13 : 0), 0.8)
          b.tri(p(u + 0.42, 0.08), q(k), q(k + 1), k % 2 ? amber : 0xffd46c, 0.72, 1.53)
        }
      }
    }
  }

  function silk(x: number, z: number, side: number, tint = 0xd93516) {
    const b = at(x, z)
    beam(x, 1.15, z, 0.112, 2.25, 0.112, timber)
    beam(x, 3.23, z, 1.81, 0.11, 0.11, amber)
    const point = (u: number, t: number): Point => [
      x + u * 0.73 + side * t * t * 1.29,
      3.23 - t * (2.47 + 0.57 * u * u) + 0.25 * t * sin(5 * t + u),
      z + side * t * (0.7 + 0.26 * sin(8 * t + u)),
    ]
    for (let i = 0; i < 8; i++) {
      const t = i / 8, v = (i + 1) / 8
      for (let j = 0; j < 6; j++) {
        const u = j / 3 - 1, r = (j + 1) / 3 - 1
        const gold = j === 0 || j === 5 || i === 7 || (j >= 2 && j <= 3 && i === 2)
        b.quad(point(u, t), point(r, t), point(r, v), point(u, v), gold ? amber : tint,
          1.1 + 0.34 * sin(8 * t), 1.1 + 0.34 * sin(8 * v), t * 1.6, v * 1.6)
      }
    }
  }

  for (const side of [-1, 1]) {
    const z = side < 0 ? -0.56 : h + 0.56
    for (let i = 0; i < w; i += 4) {
      const x = i + 2
      beam(x, -0.84, z, 4, 0.84, 1.12, stone)
      beam(x, -0.43, z, 4, 0.12, 1.24, amber)
      beam(x, 0.16, z, 4, 0.16, 0.24, timber)
      beam(x, 0.79, z, 4, 0.17, 0.34, timber)
      for (const d of [-1, 1]) beam(x + d * 0.68, 0.29, z, 0.12, 0.53, 0.12, timber)
    }
    for (let x = 0; x <= w; x += 4) {
      const pier = x % 16 === 8 || x === 0 || x === w
      if (pier) courses(x, -10.5, z, 4, 1.03, [[-6.52, 0.79, 0x699699], [-0.56, 0.57, stone]], ivory)
      courses(x, -0.18, z, 4, 0.42, [
        [0.29, 0.38, ivory], [0.36, 0.21, amber], [1.03, 0.195, timber],
        [1.11, 0.28, amber], [1.19, 0.21, slate], [1.42, 0.063, amber],
      ], ivory)
      if (x % 16 === 8) silk(x, z, side)
      if (x % 16 === 0) lantern(x, 1.94, z + side * 1.14, 1.04)
    }
    arch(4, z, side, 4)
    for (let x = 16; x < w; x += 16) arch(x, z, side, 8)
    arch(w - 4, z, side, 4)
  }

  function pavilion(x: number, y: number, z: number, s: number) {
    const b = at(x, z)
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      const a = x + dx * s * 0.66, t = z + dz * s * 0.53
      courses(a, y, t, 4, s * 0.161, [
        [y + 0.17 * s, 0.145 * s, stone], [y + 0.23 * s, 0.153 * s, ivory],
        [y + 0.28 * s, 0.098 * s, amber], [y + 1.29 * s, 0.084 * s, timber],
        [y + 1.33 * s, 0.137 * s, amber], [y + 1.43 * s, 0.189 * s, timber],
      ], timber)
      const p = (u: number, v: number): Point => [a + dx * u * s, y + v * s, t + dz * s * 0.1]
      b.quad(p(-0.36, 1.43), p(-0.15, 1.33), p(0, 1.08), p(0, 1.43), timber, 1.23, 0.55)
      b.quad(p(-0.3, 1.41), p(-0.12, 1.32), p(-0.06, 1.21), p(-0.13, 1.37), amber)
      // Suspended beyond the fascia, low enough to clear the eave in
      // projection from both team cameras.
      const lx = x + dx * s * 0.91, lz = z + dz * s * 0.77
      beam(lx, y + 1.03 * s, lz, 0.034 * s, 0.37 * s, 0.034 * s, timber)
      lantern(lx, y + 0.56 * s, lz, s * 0.53)
    }
    for (const side of [-1, 1]) {
      // Bring the carved lintel forward of the column line. At the game
      // camera this is the one strip of joinery visible below the fascia.
      const front = z + side * s * 0.68
      beam(x, y + 1.11 * s, front, 1.62 * s, 0.21 * s, 0.11 * s, 0x892418)
      beam(x, y + 1.1 * s, front, 1.68 * s, 0.033 * s, 0.132 * s, amber)
      beam(x, y + 1.04 * s, front + side * 0.1 * s, 0.51 * s, 0.27 * s, 0.12 * s, amber)
      beam(x, y + 1.075 * s, front + side * 0.124 * s, 0.455 * s, 0.2 * s, 0.128 * s, slate)
      const mark = (u: number, v: number): Point => [x + u * s, y + v * s, front + side * 0.194 * s]
      for (const dir of [-1, 1]) {
        b.tri(mark(0, 1.105), mark(dir * 0.16, 1.19), mark(dir * 0.054, 1.25), amber, 1.1, 1.86)
        for (const u of [0.33, 0.45, 0.57, 0.69]) {
          beam(x + dir * u * s, y + 1.13 * s, front + side * 0.069 * s, 0.05 * s, 0.108 * s, 0.04 * s, 0xe36f2c)
        }
      }
      beam(x, y + 1.28 * s, z + side * 0.53 * s, 1.87 * s, 0.18 * s, 0.24 * s, timber)
      beam(x, y + 1.29 * s, z + side * 0.658 * s, 1.91 * s, 0.034 * s, 0.039 * s, amber)
      beam(x + side * 0.66 * s, y + 1.27 * s, z, 0.22 * s, 0.19 * s, 1.46 * s, timber)
    }
    roof(x, y + 1.45 * s, z, s)
  }

  // Broken, wind-swept crowns in the outer batches. Narrower near the gate
  // so the crossbeam and lamps clear the nearer canopy in projection.
  function grove(x: number, y: number, z: number, s: number, gold: boolean) {
    const b = at(x, z)
    courses(x, y, z, 5, 0.17 * s, [[y + 1.3 * s, 0.063 * s, 0x6a4133]], timber)
    for (let i = 0; i < 7; i++) {
      const a = 2.4 * i, r = (0.51 + random() * 0.34) * s
      const tx = x + s * cos(a) * 0.66, tz = z + s * sin(a) * 0.44
      const ty = y + s * (0.54 + 0.16 * i)
      b.tri([x, ty - 0.23 * s, z], [tx, ty + 0.26 * s, tz], [x, ty - 0.43 * s, z], 0x693c25)
      art.mass(b, [tx, ty, tz], r, r * 0.89, gold ? 0xb64b1c : 0x0e504d,
        gold ? i % 2 ? 0xffc236 : 0xf9951b : 0x409968, true, 6)
      art.mass(b.extra(), [tx + 0.36 * r, ty + 0.42 * r, tz], r * 0.63, r * 0.58,
        gold ? 0xe0801f : 0x247460, gold ? 0xffde51 : 0x7db642, true, 5)
    }
  }

  // The gatehouses behind spawn face down the bridge. Short runs of
  // suspended festival lanterns lead from their eaves to the banner poles.
  arena.bases.forEach(({ z }, team) => {
    const side = team ? 1 : -1, end = team ? w : 0
    const x = end + side * 3.56
    beam(x, -10.6, z, 7.12, 10.55, h, slate)
    beam(x, -0.38, z, 7.08, 0.38, h, slate)
    // A dark threshold inside the gate, fading into the lit approach.
    const apron = at(x, z)
    for (let i = -8; i < 8; i++) {
      const u = z + i * 2
      const shade = Math.abs(i + 0.5) < 2 ? 0.21 : 0.56
      apron.quad([end, 0.007, u], [end, 0.007, u + 1.94], [x, 0.007, u + 1.94], [x, 0.007, u], ivory, 0.87, shade)
      apron.quad([x, 0.007, u], [x, 0.007, u + 1.94], [x + side * 3.54, 0.007, u + 1.94], [x + side * 3.54, 0.007, u], stone, shade, 0.89)
    }
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      const a = x + dx * 2.04, t = z + dz * 1.64
      beam(a, 0.011, t, 1.49, 0.01, 1.43, 0x654e38)
      beam(a, 0.022, t, 1.24, 0.01, 1.22, 0xb59258)
    }
    pavilion(x, 0, z, 3.09)
    for (const dir of [-1, 1]) {
      const pole = end + side * 1.32
      beam(pole, 0, z + dir * 5.1, 0.28, 1.19, 0.28, timber)
      silk(pole, z + dir * 5.1, dir, team ? 0xd93529 : 0x2676b5)
      grove(x + side * 1.61, 0, z + dir * 7.28, 1.94, true)
      grove(x + side * 0.7, 0, z + dir * 12.44, 2.1, false)
      const b = at(x, z)
      const cord = (t: number, dy = 0): Point => [
        x - side * 2.35, 3.87 - 1.96 * sin(PI * t) + dy, z + dir * (2.63 + t * 11.2),
      ]
      for (let j = 0; j < 12; j++) {
        const u = j / 12, v = (j + 1) / 12
        b.quad(cord(u), cord(v), cord(v, 0.046), cord(u, 0.046), timber)
        if (j % 3 === 1 && j > 1) {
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
    else grove(x, y, z, r * 0.3, index % 3 !== 0)
    grove(x + r * 0.41, y - 0.24, z - r * 0.12, 1.29, false)
  }
  for (const side of [-1, 1]) {
    const z = side < 0 ? 0 : h
    for (let j = 0; j < 5; j++) {
      const x = 8 + j * 20
      terraces(x, z + side * (12.6 + random() * 3.1), -1.9 + random() * 1.8, 6.5 + random(), j)
      // Mist-blue crags sit below the lip instead of filling every gap
      // between piers. Leave the central gold relief against open clouds.
      for (let k = 0; k < 5; k++) {
        const a = x + 4.9 + 2.45 * k, t = z + side * (random() * 6.4 - 1.76)
        const r = random() * 1.22 + 1.13, y = -7.9 + random() * 3.31
        courses(a, -10.65, t, 7, r * 1.42, [
          [y - 1.6, r * 0.61, 0x66a8b6], [y - 0.18, r * 0.28, 0x6d939e],
          [y, r * 0.17, 0xbccea4],
        ], 0xb9d6b8)
        art.mass(at(a, z + side), [a - 0.53 * r, -10.7, t + side * 0.42], r * 0.47,
          9.81 + y, 0x76abb8, 0x92b9ac, false, 5)
      }
      if (j !== 2) {
        const t = z + side * 4.58
        art.mass(at(x, t), [x, -10.7, t], 2.58, 8.13, 0x568f91, 0x608b68)
        grove(x, -2.64, t, 1.92, j % 2 === 0)
      }
    }
    terraces(side < 0 ? -12 : w + 12, h / 2, -1.8, 7.13, 2)
  }

  const scenery = art.finish(root)
  lights.finish(root)
  const density = Math.min(compact ? 24 : 28, Math.floor(2688 / Math.max(w, h)))
  const canvas = floorCanvas(arena, [], density, () => inlay(arena, density))
  const { map: deck, companion: sky, release: releaseMaps } = floorMaps(canvas, gorge)
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h).rotateX(-PI / 2),
    new THREE.MeshLambertMaterial({ map: deck }),
  )
  enamel(floor.material, arena, clock, tier)
  floor.position.set(w / 2, 0, h / 2)
  floor.receiveShadow = true
  const mist = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 128, h + 128).rotateX(-PI / 2),
    cloudSea(sky, clock, tier),
  )
  mist.position.set(w / 2, -10.4, h / 2)
  root.add(floor, mist)
  let disposed = false
  return {
    root,
    update(time: number, camera: THREE.Camera, low: boolean, quality = low ? 2 : 0) {
      tier.value = quality
      clock.value = time
      return 4 + scenery.detail(low, camera) // floor, mist, silk and halos
    },
    dispose() {
      if (disposed) return
      disposed = true
      release(root)
      releaseMaps()
    },
  }
}
