import type { Arena, Vec } from '../../sim/types.ts'
import { lift, offset, tau, type Batch, type garden, type Point } from './garden.ts'

type Garden = ReturnType<typeof garden>
const { sin, PI } = Math
const marble = 0xe7d6b8,
  jade = 0x789b86,
  ink = 0x193c43,
  lacquer = 0x993b28
const bronze = 0xa76931,
  gilt = 0xe9ad42,
  light = 0xffea9c

// A profile is traced from the waterline up the wall, over the bevel and
// back down the inner face. Start and finish in radians for open masonry.
type Profile = [radius: number, height: number, tint: number][]
function carve(b: Batch, p: Point, steps: number, profile: Profile, start = 0, end = tau) {
  for (let i = 0; i < steps; i++) {
    const a = start + ((end - start) * i) / steps,
      d = start + ((end - start) * (i + 1)) / steps
    let [r, h] = profile[0]
    for (let j = 1; j < profile.length; j++) {
      const [s, y, tint] = profile[j]
      if (s === 0) b.tri(lift(p, y), offset(p, a, r, h), offset(p, d, r, h), tint, 1.09, 0.9)
      else
        b.quad(
          offset(p, a, r, h),
          offset(p, d, r, h),
          offset(p, d, s, y),
          offset(p, a, s, y),
          tint,
          y > h ? 0.54 : 1,
          y < h ? 0.5 : 1.04,
        )
      r = s
      h = y
    }
  }
}

// Folded facets meet at a raised central vein. The tips flare out over
// the vessel, leaving its heart free for an ember or a live rally pickup.
function lotus(
  b: Batch,
  p: Point,
  count: number,
  r: number,
  length: number,
  width: number,
  height: number,
  tint: number,
) {
  for (let i = 0; i < count; i++) {
    const a = (i * tau) / count
    const root = offset(p, a, r),
      spine = offset(root, a, length * 0.57, height * 0.68)
    const tip = offset(root, a, length, height)
    for (const side of [-1, 1]) {
      const edge = offset(offset(root, a, length * 0.53, height * 0.44), a + PI / 2, width * side)
      const seam = offset(edge, a + PI / 2, width * 0.21 * side)
      b.tri(root, edge, spine, tint, 0.46, side < 0 ? 1.08 : 0.86)
      b.tri(tip, spine, edge, tint, 1.4, side < 0 ? 1.12 : 0.87)
      b.tri(root, edge, seam, bronze, 0.66, 1)
      b.tri(tip, seam, edge, gilt, 1.44, 1.03)
    }
  }
}

function brazier(b: Batch, p: Point, blue = false) {
  carve(b, p, 8, [
    [0.54, 0, ink],
    [0.52, 0.1, jade],
    [0.39, 0.19, marble],
    [0.26, 0.21, gilt],
    [0.21, 0.5, ink],
    [0.33, 0.53, bronze],
    [0.43, 0.68, gilt],
    [0, 0.68, ink],
  ])
  lotus(b, lift(p, 0.57), 7, 0.19, 0.31, 0.14, 0.35, marble)
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4,
      q = offset(p, a, i === 0 ? 0 : 0.18, 0.66)
    const tip = offset(q, a + 0.36, 0.095, i === 0 ? 0.79 : 0.42 + sin(a) * 0.12)
    for (let j = 0; j < 4; j++) {
      const u = offset(q, (j * PI) / 2, 0.15, 0.18),
        v = offset(q, ((j + 1) * PI) / 2, 0.15, 0.18)
      b.tri(q, u, v, blue ? 0x238afe : 0xe4521f, 0.9, 1.95)
      b.tri(tip, v, u, blue ? 0x5aedff : 0xffb238, 2.7, 1.12, 0.43, 0)
    }
  }
}

// Keep the broad axis of the river open. The seats rise only toward
// the two crescents of rocks. The outer horns echo the respective boss.
function pit(b: Batch, p: Point, tyrant: boolean) {
  const accent = tyrant ? 0xe79038 : 0x9c83c1
  for (let i = 0; i < 32; i++) {
    const a = (i * tau) / 32,
      d = a + tau / 32
    for (const r of [2.42, 3.46]) {
      b.quad(
        offset(p, a, r, 0.014),
        offset(p, d, r, 0.014),
        offset(p, d, r + 0.11, 0.014),
        offset(p, a, r + 0.11, 0.014),
        0x5bd8d5,
        0.6,
        1,
        -1 - i * 0.25,
        -1.25 - i * 0.25,
      )
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16
    carve(
      b,
      p,
      3,
      [
        [3.32, 0, jade],
        [3.25, 0.05, marble],
        [2.92, 0.05, jade],
        [2.85, 0.03, gilt],
        [2.81, 0, ink],
      ],
      a + 0.019,
      a + tau / 16 - 0.019,
    )
    const center = offset(p, a + PI / 16, 3.1, 0.055)
    const edge = offset(center, a + PI / 16, 0.18),
      tip = offset(center, a + PI / 16, -0.18)
    for (const s of [-1, 1])
      b.tri(offset(center, a + PI / 16 + PI / 2, 0.28 * s), tip, edge, s > 0 ? accent : light)
  }
  for (const side of [-PI / 4, PI * 0.75]) {
    for (let row = 0; row < 3; row++) {
      const r = 3.7 + row * 0.56,
        h = [0.09, 0.25, 0.54][row]
      for (let i = -3; i <= 3; i++) {
        const a = side + i * 0.227
        carve(
          b,
          p,
          2,
          [
            [r, -0.01, ink],
            [r, h * 0.73, ink],
            [r - 0.036, h * 0.92, accent],
            [r, h, marble],
            [r + 0.4, h, row === 2 ? marble : jade],
            [r + 0.5, h * 0.76, bronze],
            [r + 0.5, 0, ink],
          ],
          a - 0.108,
          a + 0.108,
        )
      }
    }
    for (let i = -2; i <= 2; i++) {
      const a = side + i * 0.287,
        q = offset(p, a, 4.82, 0.2)
      const h = tyrant ? 1.55 - Math.abs(i) * 0.27 : 0.84 + Math.abs(i) * 0.32
      carve(b, q, 5, [
        [0.54, 0, ink],
        [0.45, h * 0.6, ink],
        [0.48, h * 0.69, gilt],
        [0.24, h, accent],
        [0, h + 0.22, light],
      ])
      for (const sign of [-1, 1]) {
        const foot = offset(q, a, -0.54)
        const wing = offset(offset(q, a, -0.27, h * 0.64), a + PI / 2, 0.36 * sign)
        const crest = offset(q, a, tyrant ? -0.14 : 0.37, h + 0.46)
        const ridge = offset(q, a, -0.48, h * 0.77)
        b.tri(foot, wing, ridge, marble, 0.49, 0.94)
        b.tri(crest, ridge, wing, gilt, 1.34, 0.85)
      }
    }
  }
}

function camps(arena: Arena, art: Garden) {
  for (const { x, z, kind } of arena.camps) {
    if (kind === 'sprite') continue
    const p: Point = [x, 0, z],
      b = art.at(x, z)
    if (kind === 'tyrant' || kind === 'overlord') {
      pit(b, p, kind === 'tyrant')
      continue
    }
    const buff = kind === 'blue' || kind === 'red'
    const enamel = kind === 'blue' ? 0x428fc2 : kind === 'red' ? 0xc85333 : 0x55876a
    const n = buff ? 8 : 6
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n
      carve(
        b,
        p,
        4,
        [
          [2.58, 0, ink],
          [2.52, 0.054, jade],
          [2.43, 0.084, gilt],
          [2.21, 0.084, marble],
          [2.12, 0.045, enamel],
          [2.1, 0, bronze],
        ],
        a + 0.023,
        a + tau / n - 0.023,
      )
    }
  }
}

// Low wading steps follow the actual road and river intersections. Only
// submerged chalk and brass cross the path of the combat indicators.
function crossings(arena: Arena, art: Garden) {
  for (const [lane, route] of Object.entries(arena.roads)) {
    const center = route.find((p) => arena.river.some((q) => q.x === p.x && q.z === p.z))
    if (!center) continue
    const b = art.at(center.x, center.z),
      p: Point = [center.x, 0, center.z]
    const mid = lane === 'mid',
      accent = mid ? 0xe0b259 : lane === 'clash' ? 0x85af91 : 0xd69458
    const point = (along: number, across: number, y: number) =>
      offset(offset(p, -PI / 4, along, y), PI / 4, across)
    for (const side of [-1, 1]) {
      for (let row = 0; row < 3; row++) {
        const d = side * (4.64 - row * 0.59),
          h = 0.065 - row * 0.018
        const count = mid ? 7 : 5
        for (let i = 0; i < count; i++) {
          const x = ((i - count / 2) * 6.68) / count,
            z = x + 6.68 / count - 0.048
          const fraction = Math.abs((i + 0.5) / count - 0.5) * 2
          const bend = mid
            ? fraction ** 2 * 0.39
            : lane === 'clash'
              ? fraction * 0.54
              : (1 - fraction ** 2) * 0.47
          const a = d + side * bend,
            t = a - 0.51 * side
          b.quad(
            point(a, x, h),
            point(a, z, h),
            point(t, z, h),
            point(t, x, h),
            i % 2 ? marble : 0xc5c9b5,
            0.82,
            1,
          )
          b.quad(point(t, x, h), point(t, z, h), point(t, z, 0), point(t, x, 0), jade, 0.86, 0.36)
          if (row === 0)
            b.quad(
              point(a, x, h + 0.007),
              point(a, z, h + 0.007),
              point(a - side * 0.1, z, h + 0.007),
              point(a - side * 0.1, x, h + 0.007),
              accent,
            )
        }
      }
      for (const bank of [-1, 1]) {
        // A break between the paired kerbstones keeps the river visible.
        const v = bank * (mid ? 2.91 : 2.61)
        for (let j = 0; j < 3; j++) {
          const t = side * (2.7 - j * 0.94),
            k = bank * (j === 1 ? 0.12 : 0)
          const a = point(t, v + k, 0.022),
            d = point(t - side * 0.69, v + k, 0.022)
          const l = point(t, v + k - bank * 0.34, 0.022),
            r = point(t - side * 0.69, v + k - bank * 0.24, 0.022)
          b.quad(a, l, r, d, 0x88b4a5, 1, 0.84)
          b.tri(lift(a, 0.004), lift(d, 0.004), lift(l, 0.004), accent)
        }
        const q = point(4.09 * side, 3.4 * bank, 0)
        carve(b, q, 8, [
          [0.52, 0, ink],
          [0.42, 0.17, jade],
          [0.36, 0.24, marble],
          [0.28, 0.26, accent],
          [0, 0.26, ink],
        ])
        lotus(b, lift(q, 0.24), 6, 0.04, 0.36, 0.105, 0.23, accent)
      }
    }
  }
}

function causeway(arena: Arena, art: Garden) {
  const route = arena.roads.mid!
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      d = route[i]
    for (const side of [-1, 1]) {
      const b = art.at((a.x + d.x) / 2, (a.z + d.z) / 2)
      const point = (p: Vec, y: number, r: number): Point => [p.x, y, p.z + r * side]
      // A gilded nosing casts a deep green painted shadow into the shallows.
      let r = 4.44,
        h = 0
      for (const [s, y, tint] of [
        [4.28, 0.063, ink],
        [4.18, 0.13, jade],
        [4.19, 0.16, marble],
        [4.05, 0.16, marble],
        [3.96, 0.12, gilt],
        [3.77, 0, bronze],
      ]) {
        b.quad(point(a, h, r), point(d, h, r), point(d, y, s), point(a, y, s), tint, 0.78, 1)
        r = s
        h = y
      }
      // Small pairs of projecting corbels catch the light below the lip.
      for (const t of [0.25, 0.75]) {
        const q = { x: a.x + (d.x - a.x) * t, z: a.z + (d.z - a.z) * t }
        const corner = (u: number, v: number, y: number): Point => [q.x + u, y, q.z + v * side]
        for (const sign of [-1, 1]) {
          b.quad(
            corner(0, 4.58, 0.02),
            corner(sign * 0.49, 4.19, 0.02),
            corner(sign * 0.49, 4.19, 0.14),
            corner(0, 4.58, 0.12),
            jade,
            0.54,
            1,
          )
          b.tri(
            corner(0, 4.02, 0.19),
            corner(sign * 0.49, 4.19, 0.14),
            corner(0, 4.58, 0.12),
            marble,
            1.16,
            0.83,
          )
        }
      }
    }
  }
  for (const { x, z } of arena.runes) {
    const b = art.at(x, z),
      p: Point = [x, 0, z]
    carve(b, p, 32, [
      [1.43, 0, bronze],
      [1.36, 0.052, marble],
      [1.23, 0.052, gilt],
      [0.94, 0.034, ink],
      [0, 0.021, jade],
    ])
    lotus(b, p, 8, 1.09, 1.14, 0.39, 0.12, marble)
  }
}

// Place the whole gate beyond the fountain so the tall silhouette never
// crosses the spawn point, including when the camera turns with the team.
function sanctuary(art: Garden, p: Point, angle: number, team: number, duel: boolean) {
  const b = art.at(p[0], p[2])
  const point = (u: number, y: number, v: number) => offset(offset(p, angle, v, y), angle + PI / 2, u)
  const enamel = team ? 0xca4734 : 0x246baa
  const radius = duel ? 2.29 : 2.98
  carve(b, p, 12, [
    [radius + 0.26, 0, ink],
    [radius + 0.14, 0.36, jade],
    [radius, 0.42, gilt],
    [0, 0.42, marble],
  ])
  // The steps meet the back of the fountain below its spillway.
  if (!duel)
    for (let i = 0; i < 4; i++) {
      const y = 0.12 + i * 0.11,
        v = -3.87 + i * 0.31
      b.quad(
        point(-1.7, y, v),
        point(1.7, y, v),
        point(1.7, y, v + 0.31),
        point(-1.7, y, v + 0.31),
        marble,
        1.1,
        0.72,
      )
      b.quad(point(-1.7, 0, v), point(1.7, 0, v), point(1.7, y, v), point(-1.7, y, v), jade, 0.46, 0.93)
    }
  for (const side of [-1, 1]) {
    const q = point(side * (duel ? 1.76 : 2.05), 0.38, 0)
    carve(b, q, 8, [
      [0.73, 0, ink],
      [0.64, 0.22, jade],
      [0.51, 0.35, marble],
      [0.38, 0.51, gilt],
      [0.28, 0.63, ink],
      [0.24, 2.66, lacquer],
      [0.37, 2.7, gilt],
      [0.5, 2.98, ink],
      [0, 2.98, ink],
    ])
    const post = point(side * 2.85, 2.06, -0.49)
    carve(b, post, 8, [
      [0.08, 0, ink],
      [0.16, 0.12, bronze],
      [0.29, 0.26, enamel],
      [0.29, 0.55, enamel],
      [0.15, 0.72, light],
      [0.06, 0.76, gilt],
      [0.04, 1.96, ink],
    ])
    for (let j = 0; j < 3; j++) {
      const u = side * (1.44 + j * 0.26)
      b.quad(
        point(u, 2.83, -0.034),
        point(u + side * 0.24, 2.83, -0.034),
        point(u + side * 0.24, 3.46, -0.034),
        point(u, 3.46, -0.034),
        j % 2 ? gilt : lacquer,
      )
    }
  }
  b.quad(point(-2.63, 2.9, 0), point(2.63, 2.9, 0), point(2.63, 3.39, 0), point(-2.63, 3.39, 0), ink)
  function roof(y: number, w: number, depth: number) {
    // A shallow catenary across the ridge meets the steeper rolled corners.
    for (const side of [-1, 1]) {
      function tile(t: number, f: number, lip = 0) {
        const curl = 0.21 * t * t + 0.48 * t ** 6
        return point(
          w * t * (0.82 + 0.18 * f),
          y + depth * (curl * (0.6 + f * 0.4) + (1 - f) ** 2 * 0.72 + lip),
          side * f * depth,
        )
      }
      for (let i = -12; i < 12; i++) {
        const a = i / 12,
          d = (i + 1) / 12
        for (const [f, g, color] of [
          [0, 0.09, gilt],
          [0.09, 0.43, ink],
          [0.43, 0.91, i % 2 ? 0x247574 : 0x266964],
          [0.91, 1, gilt],
        ]) {
          b.quad(
            tile(a, f),
            tile(d, f),
            tile(d, g),
            tile(a, g),
            Math.abs(a + d) > 1.8 ? gilt : color,
            0.77,
            1.17,
          )
        }
        b.quad(tile(a, 1), tile(d, 1), tile(d, 1, -0.16), tile(a, 1, -0.16), lacquer, 1, 0.52)
      }
    }
  }
  roof(3.28, 3.82, 1.31)
  carve(b, point(0, 3.81, 0), 8, [
    [1.26, 0, lacquer],
    [1.14, 0.59, enamel],
    [1.34, 0.66, gilt],
    [0, 0.66, ink],
  ])
  roof(4.46, 2.19, 0.94)
  carve(b, point(0, 5.07, 0), 6, [
    [0.31, 0, bronze],
    [0.21, 0.19, gilt],
    [0.27, 0.4, light],
    [0, 0.94, gilt],
  ])
}

// The plate and the sculptures use the same anchors. Moving a gate or a
// banner must also move its baked shadow, even on the compact floor.
export function fixtures(arena: Arena) {
  const duel = arena.mode === 'duel'
  const gates = arena.bases.map(({ x, z }, team) => {
    const angle = (duel ? 0 : -PI / 4) + (team ? 0 : PI)
    const p = offset([x, 0, z], angle, duel ? 6.1 : 7.86)
    return { x, z, p, angle, team }
  })
  const banners: { x: number; z: number; team: number; side: number }[] = []
  const braziers: { x: number; z: number; blue: boolean }[] = []
  for (const side of [-1, 1]) {
    for (const { x, z, team } of gates) {
      const sign = team ? 1 : -1
      if (duel) banners.push({ x: x + sign * 2.83, z: z + side * 3.57, team, side: sign })
      else
        banners.push({
          x: x + (side === 1 ? 4.69 : -3.12) * sign,
          z: z + (side === 1 ? 3.12 : -4.69) * sign,
          team,
          side: side * sign,
        })
    }
    if (duel) {
      for (const p of arena.structures)
        if (p.kind === 'tower') braziers.push({ x: p.x, z: p.z + side * 4.14, blue: false })
    } else {
      for (const p of arena.camps)
        if (p.kind === 'red' || p.kind === 'blue')
          braziers.push({ x: p.x + side * 2.43, z: p.z, blue: p.kind === 'blue' })
    }
  }
  return { gates, banners, braziers }
}

export function courts(arena: Arena, art: Garden) {
  const duel = arena.mode === 'duel'
  if (duel) causeway(arena, art)
  else {
    camps(arena, art)
    crossings(arena, art)
  }
  const { gates, banners, braziers } = fixtures(arena)
  for (const { x, z, p, angle, team } of gates) {
    sanctuary(art, p, angle, team, duel)
    art.fountain(x, z, duel ? 3.42 : 4.65, angle)
  }
  for (const { x, z, team, side } of banners) art.banner(x, z, team, side)
  for (const { x, z, blue } of braziers) brazier(art.at(x, z), [x, duel ? 0 : 0.046, z], blue)
}
