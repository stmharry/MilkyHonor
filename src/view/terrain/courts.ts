import type { Arena, Vec } from '../../sim/types.ts'
import { lift, offset, tau, type Batch, type garden, type Point } from './garden.ts'
import { bronze, brazier, carve, celadon, gilt, ink, jade, light, lotus, marble, niche } from './carvings.ts'

type Garden = ReturnType<typeof garden>
const { cos, PI } = Math
const lacquer = 0x873527
const campEnamel = {
  tyrant: 0xe48229,
  overlord: 0x9574b9,
  blue: 0x287cba,
  red: 0xba4929,
  wisp: 0x529b84,
  boar: 0xb17949,
}

// A wheel of rising suns on Tyrant's pool, paired crescents on Overlord's.
// The deep green channel covers the painted border but leaves the vortex
// and the combat floor inside it exposed.
function pit(b: Batch, p: Point, tyrant: boolean) {
  const accent = tyrant ? campEnamel.tyrant : campEnamel.overlord
  carve(b, p, 60, [
    [3.57, -0.01, ink],
    [3.49, 0.044, celadon],
    [3.39, 0.05, marble],
    [3.32, 0.05, gilt],
    [2.79, 0.05, ink],
    [2.71, 0.05, light],
    [2.6, 0.02, jade],
    [2.59, -0.01, ink],
  ])
  for (let i = 0; i < 10; i++) {
    const a = (i * tau) / 10 + PI / 20
    const mark = (u: number, r: number) => offset(p, a + u / 3.05, r, 0.063)
    for (const side of [-1, 1]) {
      const stylus = (u: number, r: number) => mark(side * u, r)
      if (tyrant) {
        b.quad(stylus(0.19, 2.87), stylus(0.5, 3.12), stylus(0.8, 3.12), stylus(0.43, 3.0), gilt)
        b.tri(stylus(0.5, 3.12), stylus(0.32, 3.26), stylus(0.31, 3.1), light)
      } else {
        b.quad(stylus(0, 2.81), stylus(0.45, 2.86), stylus(0.41, 3.01), stylus(0, 2.91), gilt)
        b.tri(stylus(0.45, 2.86), stylus(0.41, 3.01), stylus(0.76, 3.24), light)
      }
      b.tri(
        mark(0, 3.34),
        stylus(0.21, 3.11),
        mark(0, tyrant ? 2.86 : 2.96),
        side < 0 ? accent : light,
        1.36,
        0.88,
      )
    }
  }

  // Broken, progressively shorter terraces along the two rock crescents.
  // Keep the ends near the river flush with the water and all steps low.
  for (const axis of [-PI / 4, (3 * PI) / 4]) {
    for (let row = 0; row < 3; row++) {
      const r = 3.6 + row * 0.5,
        n = 4 - row
      for (let i = -n; i <= n; i++) {
        const a = axis + i * 0.198
        const h = [0.073, 0.15, 0.24][row] * (1 - 0.34 * (i / n) ** 2)
        carve(
          b,
          p,
          2,
          [
            [r, 0, ink],
            [r, h * 0.69, jade],
            [r + 0.07, h, row === 1 ? gilt : marble],
            [r + 0.43, h, (i + row) % 3 ? celadon : marble],
            [r + 0.48, h * 0.76, jade],
            [r + 0.48, 0, ink],
          ],
          a - 0.095,
          a + 0.095,
        )
      }
    }
  }
}

// Tie the surviving arched stones to actual rock faces. A camp gets
// one carved seal. The two pairs of nearest rocks form each grotto.
function landmarks(arena: Arena, art: Garden, p: Point, boss: boolean, color: number) {
  const near = arena.rocks
    .map((rock) => ({
      rock,
      distance: Math.hypot(rock.x - p[0], rock.z - p[2]) - rock.r,
    }))
    .sort((a, b) => a.distance - b.distance)
  for (const { rock, distance } of near.slice(0, boss ? 4 : 1)) {
    // Only the recessed pair has room behind the second step for a fall.
    const a = Math.atan2(p[2] - rock.z, p[0] - rock.x)
    niche(art.at(rock.x, rock.z), [rock.x, 0, rock.z], a, rock.r, color, boss && distance > 4)
  }
}

function camps(arena: Arena, art: Garden) {
  for (const { x, z, kind } of arena.camps) {
    if (kind === 'sprite') continue
    const p: Point = [x, 0, z],
      b = art.at(x, z)
    const boss = kind === 'tyrant' || kind === 'overlord'
    const buff = kind === 'blue' || kind === 'red'
    const accent = campEnamel[kind]
    if (boss || buff) landmarks(arena, art, p, boss, accent)
    if (boss) {
      pit(b, p, kind === 'tyrant')
      continue
    }
    const n = buff ? 8 : 6
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n
      // Leave the lamp wash and combat tells above the rim.
      const h = buff ? 0.047 : 0.038
      carve(
        b,
        p,
        4,
        [
          [2.6, 0, ink],
          [2.52, h, jade],
          [2.43, h, gilt],
          [2.21, h, i % 2 ? marble : celadon],
          [2.08, h, accent],
          [2.02, 0, ink],
        ],
        a + 0.016,
        a + tau / n - 0.016,
      )
      if (!buff || i % 2) continue
      for (const side of [-1, 1]) {
        const at = (u: number, r: number) => offset(p, a + side * u, r, h + 0.012)
        b.quad(at(0.08, 2.27), at(0.14, 2.4), at(0.34, 2.4), at(0.17, 2.34), accent)
        b.tri(at(0, 2.51), at(0.09, 2.33), at(0, 2.16), side < 0 ? gilt : light)
      }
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
        lotus(b, lift(q, 0.24), 6, 0.44, 0.25, accent)
      }
    }
  }
}

// Extend the marble to the fountains. The movement path begins at the
// crystal, so using it as the edge would leave two bare rectangles.
export function causewayRoad(arena: Arena) {
  const [west, east] = arena.bases
  return [{ x: west.x - 0.8, z: west.z }, ...arena.roads.mid!, { x: east.x + 0.8, z: east.z }]
}
const arcSteps = 32
export function causewayRim(arena: Arena) {
  const route = causewayRoad(arena)
  const edge: Vec[] = []
  for (const side of [-1, 1]) {
    const order = side === -1 ? route : route.slice().reverse()
    for (const { x, z } of order.slice(1, -1)) edge.push({ x, z: z + side * 4.21 })
    const end = order.at(-1)!
    for (let i = 0; i <= arcSteps; i++) {
      const a = (PI * i) / arcSteps
      edge.push({ x: end.x - side * 4.21 * Math.sin(a), z: end.z + side * 4.21 * Math.cos(a) })
    }
  }
  return edge
}

// Each span has two shallow scalloped bays, with a stepped stone sill
// and gold edging above the water. Round both ends back into the lagoon.
function causeway(arena: Arena, art: Garden) {
  const route = causewayRoad(arena)
  for (const side of [0, 1]) {
    const { x, z } = side ? route.at(-1)! : route[0]
    const start = side ? -PI / 2 : PI / 2
    carve(
      art.at(x, z),
      [x, 0, z],
      arcSteps,
      [
        [4.49, 0, ink],
        [4.38, 0.09, ink],
        [4.3, 0.16, jade],
        [4.34, 0.2, bronze],
        [4.22, 0.24, gilt],
        [4.03, 0.24, marble],
        [3.93, 0.2, celadon],
        [3.81, 0.08, jade],
        [3.68, 0, gilt],
      ],
      start,
      start + PI,
    )
  }
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      d = route[i]
    for (const side of [-1, 1]) {
      const b = art.at((a.x + d.x) / 2, (a.z + d.z) / 2 + side * 4)
      const point = (t: number, r: number, h: number): Point => [
        a.x + (d.x - a.x) * t,
        h,
        a.z + (d.z - a.z) * t + side * r,
      ]
      const station = (t: number) => {
        const flare = (1 - cos(t * 4 * PI)) / 2
        return [
          point(t, 4.49 + 0.32 * flare, 0),
          point(t, 4.38 + 0.31 * flare, 0.09),
          point(t, 4.3 + 0.29 * flare, 0.16),
          point(t, 4.34 + 0.27 * flare, 0.2),
          point(t, 4.22 + 0.24 * flare, 0.24),
          point(t, 4.03, 0.24),
          point(t, 3.93, 0.2),
          point(t, 3.81, 0.08),
          point(t, 3.68, 0),
        ]
      }
      const tints = [ink, jade, bronze, gilt, marble, celadon, jade, gilt]
      let prev = station(0)
      for (let j = 1; j <= 12; j++) {
        const next = station(j / 12)
        for (let k = 0; k < tints.length; k++)
          b.quad(
            prev[k],
            next[k],
            next[k + 1],
            prev[k + 1],
            tints[k],
            k < 4 ? 0.63 : 1.09,
            k < 4 ? 1.12 : 0.84,
          )
        prev = next
      }
      for (const t of [0.25, 0.75]) {
        const seal = (u: number, r: number, h: number) => point(t + u / (d.x - a.x), r, h)
        for (const dir of [-1, 1]) {
          const heel = seal(0, 3.95, 0.24),
            wing = seal(dir * 0.54, 4.24, 0.24)
          const top = seal(0, 4.31, 0.34),
            end = seal(0, 4.7, 0.18)
          b.tri(heel, wing, top, dir > 0 ? jade : ink, 0.7, 1.36)
          b.tri(end, wing, top, gilt, 0.8, 1.12)
          b.tri(end, wing, seal(0, 4.7, 0), bronze, 0.89, 0.43)
          b.extra().tri(seal(0, 4.13, 0.31), seal(dir * 0.13, 4.29, 0.34), seal(0, 4.5, 0.28), light)
        }
      }
    }
  }

  // Leave the moving glyph and its two live arcs entirely on the flat
  // jade stone. A single low four-lobed setting frames the pickup.
  for (const { x, z } of arena.runes) {
    const b = art.at(x, z),
      p: Point = [x, 0, z]
    carve(b, p, 40, [
      [1.57, 0, bronze],
      [1.48, 0.043, celadon],
      [1.25, 0.043, marble],
      [1.16, 0.043, gilt],
      [1.02, 0.021, ink],
      [0, 0.018, 0x387369],
    ])
    for (let i = 0; i < 4; i++) {
      const a = (i * PI) / 2
      for (const side of [-1, 1]) {
        const petal = (r: number, w: number, h: number) => offset(offset(p, a, r, h), a + PI / 2, side * w)
        const root = petal(1.18, 0, 0.053),
          spine = petal(1.64, 0, 0.053),
          tip = petal(2.18, 0, 0.018)
        const rim = petal(1.66, 0.38, 0.052),
          edge = petal(1.64, 0.51, 0.05)
        b.tri(root, spine, rim, side > 0 ? celadon : jade)
        b.tri(tip, spine, rim, side > 0 ? celadon : jade, 1.36, 1)
        b.tri(root, rim, edge, bronze)
        b.tri(tip, rim, edge, gilt)
      }
    }
  }
}

// Place the whole gate beyond the fountain so the tall silhouette never
// crosses the spawn point, including when the camera turns with the team.
function sanctuary(art: Garden, p: Point, angle: number, team: number, duel: boolean) {
  const b = art.at(p[0], p[2])
  const point = (u: number, y: number, v: number) => offset(offset(p, angle, v, y), angle + PI / 2, u)
  const enamel = team ? 0xca4734 : 0x246baa
  const radius = duel ? 2.29 : 2.98
  carve(b, p, 24, [
    [radius + 0.35, 0, ink],
    [radius + 0.26, 0.11, jade],
    [radius + 0.17, 0.16, celadon],
    [radius + 0.1, 0.33, ink],
    [radius + 0.16, 0.38, gilt],
    [radius, 0.42, marble],
    [radius - 0.36, 0.42, celadon],
    [radius - 0.47, 0.42, gilt],
    [0, 0.42, marble],
  ])
  // A gilt water lily faces the fountain from the edge of the landing.
  const flower = point(0, 0.41, -radius + 0.54)
  lotus(b, flower, 10, 1.05, 0.52, marble)
  lotus(b, lift(flower, 0.06), 8, 0.8, 0.77, gilt, PI / 8)
  carve(b, flower, 10, [
    [0.23, 0, ink],
    [0.35, 0.46, enamel],
    [0.29, 0.7, gilt],
    [0.19, 0.82, light],
    [0, 0.85, light],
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
      for (const u of [-1.7, 1.7])
        b.quad(point(u, 0, v), point(u, 0, v + 0.31), point(u, y, v + 0.31), point(u, y, v), jade, 0.46, 0.93)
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
      [0.29, 0.21, gilt],
      [0.33, 0.39, 0xff8c16],
      [0.3, 0.6, 0xffdc76],
      [0.19, 0.71, 0xffab32],
      [0.06, 0.76, gilt],
      [0.04, 1.71, ink],
    ])
    // Lacquer brackets widen in steps from each column to the eaves.
    for (let j = 0; j < 3; j++) {
      const u = side * (duel ? 1.76 : 2.05)
      const r = 0.4 + j * 0.19,
        y = 2.83 + 0.17 * j
      const w = 0.41 + 0.24 * j
      for (const dir of [-1, 1]) {
        b.quad(
          point(u - r, y, w * dir),
          point(u + r, y, w * dir),
          point(u + r, y + 0.17, w * dir),
          point(u - r, y + 0.17, w * dir),
          j === 1 ? gilt : lacquer,
        )
        b.quad(
          point(u + dir * r, y, -w),
          point(u + dir * r, y, w),
          point(u + dir * r, y + 0.17, w),
          point(u + dir * r, y + 0.17, -w),
          j === 1 ? gilt : enamel,
        )
      }
      b.quad(point(u - r, y, -w), point(u - r, y, w), point(u + r, y, w), point(u + r, y, -w), ink)
    }
  }
  b.quad(point(-2.63, 2.9, 0), point(2.63, 2.9, 0), point(2.63, 3.39, 0), point(-2.63, 3.39, 0), ink)
  // A hip roof has visible tiles even when the camera looks straight
  // along the ridge in Duel. All four slopes meet on the same swept ribs.
  function roof(y: number, w: number, depth: number) {
    for (const end of [false, true])
      for (const side of [-1, 1]) {
        const tile = (t: number, f: number, lip = 0) => {
          const u = end ? side : t
          const v = end ? t : side
          const rise = 0.72 * (1 - f) ** 2 + 0.13 * u ** 4 + 0.43 * (u * v * f) ** 4
          return point(u * w * (0.54 + f * 0.46), y + depth * (rise + lip), v * f * depth)
        }
        const count = end ? 8 : 16
        for (let i = 0; i < count; i++) {
          const a = (2 * i) / count - 1,
            d = (2 * (i + 1)) / count - 1
          const corner = i === 0 || i === count - 1
          for (const [f, g, color] of [
            [0, 0.12, gilt],
            [0.12, 0.42, ink],
            [0.42, 0.92, i % 2 ? 0x17665e : 0x28776b],
            [0.92, 1, gilt],
          ]) {
            const tint = corner ? bronze : color
            if (end && f === 0) b.tri(tile(a, 0), tile(a, g), tile(d, g), tint, 1.16, 0.78)
            else b.quad(tile(a, f), tile(d, f), tile(d, g), tile(a, g), tint, 0.81, 1.16)
            if (f > 0 && g < 1) {
              const inset = (t: number) => tile((a + d) / 2, t, corner ? 0.058 : 0.026)
              const rib = b.extra()
              for (const u of [a, d])
                rib.quad(tile(u, f), inset(f), inset(g), tile(u, g), corner ? gilt : color, 0.83, 1.16)
            }
          }
          b.quad(tile(a, 1), tile(d, 1), tile(d, 1, -0.055), tile(a, 1, -0.055), gilt, 1.34, 0.87)
          b.quad(
            tile(a, 1, -0.055),
            tile(d, 1, -0.055),
            tile(d, 1, -0.145),
            tile(a, 1, -0.145),
            lacquer,
            0.93,
            0.43,
          )
          b.tri(point(0, y - 0.14 * depth, 0), tile(a, 1, -0.145), tile(d, 1, -0.145), ink, 0.43, 0.92)
        }
      }
  }
  roof(3.28, 3.65, 1.84)
  carve(b, point(0, 3.7, 0), 8, [
    [1.34, 0, ink],
    [1.23, 0.66, lacquer],
    [1.21, 1.02, enamel],
    [1.38, 1.11, gilt],
    [0, 1.11, ink],
  ])
  roof(4.84, 2.17, 1.27)
  const crown = point(0, 5.69, 0)
  lotus(b, crown, 8, 0.68, 0.48, gilt)
  carve(b, crown, 10, [
    [0.21, 0, bronze],
    [0.29, 0.31, light],
    [0.23, 0.5, gilt],
    [0, 0.66, light],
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
      if (duel) banners.push({ x: x + sign * 2.67, z: z + side * 3.21, team, side: sign })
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
