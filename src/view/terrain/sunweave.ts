import * as THREE from 'three'
import type { Arena, Unit } from '../../sim/types.ts'
import { release } from '../surface.ts'
import { garden, sampler, tau, type Point } from './garden.ts'
import { floorCanvas, floorMaps } from './paving-cache.ts'
import { cloudSeaScenery } from './cloud-sea.ts'
import { pavilions } from './pavilions.ts'
import { festivalLights } from './sunweave-lights.ts'
import { inlay, enamel } from './inlay.ts'
import type { Deck } from './strips.ts'

const { cos, sin, PI } = Math
const ivory = 0xf0debb,
  amber = 0xe9ad51,
  timber = 0x992f21
const stone = 0xb9b69f,
  jade = 0x23796f,
  slate = 0x193c43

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
    const x = random() * 768,
      z = random() * 384,
      r = 21 + 53 * random()
    for (const dx of [-768, 0, 768])
      for (const dz of [-384, 0, 384]) {
        const a = x + dx,
          b = z + dz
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
  mist.customProgramCacheKey = () => 'sunweave-cloud-wash-v2'
  mist.onBeforeCompile = (shader) => {
    shader.uniforms.skyTime = clock
    shader.uniforms.skyTier = tier
    shader.fragmentShader =
      'uniform float skyTime, skyTier;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        vec2 uv = vMapUv * vec2(3.7, 5.3);
        vec3 sea = texture2D(map, uv + skyTime * vec2(-.003, -.0016)).rgb;
        if (skyTier < 2.) {
          vec3 wisps = texture2D(map, uv * .51 + skyTime * vec2(-.0048, -.0026)).rgb;
          sea = mix(sea * vec3(.72, .9, 1.), wisps, .6 * wisps.r);
        }
        diffuseColor.rgb *= sea * 1.16;`,
      )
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

  const { beam, courses, pavilion, shrine } = pavilions(at, lantern)

  arena.brush.forEach(art.grass)
  arena.rocks.forEach(({ x, z, r }, i) => {
    // Keep the plinth on the blocking circle. Scallop the upper bed into
    // grouped limestone shoulders, with an ivory bevel between the stones.
    const b = at(x, z),
      k = i % 9
    const y = 0.58 + (k % 4) * 0.053
    const lamp = k === 2 || k === 5 || k === 8
    const n = 24
    const p = (j: number, radius: number, level: number): Point => {
      const a = (j * tau) / n
      return [x + radius * cos(a), level, z + radius * sin(a)]
    }
    const rim = (j: number, dr: number, dy: number) => {
      const rise = 0.5 + 0.5 * sin((j * tau) / 6 + k)
      return p(j, r - 0.16 - 0.17 * rise + dr, y - 0.17 + 0.13 * rise + dy)
    }
    for (let j = 0; j < n; j++) {
      const d = j + 1
      b.quad(p(j, r, -0.03), p(d, r, -0.03), p(d, r - 0.05, 0.17), p(j, r - 0.05, 0.17), slate)
      b.quad(p(j, r - 0.05, 0.17), p(d, r - 0.05, 0.17), rim(d, 0.04, -0.09), rim(j, 0.04, -0.09), jade)
      b.quad(rim(j, 0.04, -0.09), rim(d, 0.04, -0.09), rim(d, 0.08, -0.035), rim(j, 0.08, -0.035), amber)
      b.quad(
        rim(j, 0.08, -0.035),
        rim(d, 0.08, -0.035),
        rim(d, -0.19, 0),
        rim(j, -0.19, 0),
        j % 3 ? ivory : stone,
      )
      b.tri([x, y + 0.13, z], rim(j, -0.19, 0), rim(d, -0.19, 0), 0x639753, 0.49, 0.93)
    }
    if (lamp) shrine(x, y + 0.11, z)
    else art.tree([x, y + 0.035, z], Math.min(1.13, r * 0.385), [4, 1, 3, 3, 0, 1, 1, 3][k])
    for (let j = 0; j < 9; j++) {
      const a = k + ((j + random() * 0.27) * tau) / 9
      const rock = j % 3 === 0 || j === 1
      const size = r * (0.18 + 0.125 * random())
      const d = r - size - 0.37
      const q = x + d * cos(a),
        t = z + d * sin(a)
      const rise = (rock ? 0.76 : 0.54) * (0.77 + random() * 0.52)
      art.mass(
        b,
        [q, y - 0.32, t],
        size,
        rise + 0.24,
        rock ? 0x688282 : 0x236654,
        rock ? 0xabb899 : 0x77ae55,
        !rock,
        7,
      )
      if (j % 3 === 2) art.tuft(q, y + rise * 0.7, t, 0.48, true)
    }
  })

  // Shallow carved leaves sit outside the pickups' live progress rings.
  for (const { x, z } of arena.runes) {
    const b = at(x, z)
    for (let i = 0; i < 12; i++) {
      const p = (r: number, a: number, y: number): Point => [
        x + cos(((i + a) * tau) / 12) * r,
        y,
        z + sin(((i + a) * tau) / 12) * r,
      ]
      const heart = p(1.79, 0, 0.144),
        tip = p(2.23, 0, 0.014)
      const base = p(1.55, 0, 0.038)
      for (const dir of [-1, 1]) {
        const edge = p(1.81, 0.41 * dir, 0.055)
        b.tri(heart, base, edge, dir < 0 ? 0x98f9ce : 0x48c2aa, 1.36, 0.74)
        b.tri(heart, edge, tip, dir < 0 ? 0x399482 : 0x23685f, 1.46, 0.83)
        b.tri(tip, edge, p(1.9, dir * 0.43, 0.006), amber)
      }
    }
  }

  // Each vault has a continuous soffit under the deck and a projecting
  // archivolt. Widen the stones towards the springing so the band keeps
  // its thickness as the tangent turns vertical at the pier.
  function arch(x: number, z: number, side: number, radius: number) {
    const b = at(x, z),
      center = x === w / 2
    const crown = center ? -2.68 : -1.81
    const count = radius > 5 ? 19 : 11
    const point = (i: number, r: number, depth: number): Point => {
      const a = PI * (i / count - 0.5)
      return [x + (radius - 0.71 + r) * sin(a), -6.32 + (6.32 + crown + r) * cos(a), z + side * depth]
    }
    const head = (i: number): Point => [point(i, 0, 0)[0], -0.78, z + side * 0.5]
    for (let j = 0; j < count; j++) {
      const k = j + 1
      const key = 2 * j + 1 === count
      const face = key ? 0.83 : 0.69
      const tint = key ? amber : j % 3 ? ivory : 0xd7c69e
      b.quad(head(j), head(k), point(k, 0, 0.5), point(j, 0, 0.5), stone, 0.64, 0.9)
      b.quad(point(j, 0, 0.5), point(k, 0, 0.5), point(k, 0, -2.3), point(j, 0, -2.3), slate, 0.9, 0.36)
      b.quad(point(j, 0.53, 0.48), point(k, 0.53, 0.48), point(k, 0.49, face), point(j, 0.49, face), ivory)
      b.quad(point(j, 0.49, face), point(k, 0.49, face), point(k, 0.08, face), point(j, 0.08, face), tint)
      b.quad(point(j, 0.08, face), point(k, 0.08, face), point(k, 0, 0.5), point(j, 0, 0.5), jade)
      if (key)
        for (const i of [j, k])
          b.quad(point(i, 0.49, face), point(i, 0.08, face), point(i, 0.08, 0.69), point(i, 0.49, 0.69), amber)
    }
    if (!center) return
    const ray = (a: number, r: number, d: number): Point => [x + cos(a) * r, -1.66 + sin(a) * r, z + side * d]
    for (let i = 0; i < 24; i++) {
      const a = (i * tau) / 24,
        t = ((i + 1) * tau) / 24
      b.tri(ray(0, 0, 1.14), ray(a, 0.69, 0.94), ray(t, 0.69, 0.94), amber, 1.22, 1)
      b.quad(ray(a, 0.69, 0.94), ray(t, 0.69, 0.94), ray(t, 0.82, 0.88), ray(a, 0.82, 0.88), ivory)
      if (i % 2) b.tri(ray(a, 0.82, 0.88), ray(t, 0.82, 0.88), ray(t + 0.08, 1.16, 0.75), amber)
    }
    for (const dir of [-1, 1]) {
      const p = (u: number, v: number, d = 0.78): Point => [
        x + dir * u,
        -1.88 - u * u * 0.039 + v,
        z + side * d,
      ]
      for (let i = 0; i < 4; i++) {
        const u = 0.73 + i * 1.46
        b.quad(p(u, 0), p(u + 1.46, 0), p(u + 1.46, 0.105), p(u, 0.105), amber, 0.66, 1.9)
        for (let k = 0; k < 6; k++) {
          const q = (j: number) =>
            p(u + 0.62 + j * 0.16, 0.68 + 0.28 * sin((j * PI) / 6) - (j === 3 ? 0.13 : 0), 0.8)
          b.tri(p(u + 0.42, 0.08), q(k), q(k + 1), k % 2 ? amber : 0xffd46c, 0.72, 1.53)
        }
      }
    }
  }

  function silk(x: number, z: number, side: number, tint = 0xb93723) {
    const b = at(x, z)
    beam(x, 1.15, z, 0.112, 2.25, 0.112, timber)
    beam(x, 3.23, z, 1.81, 0.11, 0.11, amber)
    const point = (u: number, t: number): Point => [
      x + u * 0.73 + t * t * 1.03,
      3.23 - t * (2.47 + 0.57 * u * u) + 0.25 * t * sin(5 * t + u),
      z + side * t * (0.7 + 0.26 * sin(8 * t + u)),
    ]
    for (let i = 0; i < 8; i++) {
      const t = i / 8,
        v = (i + 1) / 8
      for (let j = 0; j < 6; j++) {
        const u = j / 3 - 1,
          r = (j + 1) / 3 - 1
        const gold = j === 0 || j === 5 || i === 7 || (j >= 2 && j <= 3 && i === 2)
        b.quad(
          point(u, t),
          point(r, t),
          point(r, v),
          point(u, v),
          gold ? amber : tint,
          0.86 + 0.21 * sin(8 * t),
          0.86 + 0.21 * sin(8 * v),
          t,
          v,
        )
      }
    }
  }

  // Recessed openwork beneath a continuous stone handrail. Carry the
  // same cap and drip moulding around the two ends of the gate terrace.
  function railing(x: number, z: number, span: number) {
    const b = at(x, z)
    beam(x, -0.84, z, span, 0.84, 1.12, stone)
    beam(x, -0.71, z, span, 0.23, 1.23, jade)
    beam(x, -0.48, z, span, 0.095, 1.29, amber)
    beam(x, -0.19, z, span, 0.22, 1.18, ivory)
    beam(x, 0.03, z, span, 0.19, 0.51, stone)
    beam(x, 0.22, z, span, 0.105, 0.4, timber)
    beam(x, 0.77, z, span, 0.125, 0.31, timber)
    beam(x, 0.895, z, span, 0.106, 0.43, ivory)
    for (const dir of [-1, 1]) {
      const a = x + dir * span * 0.227
      courses(
        a,
        0.29,
        z,
        4,
        0.159,
        [
          [0.4, 0.084, amber],
          [0.67, 0.072, jade],
          [0.78, 0.15, amber],
        ],
        stone,
      )
      const arm = (u: number, y: number, dz: number): Point => [x + dir * u, y, z + dz]
      for (const sign of [-1, 1]) {
        const v = 0.555 + sign * 0.235
        b.quad(
          arm(0, v, 0),
          arm(0.67, 0.555, 0),
          arm(0.48, 0.555, 0.08),
          arm(0, v - sign * 0.106, 0.08),
          jade,
          0.67,
          1.1,
        )
        b.extra().quad(
          arm(0, v, 0),
          arm(0.67, 0.555, 0),
          arm(0.48, 0.555, -0.08),
          arm(0, v - sign * 0.106, -0.08),
          jade,
          0.67,
          1.1,
        )
      }
    }
  }

  function post(x: number, z: number) {
    courses(
      x,
      -0.12,
      z,
      4,
      0.423,
      [
        [0.23, 0.39, ivory],
        [0.32, 0.287, stone],
        [0.39, 0.274, amber],
        [0.99, 0.21, jade],
        [1.08, 0.31, ivory],
        [1.17, 0.31, stone],
        [1.24, 0.205, amber],
      ],
      ivory,
    )
    courses(
      x,
      1.24,
      z,
      8,
      0.116,
      [
        [1.37, 0.181, amber],
        [1.48, 0.132, amber],
        [1.58, 0.029, amber],
      ],
      amber,
    )
  }

  for (const side of [-1, 1]) {
    const z = side < 0 ? -0.56 : h + 0.56
    for (let x = 2; x < w; x += 4) railing(x, z, 4)
    for (let x = 0; x <= w; x += 4) {
      if (x % 16 === 8 || x === 0 || x === w) {
        courses(
          x,
          -10.6,
          z,
          4,
          1.39,
          [
            [-7.02, 1.02, 0x649593],
            [-6.86, 1.12, slate],
            [-6.59, 1.12, jade],
            [-6.33, 0.97, ivory],
            [-6.21, 0.81, amber],
            [-1.63, 0.751, stone],
            [-1.29, 0.924, ivory],
            [-1.21, 0.97, amber],
            [-0.99, 1.09, jade],
            [-0.61, 1.13, ivory],
          ],
          stone,
        )
        const front = z + side * 0.76
        beam(x, -6.31, front, 0.79, 4.87, 0.14, jade)
        beam(x, -6.29, front + side * 0.08, 0.42, 4.86, 0.118, slate)
      }
      post(x, z)
      if (x % 16 === 8) silk(x, z, side)
      if (x % 16 === 0) {
        // The arm reaches out over the gorge so its lamp never sits in
        // the walkable lane, even at the crest of a gust.
        const t = z + side * 1.14
        beam(x, 1.18, z, 0.145, 2.33, 0.145, timber)
        beam(x, 3.24, z + side * 0.58, 0.154, 0.132, 1.73, timber)
        beam(x, 3.372, z + side * 0.58, 0.18, 0.069, 1.79, amber)
        beam(x, 2.8, t, 0.04, 0.45, 0.04, slate)
        lantern(x, 1.94, t, 1.04)
      }
    }
    arch(4, z, side, 4)
    for (let x = 16; x < w; x += 16) arch(x, z, side, 8)
    arch(w - 4, z, side, 4)
  }

  // The gatehouses behind spawn face down the bridge. Short runs of
  // suspended festival lanterns lead from their eaves to the banner poles.
  arena.bases.forEach(({ z }, team) => {
    const side = team ? 1 : -1,
      end = team ? w : 0
    const x = end + side * 3.56
    // The slab closes the joints between paving stones. Continue the
    // threshold down the back steps into the garden above the cloud line.
    beam(x, -10.6, z, 7.12, 10.56, h, slate)
    // Carry the lane under the roof. Tight celadon side courses, a
    // granite tread and brass rails keep each lantern pool distinct.
    const apron = at(x, z)
    const tile = (
      left: number,
      right: number,
      from: number,
      to: number,
      height: number,
      tint: number,
      tone: number,
    ) => {
      const q = (u: number, v: number): Point => [end + side * u, height, z + v]
      apron.quad(q(left, from), q(left, to), q(right, to), q(right, from), tint, tone, tone * 0.9)
    }
    const green = [0x85a798, 0x72958c, 0x729a95, 0x86aaa3]
    const marble = [0xd4c6ac, 0xd1c3a6, 0xded3ba]
    const columns = [0, 1.65, 3.49, 5.51, 7.12]
    for (let i = -8; i < 8; i++) {
      for (let col = 0; col < columns.length - 1; col++) {
        const a = columns[col],
          d = columns[col + 1]
        const v = (i + 12) * 31 + col
        const lane = Math.abs(i + 0.5) < 2
        tile(
          a,
          d - 0.018,
          i * 2,
          i * 2 + 1.979,
          0,
          lane ? marble[v % marble.length] : green[v % green.length],
          (lane ? 0.78 : 0.83) * (1 - 0.054 * col),
        )
      }
    }
    for (const dir of [-1, 1]) {
      const t = 4 * dir
      tile(0, 7.12, t - 0.235, t + 0.235, 0.011, jade, 0.63)
      for (const edge of [-1, 1])
        tile(0, 7.12, t + edge * 0.135 - 0.026, t + edge * 0.135 + 0.026, 0.02, amber, 0.98)
      // Two narrow joints divide the broad apron from the lantern walk.
      tile(0.08, 0.31, dir * 4.21, dir * 15.99, 0.016, slate, 0.93)
      tile(0.164, 0.224, dir * 4.21, dir * 15.99, 0.022, amber, 0.81)
      for (const u of [0.88, 3.42, 6.07]) {
        const c = end + side * u
        const diamond = (r: number, y: number, tint: number) => {
          apron.quad([c - r, y, z + t], [c, y, z + t - r], [c + r, y, z + t], [c, y, z + t + r], tint)
        }
        diamond(0.39, 0.023, amber)
        diamond(0.278, 0.028, jade)
        diamond(0.103, 0.035, ivory)
      }
    }
    for (let j = 0; j < 6; j++) {
      const a = end + side * (7.41 + j * 0.58)
      const y = -0.15 - j * 0.17
      beam(a, -10.6, z, 0.58, 10.6 + y, 6.2, slate)
      for (let i = -2; i < 2; i++) {
        const step = z + (i + 0.5) * 1.45
        beam(a, y, step, 0.56, 0.066, 1.42, marble[(i + j + 7) % 3])
      }
      for (const dir of [-1, 1]) {
        const rail = z + dir * 3.1
        beam(a, -10.6, rail, 0.58, 10.94 + y, 0.49, jade)
        beam(a, y + 0.34, rail, 0.58, 0.102, 0.56, ivory)
        beam(a, y + 0.45, rail, 0.58, 0.048, 0.25, amber)
      }
    }
    pavilion(x, 0, z, 3.09)
    for (const dir of [-1, 1]) {
      const edge = z + dir * (h / 2 + 0.56)
      for (let j = 0; j < 2; j++) {
        railing(end + side * (1.78 + j * 3.56), edge, 3.56)
        post(end + side * (j + 1) * 3.56, edge)
      }
      beam(x, -10.6, edge, 7.12, 9.78, 1.12, stone)
      const rear = end + side * 6.92
      for (let section = 0; section < 3; section++) {
        const start = 3.38 + section * 4.19
        const mid = z + dir * (start + 2.095)
        beam(rear, -0.23, mid, 0.54, 0.48, 4.19, ivory)
        beam(rear, 0.25, mid, 0.59, 0.064, 4.19, amber)
        beam(rear, 0.314, mid, 0.34, 0.42, 4.19, jade)
        beam(rear, 0.734, mid, 0.45, 0.109, 4.19, timber)
        beam(rear, 0.843, mid, 0.51, 0.067, 4.19, ivory)
        for (let peg = 0; peg < 4; peg++)
          beam(rear, 0.32, z + dir * (start + 0.54 + peg * 1.034), 0.38, 0.4, 0.066, amber)
        post(rear, z + dir * start)
      }
      const pole = end + side * 2.12
      beam(pole, 0, z + dir * 5.1, 0.28, 1.19, 0.28, timber)
      silk(pole, z + dir * 5.1, dir, team ? 0xd93529 : 0x2676b5)
      for (let j = 0; j < 2; j++) {
        const tx = x + side * (j ? 0.72 : 1.45),
          tz = z + dir * (j ? 12.44 : 7.28)
        art.mass(at(tx, tz), [tx, -0.27, tz], 2.21, 0.69, 0x658178, 0x7eac63, false, 10)
        art.tree([tx, 0.25, tz], j ? 1.84 : 1.58, j ? 1 : team ? 3 : 4)
        for (let k = -1; k <= 1; k++) art.tuft(tx - side * 1.51, 0.22, tz + k * 0.86, 0.7, true)
      }
      const b = at(x, z)
      const cord = (t: number, dx = 0): Point => [
        x - side * 2.35 + dx,
        3.87 - 1.96 * sin(PI * t),
        z + dir * (2.63 + t * 11.2),
      ]
      beam(x - side * 2.35, 3.81, z + dir * 2.25, 0.1, 0.15, 0.86, timber)
      for (let j = 0; j < 12; j++) {
        const u = j / 12,
          v = (j + 1) / 12
        b.quad(cord(u, -0.028), cord(v, -0.028), cord(v, 0.028), cord(u, 0.028), timber)
        if (j % 3 === 1 && j > 1) {
          const [a, y, t] = cord(u)
          beam(a, y - 0.18, t, 0.033, 0.2, 0.033, slate)
          lantern(a, y - 0.94, t, 0.82)
        }
      }
      beam(x - side * 2.35, 0, z + dir * 13.83, 0.22, 3.95, 0.22, timber)
    }
  })

  // A single fractured escarpment, narrowing below the cloud line. Its
  // planted shoulder falls away from the level rock under each pavilion.
  function gardenLedge(x: number, y: number, z: number, r: number, phase: number, house: boolean) {
    const b = art.at(x, z)
    const n = 19,
      rings: Point[][] = []
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.36 * random()) * tau) / n
      const fold = sin(a * 3 + phase) + 0.51 * cos(5 * a - phase)
      const d = 0.91 + 0.12 * fold + 0.12 * random()
      const cut = 0.62 + 0.49 * sin(a + phase) + 0.24 * fold
      const p = (scale: number, level: number, lean = 0): Point => [
        x + r * (scale * cos(a) + lean),
        level,
        z + r * scale * sin(a) * 0.87,
      ]
      rings.push([
        p(d * 0.84, -10.84, -0.22),
        p(d * 0.74, y - 4.52 - cut, -0.12),
        p(d, y - 2.37 - cut),
        p(d * 0.98, y - 1.66 - cut),
        p(d * 0.82, y - 1.31 - cut),
        p(d * 0.74, y - 0.56 - cut * 0.69),
        p(0.52 + 0.046 * fold, y - 0.14 * cut),
      ])
    }
    const rock = [0x5a8d93, 0x466c6a, 0x607d78, 0x87a572, 0x587267, 0x739858]
    for (let i = 0; i < n; i++) {
      const a = rings[i],
        d = rings[(i + 1) % n]
      const light = 0.75 + 0.26 * random()
      for (let j = 0; j < rock.length; j++) b.quad(a[j], d[j], d[j + 1], a[j + 1], rock[j], light * 0.65, light)
      b.tri([x, y, z], a[6], d[6], 0x83aa62, 0.7, light)
      if (i % 3 === 1) {
        const [q, level, t] = a[4]
        art.mass(b, [q, level - 0.44, t], 0.87, 1.12, 0x266455, 0x659b53, true)
        art.tuft(q, level + 0.36, t, 0.65, true)
      }
      if (i % 4 === 0) {
        const [q, level, t] = a[3]
        art.mass(b, [q, -10.72, t], 0.29 * r, level + 11.13, 0x50787a, 0x91a877)
      }
    }
    if (house) {
      beam(x, y - 0.63, z, 4.36, 0.66, 3.66, stone)
      pavilion(x, y + 0.03, z, 1.96)
    } else art.tree([x, y - 0.13, z], 1.85, phase > 2 ? 4 : 3)
    const [q, level, t] = rings[phase][5]
    art.tree([q, level - 0.21, t], 1.26, 1)
  }

  for (const side of [-1, 1]) {
    const edge = side < 0 ? 0 : h
    // Open sky frames the central sun. The other landings sit behind
    // the outer piers, leaving the vaults visible from both cameras.
    for (const x of [8, 24, w - 24, w - 8]) {
      const house = x === 24 || x === w - 24
      gardenLedge(
        x,
        house ? -1.85 : -2.32,
        edge + side * (house ? 8.6 : 6.7),
        house ? 5.79 : 4.61,
        1 + Math.floor(random() * 8),
        house,
      )
    }
    const end = side < 0 ? 0 : w
    gardenLedge(end + side * 12.14, -1.12, h / 2, 6.11, side < 0 ? 1 : 6, false)
  }

  // The painted floor, both paved gate aprons and the solid foot of each
  // parapet close the top of the gorge. Stay 2 cm inside their outer faces.
  const slab: Deck = { minX: -7.1, maxX: w + 7.1, minZ: -1.1, maxZ: h + 1.1 }
  const scenery = art.finish(root, slab)
  const strips = root.children.length
  const trimLanterns = lights.finish(root, slab)
  const density = Math.min(compact ? 24 : 28, Math.floor(2688 / Math.max(w, h)))
  const canvas = floorCanvas(arena, [], density, () => inlay(arena, density))
  const { map: deck, companion: sky, release: releaseMaps } = floorMaps(canvas, gorge)
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h).rotateX(-PI / 2),
    new THREE.MeshStandardMaterial({ map: deck }),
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
  const sea = cloudSeaScenery(root, arena, clock, tier, slab)
  const { ridges } = sea
  function trimInstances(frustum?: THREE.Frustum, low = false) {
    // Include every receiver down to the base of the gorge.
    trimLanterns(frustum, low ? undefined : Math.min(-11.5, scenery.floor))
    sea.trim(frustum, frustum && scenery.view)
  }
  const fixedMeshes = root.children.length - strips
  let disposed = false
  return {
    root,
    scenery: Object.assign(scenery, { ridges, trimInstances }),
    update(time: number, camera: THREE.Camera, low: boolean, quality = low ? 2 : 0, units?: readonly Unit[]) {
      tier.value = quality
      clock.value = time
      let visible = fixedMeshes + scenery.detail(low, camera, units)
      trimInstances(scenery.frustum, low)
      for (let i = 0; i < ridges.length; i++) {
        const casts = !low && !scenery.separateDepth
        if (!ridges[i].trim(scenery.frustum, false, casts ? -11.5 : undefined, casts ? 0 : scenery.view))
          visible--
      }
      return visible
    },
    dispose() {
      if (disposed) return
      disposed = true
      release(root)
      releaseMaps()
    },
  }
}
