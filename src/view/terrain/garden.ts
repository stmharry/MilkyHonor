import * as THREE from 'three'
import type { Circle, Unit } from '../../sim/types.ts'
import { Brush, gardenMaterials } from './grove.ts'

export const tau = Math.PI * 2
export function sampler(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
export type Point = [number, number, number]
const { sin, cos } = Math
export const offset = ([x, y, z]: Point, a: number, r: number, h = 0): Point => [
  x + r * cos(a),
  y + h,
  z + r * sin(a),
]
export const lift = ([x, y, z]: Point, h: number): Point => [x, y + h, z]
const colors = new Map<number, THREE.Color>()
function dye(tint: number) {
  let color = colors.get(tint)
  if (!color) colors.set(tint, (color = new THREE.Color(tint)))
  return color
}

// Flat masonry and smooth foliage share one interleaved strip. Motion
// selects water (<0), still solids (0), wind (0..1) or brush (>=2).
const stride = 10
export class Batch {
  // A single growable typed array keeps the build-time heap close to
  // the size of the uploaded vertex data, even in a full classic arena.
  private data = new Float32Array(stride * 1024)
  private count = 0
  private cover?: Batch
  private detail?: Batch
  groundCover(): Batch {
    return (this.cover ??= new Batch())
  }
  extra(): Batch {
    return (this.detail ??= new Batch())
  }
  vertex(p: Point, c: number, scale: number, m: number, normal?: Point) {
    const rgb = dye(c)
    const i = this.count
    if (i === this.data.length) {
      const larger = new Float32Array(i * 2)
      larger.set(this.data)
      this.data = larger
    }
    this.data[i] = p[0]
    this.data[i + 1] = p[1]
    this.data[i + 2] = p[2]
    this.data[i + 3] = rgb.r * scale
    this.data[i + 4] = rgb.g * scale
    this.data[i + 5] = rgb.b * scale
    this.data[i + 6] = m
    if (normal) this.data.set(normal, i + 7)
    this.count += stride
  }
  tri(a: Point, b: Point, c: Point, color: number, base = 1, top = base, m = 0, n = m) {
    this.vertex(a, color, base, m)
    this.vertex(b, color, top, n)
    this.vertex(c, color, top, n)
  }
  quad(a: Point, b: Point, c: Point, d: Point, color: number, base = 1, top = base, m = 0, n = m) {
    this.tri(a, d, c, color, base, top, m, n)
    this.tri(c, b, a, color, top, base, n, m)
  }
  static strip(material: THREE.Material, cells: Batch[]) {
    const g = new THREE.BufferGeometry()
    // A row is contiguous from west to east. At full detail a moving camera
    // can draw all the intersecting cells with one range and no index buffer.
    let length = 0
    for (const cell of cells)
      length +=
        cell.count + (cell.cover?.count ?? 0) + (cell.detail?.count ?? 0) + (cell.cover?.detail?.count ?? 0)
    const data = new Float32Array(length)
    const spans: { start: number; end: number; bounds: THREE.Box3 }[] = []
    let offset = 0
    const point = new THREE.Vector3()
    for (const cell of cells) {
      const start = offset / stride
      const bounds = new THREE.Box3()
      // Adjacent essential ranges touch in pairs. Battery can draw both in
      // a single group, and the draw range still trims the outermost cell.
      const essential = (cell.count + (cell.cover?.count ?? 0)) / stride
      const extra = ((cell.detail?.count ?? 0) + (cell.cover?.detail?.count ?? 0)) / stride
      const left = spans.length % 2 === 0
      if (essential) {
        const base = start + (left ? extra : 0)
        const last = g.groups.at(-1)
        if (last && last.start + last.count === base) last.count += essential
        else g.addGroup(base, essential, 0)
      }
      const parts = left
        ? [cell.detail, cell.cover?.detail, cell, cell.cover]
        : [cell, cell.cover, cell.detail, cell.cover?.detail]
      for (const part of parts) {
        if (!part) continue
        data.set(part.data.subarray(0, part.count), offset)
        offset += part.count
      }
      if (offset === start * stride) continue
      for (let i = start * stride; i < offset; i += stride) bounds.expandByPoint(point.fromArray(data, i))
      // Include wind and parting, then the footprint of elevated casters
      // projected down the field key (-23, 37, 15) to the playing surface.
      bounds.expandByScalar(0.9)
      bounds.min.y = Math.min(0, bounds.min.y)
      const height = bounds.max.y - bounds.min.y
      bounds.max.x += 0.63 * height
      bounds.min.z -= 0.41 * height
      spans.push({ start, end: offset / stride, bounds })
    }
    const buffer = new THREE.InterleavedBuffer(data, stride)
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
    g.setAttribute('color', new THREE.InterleavedBufferAttribute(buffer, 3, 3))
    g.setAttribute('motion', new THREE.InterleavedBufferAttribute(buffer, 1, 6))
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3()
    for (let i = 0; i < length; i += 3 * stride) {
      if (data[i + 7] || data[i + 8] || data[i + 9]) continue
      THREE.Triangle.getNormal(
        a.fromArray(data, i),
        b.fromArray(data, i + stride),
        c.fromArray(data, i + 2 * stride),
        point,
      )
      for (let j = i; j < i + 3 * stride; j += stride) point.toArray(data, j + 7)
    }
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(buffer, 3, 7))
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>(g, material)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.castShadow = true
    return { mesh, spans }
  }
}

export function garden(clock: { value: number }) {
  const random = sampler(721)
  const brush = new Brush()
  const pick = (palette: number[]) => palette[Math.floor(random() * palette.length)]
  const rows = new Map<number, Map<number, Batch>>()
  const islands: Circle[] = []
  function at(x: number, z: number) {
    // Align the split with the 16 m centreline of the narrow arena, so
    // each parapet and the islands behind it share a row.
    const row = Math.floor((z + 8) / 24)
    const column = Math.floor((x + 4) / 20)
    let cells = rows.get(row)
    if (!cells) rows.set(row, (cells = new Map()))
    let b = cells.get(column)
    if (!b) cells.set(column, (b = new Batch()))
    return b
  }

  // Rounded boughs, clipped tea and the lower shrubs use the same curved
  // profile. Shared normals roll the light across each shoulder, while the
  // changing radius and slight tilt break up the outline in plan view.
  function crown(
    b: Batch,
    p: Point,
    angle: number,
    r: number,
    h: number,
    width: number,
    shade: number,
    sun: number,
    sides: number,
    light = 1,
  ) {
    type Sample = [Point, number, number, number, Point]
    const x = cos(angle),
      z = sin(angle)
    const foot: Sample = [p, shade, light * 0.48, 0.01, [0, -1, 0]]
    const tip: Sample = [offset(p, angle, 0.09 * r, h), sun, light * 1.12, 0.15, [0, 1, 0]]
    const shoulder: Sample[] = [],
      rim: Sample[] = [],
      cap: Sample[] = []
    for (let i = 0; i < sides; i++) {
      const a = ((i + random() * 0.19) * tau) / sides
      const u = cos(a),
        v = sin(a)
      const k = r * (0.92 + 0.14 * random())
      const dx = k * (u * x - v * z * width)
      const dz = k * (u * z + v * x * width)
      const slope = 0.065 * u + random() * 0.09 - 0.045
      const sample = (size: number, y: number, ny: number, tint: number, gain: number): Sample => {
        const radial = Math.sqrt(1 - ny * ny)
        return [
          [p[0] + dx * size, p[1] + h * (y + slope * size), p[2] + dz * size],
          tint,
          gain * light,
          0.01 + 0.14 * y,
          [(u * x - (v * z) / width) * radial, ny, (u * z + (v * x) / width) * radial],
        ]
      }
      if (sides >= 8) shoulder.push(sample(0.79, 0.19, -0.72, shade, 0.76))
      rim.push(sample(1, 0.44, 0.04, shade, 1.04))
      cap.push(sample(0.71, 0.82, 0.76, sun, 0.88 + 0.13 * random()))
    }
    const join = (first: Sample, second: Sample, third: Sample) => {
      b.vertex(...first)
      b.vertex(...second)
      b.vertex(...third)
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      if (shoulder.length) {
        join(foot, shoulder[i], shoulder[j])
        join(shoulder[i], rim[i], rim[j])
        join(rim[j], shoulder[j], shoulder[i])
      } else join(foot, rim[i], rim[j])
      join(rim[i], cap[i], cap[j])
      join(cap[j], rim[j], rim[i])
      join(tip, cap[j], cap[i])
    }
  }

  // Recessed foot, a weathered bevel and a tilted shelf of pale stone.
  function mass(
    b: Batch,
    p: Point,
    r: number,
    h: number,
    tint: number,
    cap: number,
    rounded = false,
    sides = 7,
  ) {
    const phase = random() * tau
    if (rounded) return crown(b, p, phase, r, h, 0.88, tint, cap, Math.max(6, sides))
    const base: Point[] = [],
      rim: Point[] = [],
      top: Point[] = []
    const peak = offset(p, phase, 0.16 * r, h)
    for (let i = 0; i < sides; i++) {
      const a = phase + (tau * (i + 0.28 * random())) / sides,
        w = r * (0.82 + 0.23 * random())
      base.push(offset(p, a, w * 0.97))
      rim.push(offset(p, a, w, h * (0.66 + 0.18 * random())))
      top.push(offset(peak, a, w * 0.73, -Math.min(h, r) * (0.04 + 0.13 * random())))
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides,
        f = 0.8 + 0.28 * random()
      b.quad(base[i], base[j], rim[j], rim[i], tint, f * 0.38, f)
      b.quad(rim[i], rim[j], top[j], top[i], tint, f * 0.8, f * 1.18)
      b.tri(peak, top[j], top[i], cap, 1.12, f)
    }
  }
  function stem(b: Batch, p: Point, end: Point, r: number, s: number, c: number, sides = 5) {
    // Cut across the branch axis even when a pine elbow runs horizontally.
    const dx = end[0] - p[0],
      dy = end[1] - p[1],
      dz = end[2] - p[2]
    const angle = Math.atan2(dz, dx)
    const tilt = Math.atan2(Math.hypot(dx, dz), dy)
    const ring = (q: Point, radius: number, a: number) =>
      offset(
        offset(q, angle, radius * cos(a) * cos(tilt), -radius * cos(a) * sin(tilt)),
        angle + Math.PI / 2,
        radius * sin(a),
      )
    for (let i = 0; i < sides; i++) {
      const a = (i * tau) / sides,
        d = ((i + 1) * tau) / sides
      b.quad(ring(p, r, a), ring(p, r, d), ring(end, s, d), ring(end, s, a), c, 0.6, 1)
    }
  }
  function leaf(
    b: Batch,
    p: Point,
    a: number,
    l: number,
    w: number,
    h: number,
    tint: number,
    wind = 0,
    base = 0,
  ) {
    const middle = offset(p, a, l * 0.48, h * 0.76 + 0.06 * l)
    const u = offset(middle, a + Math.PI / 2, w),
      v = offset(middle, a - Math.PI / 2, w)
    const tip = offset(p, a, l, h)
    const flex = base + (wind - base) * 0.48
    b.tri(p, u, v, tint, 0.42, 0.94, base, flex)
    b.tri(tip, v, u, tint, 1.21, 0.94, wind, flex)
  }
  function bloom(b: Batch, p: Point, r: number, color: number, wind = 0) {
    const center = lift(p, 0.48 * r)
    for (let i = 0; i < 5; i++) {
      const a = (i * tau) / 5,
        q = offset(p, a, r, 0.4 * r)
      b.tri(p, offset(q, a + 1.57, 0.44 * r), offset(q, a - 1.57, 0.44 * r), color, 0.72, 1.15, wind)
    }
    b.tri(
      offset(center, 0, r * 0.39),
      offset(center, 2.1, r * 0.39),
      offset(center, 4.2, r * 0.39),
      0xffcd4b,
      1,
      1,
      wind,
    )
  }
  function tuft(x: number, y: number, z: number, s: number, flowers: boolean) {
    const b = at(x, z).groundCover(),
      p: Point = [x, y, z],
      phase = random() * tau
    for (let i = 0; i < 8; i++) {
      const size = s * (0.45 + 0.54 * random())
      leaf(
        b,
        p,
        phase + i * 2.4,
        size,
        0.18 * size,
        size * (0.44 + random()),
        pick([0x57ae70, 0x338c69, 0x94c951, 0xb9da62]),
        0.24,
      )
    }
    if (flowers) {
      const color = pick([0xfffae2, 0xffb267, 0xff92a6, 0xfffbca])
      for (let i = 0; i < 3; i++) {
        const q = offset(p, i * 2.1, 0.33 * s, s * (0.64 + random() * 0.32))
        b.tri(p, q, offset(q, 0, 0.024), 0x468353, 0.5, 0.95, 0, 0.2)
        bloom(b, q, s * (0.17 + 0.14 * random()), color, 0.2)
      }
    }
  }
  // A curved rib supports alternating leaflets. The terminal pair is
  // small and pale, so even a short frond has a legible drooping tip.
  function fern(b: Batch, p: Point, angle: number, size: number) {
    for (let j = -1; j <= 1; j++) {
      const a = angle + 0.88 * j
      const s = size * (1 - 0.2 * Math.abs(j))
      let last = p
      for (let i = 1; i <= 5; i++) {
        const u = i * 0.2
        const q = offset(p, a, s * u, s * u * (1.78 - 1.39 * u))
        const m = (i - 1) * 0.054,
          n = i * 0.054
        b.quad(last, offset(last, a + 1.57, 0.026), offset(q, a + 1.57, 0.026), q, 0x54834b, 0.78, 1, m, n)
        for (const side of [-1, 1]) {
          const w = s * (0.33 - 0.19 * u)
          leaf(
            b,
            q,
            a + side * (1.36 - 0.71 * u),
            w,
            w * 0.32,
            w * 0.23,
            i < 4 ? 0x409360 : 0x91bb4f,
            n + 0.06,
            n,
          )
        }
        last = q
      }
    }
  }

  function vine(b: Batch, p: Point, length: number, phase: number, angle: number) {
    let q = p
    const side = angle + Math.PI / 2
    for (let i = 1; i <= length / 0.14; i++) {
      const next = offset(offset(p, angle, 0.046 * i, -0.14 * i), side, 0.11 * sin(phase + i * 0.71))
      const m = 0.018 * (i - 1),
        n = 0.018 * i
      b.quad(
        offset(q, side, 0.024),
        offset(q, side, -0.024),
        offset(next, side, -0.024),
        offset(next, side, 0.024),
        0x39614b,
        0.76,
        1,
        m,
        n,
      )
      const size = (0.29 + 0.07 * random()) * (1 - (0.42 * i * 0.14) / length)
      leaf(
        b,
        next,
        angle + (i % 2 ? 1.12 : -1.12),
        size,
        size * 0.42,
        -0.16,
        pick([0x3c864b, 0x77ae44, 0x9ebf50]),
        n + 0.13,
        n,
      )
      if (i % 8 === 4) bloom(b, next, 0.094, 0xffefc6, n)
      q = next
    }
  }
  // The lower boughs of a trained pine spread horizontally. Flowering
  // branches lift into denser, overlapping clouds around the central fork.
  const palettes = [
    [0x123e3a, 0x276748, 0x5e994c, 0x97bf52],
    [0x133941, 0x145c52, 0x29856a, 0x75b76a],
    [0x763536, 0xb64940, 0xe57955, 0xffb475],
    [0x8b4416, 0xc47515, 0xeaa322, 0xffc845],
    [0x824052, 0xbe5767, 0xee8f92, 0xffc6b1],
  ]
  function tree(p: Point, s: number, theme: number) {
    const b = at(p[0], p[2]),
      fine = b.extra()
    const [deep, shade, sun, fresh] = palettes[theme]
    const pine = theme < 2,
      a = random() * tau
    const bend = offset(p, a, 0.22 * s, 0.54 * s)
    const fork = offset(bend, a + 2.52, 0.32 * s, 0.51 * s)
    stem(b, lift(p, -0.16 * s), bend, 0.24 * s, 0.14 * s, 0x533635, 7)
    stem(b, bend, fork, 0.15 * s, 0.09 * s, 0x794836)
    for (let i = 0; i < 6; i++) {
      const angle = a + 2.4 * i
      const rise = pine ? 0.7 + 0.216 * i : 0.83 + 0.154 * i
      const reach = i === 5 ? 0.08 : pine ? 0.9 - 0.09 * i : 0.72 - 0.034 * i
      const q = offset(p, angle, reach * s, rise * s)
      const elbow = offset(q, angle, -0.23 * s, -0.23 * s)
      stem(b, i < 3 ? bend : fork, offset(elbow, angle, 0.04 * s), 0.102 * s, 0.062 * s, 0x543931)
      stem(b, lift(elbow, -0.045 * s), lift(q, 0.14 * s), 0.068 * s, 0.036 * s, 0x724332)
      const r = (0.74 + 0.14 * random()) * s
      const h = r * (pine ? 0.66 : 1.06)
      const light = 0.74 + 0.055 * i
      crown(b, q, angle, r, h, pine ? 0.76 : 0.93, i < 2 ? deep : shade, sun, 9, light)
      // A differently sized pair of scallops meets the main shoulder.
      // Keep the larger one on battery, including the projecting silhouette.
      for (const side of [-1, 1]) {
        const t = angle + side * (1.05 + 0.42 * random())
        const size = side < 0 ? 0.62 : 0.48
        const bud = offset(q, t, r * (pine ? 0.49 : 0.61), h * (0.12 + random() * 0.25))
        crown(
          side < 0 ? b : fine,
          bud,
          t,
          size * r,
          h * size * 1.11,
          0.87,
          shade,
          side < 0 ? sun : fresh,
          7,
          light,
        )
      }
      const crest = offset(q, angle + 2.4, r * 0.21, h * 0.6)
      crown(fine, crest, angle, r * 0.51, h * 0.48, 0.85, sun, fresh, 6, light)
      // Accent only the exposed crests. The crown itself carries the colour.
      for (let j = 0; j < 3; j++) {
        const t = angle + (j - 1) * 0.86
        const base = offset(q, t, 0.56 * r, 0.77 * h)
        if (pine) {
          for (let k = -1; k <= 1; k++)
            leaf(fine, base, t + k * 0.61, r * 0.29, 0.065 * r, 0.17 * r, fresh, 0.29)
        } else if (theme === 3) {
          // Two folded lobes and a cleft in each ginkgo fan.
          const notch = offset(base, t, 0.24 * r, 0.13 * r)
          for (const side of [-1, 1]) {
            const end = offset(base, t + side * 0.34, 0.31 * r, 0.19 * r)
            fine.tri(base, notch, end, fresh, 0.64, 1.05, 0.12, 0.28)
            fine.tri(base, end, offset(base, t + side * 0.78, 0.26 * r, 0.11 * r), fresh, 0.7, 0.92, 0.12, 0.28)
          }
        } else {
          bloom(fine, lift(base, 0.09 * h), r * 0.156, fresh, 0.13)
        }
      }
    }
  }

  // A broken limestone face follows the blocking circle at ankle height.
  // The upper ledge drifts toward the high side and erodes into a saddle.
  // Using the same angles for each course seals the gaps between layers.
  function limestone(b: Batch, p: Point, r: number, h: number, tea: boolean, outside = false) {
    const phase = random() * tau
    const n = 15
    const foot: Point[] = [],
      step: Point[] = [],
      ledge: Point[] = [],
      shoulder: Point[] = [],
      lip: Point[] = [],
      cap: Point[] = []
    const lean = 0.06 + 0.11 * random()
    const shift = offset(p, phase, lean * r)
    const stone = pick([0x7e9b96, 0x799498, 0x8a9c90, 0x98a998])
    const moss = pick([0x689449, 0x5e9054, 0x759944, 0x86a951])
    const split = 0.27 + 0.18 * random()
    for (let i = 0; i < n; i++) {
      const a = phase + ((i + random() * 0.5) * tau) / n
      const d = cos(a - phase)
      const erosion = 0.5 + 0.5 * sin(3 * a + phase)
      const top = 0.8 + d * 0.14 + random() * 0.1
      const k = r * (0.94 + 0.045 * random())
      foot.push(offset(p, a, k * 1.025))
      step.push(offset(p, a, k * (0.94 + 0.07 * erosion), (split + 0.085 * d) * h))
      ledge.push(offset(p, a, k * (0.79 + 0.15 * erosion), (split + 0.11 * d + 0.06) * h))
      const radius = k * (0.65 + 0.18 * random() + 0.065 * erosion - lean * d)
      // A projecting seam catches sunlight. Let the high side rise in
      // long planes and break the lower side into short receding facets.
      shoulder.push(offset(shift, a, radius + (0.04 + 0.06 * erosion) * r, (top - 0.129) * h))
      lip.push(offset(shift, a, radius, (top - 0.075) * h))
      cap.push(offset(shift, a, radius * (0.72 + 0.18 * random()), top * h))
    }
    const peak = lift(shift, h)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const light = 0.67 + 0.45 * random()
      const green = (i + 3) % 7 < 4 || tea
      b.quad(foot[i], foot[j], step[j], step[i], stone, 0.31, light)
      b.quad(step[i], step[j], ledge[j], ledge[i], green ? moss : 0xd2ceaa, light, light * 0.58)
      b.quad(ledge[i], ledge[j], shoulder[j], shoulder[i], stone, light * 0.49, light * 1.19)
      b.quad(shoulder[i], shoulder[j], lip[j], lip[i], green ? 0x86a277 : 0xc3c5ad, light, light * 1.13)
      b.quad(lip[i], lip[j], cap[j], cap[i], green ? 0x618c55 : 0xc1c6ab, light * 0.7, light * 1.14)
      b.tri(peak, cap[j], cap[i], green ? moss : 0xa5b587, 0.58, light)
      if (green && i % 3 === 1) {
        const angle = Math.atan2(ledge[i][2] - p[2], ledge[i][0] - p[0])
        fern(b.extra(), ledge[i], angle, Math.min(0.8, r * 0.32))
        crown(b.extra(), lift(cap[i], -0.08 * h), angle, r * 0.19, h * 0.16, 0.83, 0x406849, moss, 7)
      }
      if (green && i % 3 === 0) {
        const q = shoulder[i]
        const length = Math.min(outside ? 2.2 : 1.45, (q[1] - p[1]) * 0.85)
        vine(outside ? b : b.extra(), q, length, i, Math.atan2(q[2] - p[2], q[0] - p[0]))
      }
    }
    // Curved rows of tea follow the sunny side of the steepest slopes.
    // Each row has a dark recess, individual plucked crowns and a gold edge.
    if (tea) {
      for (let row = 0; row < 2; row++) {
        const line = offset(shift, phase + Math.PI, r * (0.19 + row * 0.31), h * (0.88 - row * 0.14))
        const tint = row ? 0x458657 : 0x4e9850
        for (let i = -3; i <= 3; i++) {
          const q = offset(line, phase + Math.PI / 2, r * i * 0.156)
          const root = offset(q, phase, r * i * i * 0.023, -h * (0.14 + i * i * 0.007))
          mass(b, root, r * 0.134, h * (0.32 + 0.07 * random()), tint, row ? 0x95c74b : 0xc7d957, true, 5)
        }
      }
    }
    return shift
  }

  function rock({ x, z, r }: Circle, index: number) {
    const b = at(x, z),
      h = Math.min(1.68, 0.46 * r + 0.4) * (0.78 + 0.33 * random())
    const tea = index % 5 === 2
    const center: Point = [x, -0.12, z]
    const high = limestone(b, center, r, h + 0.12, tea)
    const theme = [1, 3, 0, 1, 0, 4, 1, 0, 3, 0, 1, 2][index % 12]
    const side = random() * tau
    const summit = offset(high, side, r * 0.17, h * 0.91)
    if (tea || index % 4 !== 2)
      tree(summit, Math.min(1.2, r * (0.37 + random() * 0.18)) * (tea ? 0.67 : 1), theme)
    else {
      mass(b, lift(summit, -0.16), r * 0.41, h * 0.67, 0x748d87, 0xb0c7a1, false, 6)
      tuft(summit[0], summit[1] + h * 0.45, summit[2], 0.52, true)
    }
    // Lean slabs and tufts against the foot. Their outside edge still
    // reads as the same collision circle, with a different skyline above.
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6 + side + random() * 0.36
      const s = r * (0.21 + 0.22 * random())
      const p = offset(center, a, r - 0.94 * s)
      const rise = (i === 1 || i === 3 ? 0.72 : 0.27) + 0.36 * random()
      mass(b, p, s, rise * h + 0.1, i % 2 ? 0x718c8a : 0x99a69a, i % 2 ? 0x9fbf66 : 0xd3d3b5, false, 6)
      if (i % 2 === 0) {
        const toe = offset(center, a + 0.26, r * 0.92)
        tuft(toe[0], 0.02, toe[2], Math.min(0.61, 0.26 * r), i === 0)
      } else if (i === 3 && !tea) {
        const q = lift(p, rise * h * 0.9)
        mass(b, q, s * 0.93, s * 0.63, 0x285e51, 0x88b553, true)
      }
    }
  }
  function grass(circle: Circle) {
    const { x, z, r } = circle
    const b = at(x, z).groundCover()
    const root = brush.patch(circle)
    // A jittered spiral fills the interior evenly. A broken ring just inside
    // the sight boundary closes sparse edges without spilling into the lane.
    const count = Math.ceil(Math.PI * r * r * 4.9)
    const rim = Math.ceil((tau * r) / 0.33)
    const phase = random() * tau
    for (let i = 0; i < count + rim; i++) {
      const edge = i >= count
      const a = phase + (edge ? ((i - count + random() * 0.42) * tau) / rim : 2.4 * i + 0.16 * random())
      const d = edge ? 0.94 + 0.04 * random() : 0.89 * Math.sqrt((i + random()) / count)
      const p = offset([x, 0.004, z], a, d * (r - 0.08))
      const id = root(p[0], p[2])
      const sun = sin(p[0] * 2.4 + sin(p[2] * 1.5)) + cos(p[2] * 2.8)
      const h = (0.98 + 0.32 * random() + 0.055 * sun) * (1 - 0.19 * d ** 5)
      const color = sun > 0.85 ? 0x82b742 : sun > -0.51 ? 0x46a454 : 0x20805b
      for (let j = 0; j < 5; j++) {
        const angle = j * 2.4 + a + 0.32 * random()
        const outward = edge && cos(angle - a) > 0.26
        const spread = (0.26 + random() * 0.18) * (outward ? 0.47 : 1)
        const length = h * (0.77 + random() * 0.33)
        const foot = offset(p, angle, 0.04)
        const mid = offset(p, angle, spread * 0.37, length * 0.59)
        const tip = offset(p, angle + 0.16, spread, length)
        const left = offset(mid, angle + 1.57, 0.107)
        const right = offset(mid, angle - 1.57, 0.107)
        const blades = j < 3 ? b : b.extra()
        blades.quad(
          offset(foot, angle + 1.57, 0.055),
          offset(foot, angle - 1.57, 0.055),
          right,
          left,
          color,
          0.15,
          0.81,
          0,
          id + 0.38,
        )
        blades.tri(tip, right, left, color, 1.47, 0.81, id + 1, id + 0.38)
      }
      if (i % 7 === 0 && !edge) {
        const q = offset(p, -0.53, 0.14, h * 0.88)
        const tip = offset(q, -0.53, 0.18, 0.24)
        b.tri(p, q, offset(q, 1.04, 0.03), 0x8eb850, 0.32, 0.92, 0, id + 0.75)
        b.tri(q, offset(q, 1.04, 0.068, 0.12), tip, 0xbfd564, 0.86, 1.1, id + 0.75, id + 1)
        b.tri(q, tip, offset(q, 1.04, -0.068, 0.12), 0xd4d677, 0.8, 1.09, id + 0.75, id + 1)
      }
    }
  }

  function lily(x: number, z: number, r: number, flower: boolean) {
    const b = at(x, z).groundCover()
    const p: Point = [x, 0.023 + random() * 0.018, z]
    const a = random() * tau
    // Leave a narrow notch in the pad. The green lip curls up from
    // the water, framing the two whorls of ivory and blush petals.
    const edge = (i: number) =>
      offset(p, a + i * 0.48, r * (0.98 + 0.04 * sin(i * 3)), 0.014 + 0.022 * sin(i * 2))
    for (let i = 0; i < 12; i++) {
      const u = edge(i),
        v = edge(i + 1)
      b.tri(p, v, u, i % 2 ? 0x287c57 : 0x358960, 0.56, 1.17)
      b.extra().quad(u, v, lift(v, 0.022), lift(u, 0.022), 0x78b75d, 0.53, 1.04)
    }
    if (!flower) return
    for (let row = 0; row < 2; row++) {
      const petals = row ? 6 : 8
      const length = r * (row ? 0.54 : 0.92),
        height = r * (row ? 0.91 : 0.59)
      const tint = row ? 0xfff5df : 0xfba6af
      for (let i = 0; i < petals; i++) {
        const angle = a + row * 0.38 + (i * tau) / petals
        const spine = offset(p, angle, length * 0.52, height * 0.62)
        const tip = offset(p, angle, length, height)
        for (const side of [-1, 1]) {
          const rim = offset(offset(spine, angle + side * 1.57, r * 0.26), angle, 0.04 * r, -0.19 * height)
          b.tri(p, spine, rim, tint, 0.48, side < 0 ? 0.98 : 0.81)
          b.tri(tip, rim, spine, tint, 1.22, side < 0 ? 0.98 : 0.81)
        }
      }
    }
    crown(b, p, a, 0.29 * r, 0.8 * r, 0.97, 0xd87625, 0xffc445, 6)
  }
  // Across the lagoon the stone narrows to tilted, overlapping spurs.
  // Use a local seed so adding ledges cannot move any plants in the court.
  function ridge(x: number, z: number, radius: number, height: number, distant: boolean) {
    const next = sampler(Math.round(x * 23171 + z * 33641))
    const phase = next() * tau
    const stone = distant ? 0x6e9aa2 : 0x427a7d
    const wash = distant ? 0x92b6b8 : 0x6b9a95
    const stain = distant ? 0x83ac9d : 0x5e9273
    const moss = distant ? 0x9cbaa0 : 0x94b461
    const b = at(x, z)
    const depth = 0.68 + next() * 0.23
    function spire(base: Point, r: number, h: number, angle: number, n: number) {
      const shelves = [
        [0, 1.09, wash],
        [0.25, 0.89, stone],
        [0.37, 0.84, wash],
        [0.43, 0.67, stain],
        [0.46, 0.65, moss],
        [0.76, 0.55, stone],
        [0.88, 0.48, wash],
        [0.94, 0.39, stain],
      ]
      const rings: Point[][] = shelves.map(() => [])
      const lean = 0.13 + next() * 0.25
      for (let i = 0; i < n; i++) {
        const a = ((i + next() * 0.31) * tau) / n
        const edge = 0.84 + next() * 0.28
        const slope = 0.09 * cos(a + 0.74) + 0.09 * (next() - 0.5)
        for (let j = 0; j < shelves.length; j++) {
          const [rise, width] = shelves[j]
          const centre = offset(base, angle, r * lean * rise, h * rise * (1 + slope))
          const w = r * (width + 0.05 * (next() - 0.5)) * edge
          rings[j].push(offset(offset(centre, angle, w * cos(a)), angle + Math.PI / 2, w * depth * sin(a)))
        }
      }
      const cap = offset(base, angle, r * lean, h)
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n,
          gain = 0.82 + 0.2 * next()
        for (let j = 1; j < rings.length; j++) {
          const low = rings[j - 1],
            top = rings[j]
          const val = j === 1 ? 0.61 : j === 5 ? 0.72 : 0.91
          b.quad(low[i], low[k], top[k], top[i], shelves[j][2], gain * val, gain * (j === 3 ? 1.17 : 1.04))
        }
        const roof = rings[rings.length - 1]
        b.tri(cap, roof[k], roof[i], moss, 1.14, gain)
      }
      return cap
    }
    const origin: Point = [x, -0.54, z]
    const top = spire(origin, radius, height + 0.54, phase, 11)
    for (let i = 0; i < 3; i++) {
      const dir = phase + ((i + next() * 0.23) * tau) / 3
      const foot = offset(origin, dir, (0.58 + next() * 0.19) * radius)
      spire(foot, (0.34 + 0.17 * next()) * radius, (0.27 + 0.42 * next()) * height + 0.48, dir + 0.86, 7)
    }
    if (distant || next() < 0.29) return
    // A windswept pine with a broken leader and flat fans of foliage.
    const scale = Math.min(1.56, 0.24 * radius)
    const elbow = offset(top, phase, 0.39 * scale, 0.51 * scale)
    const tip = offset(elbow, phase + 2.32, 0.43 * scale, 0.86 * scale)
    stem(b, lift(top, -0.36), elbow, 0.16 * scale, 0.11 * scale, 0x425756)
    stem(b, elbow, tip, 0.112 * scale, 0.055 * scale, 0x495752)
    for (let i = 0; i < 4; i++) {
      const end =
        i === 3 ? tip : offset(elbow, phase + 2.33 * i, (0.94 - 0.16 * i) * scale, (0.16 + 0.21 * i) * scale)
      if (i !== 3) stem(b, elbow, end, 0.072 * scale, 0.043 * scale, 0x495752)
      const r = scale * (i === 3 ? 0.64 : 0.74)
      const crest = offset(end, phase, 0.12 * r, r * 0.53)
      const radius = (a: number) => r * (0.9 + 0.14 * cos(3 * a) + 0.08 * sin(5 * a))
      const edge = (a: number) => offset(end, a, radius(a), r * (0.1 + 0.122 * cos(a)))
      const shoulder = (a: number) => offset(end, a, radius(a) * 0.76, r * (0.38 + 0.045 * cos(a)))
      for (let j = 0; j < 10; j++) {
        const a = phase + (j * tau) / 10,
          d = a + tau / 10
        b.tri(shoulder(a), shoulder(d), crest, 0x74ab70, 0.81, 1.08)
        b.quad(edge(a), edge(d), shoulder(d), shoulder(a), 0x439364, 0.71, 1.08)
        b.tri(edge(d), edge(a), lift(end, -r * 0.24), 0x27665d, 0.89, 0.53)
      }
    }
  }
  function cliff(x: number, z: number, r: number, h: number, index: number) {
    const p: Point = [x, -0.42, z],
      b = at(x, z)
    const t = pick([0x657e84, 0x6f8e8a, 0x90a496])
    islands.push({ x, z, r })
    limestone(b, p, r, h + 0.42, index % 3 === 1, true)
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + index
      const q = offset(p, a, r * 0.76)
      mass(b, q, r * 0.49, h * (0.47 + 0.41 * random()) + 0.4, t, 0x97b662)
    }
    if (index % 3 !== 1)
      tree([x, h * 0.96, z], Math.min(h * 0.69, r * 0.67, 1.83), [1, 0, 3, 0, 4, 1, 3][index % 7])
  }
  // Short, broken arcs group the impact ripples without another transparent pass.
  function ripple(b: Batch, p: Point, r: number, phase: number) {
    for (let i = 0; i < 16; i++) {
      if (i === 0 || i === 6 || i === 11) continue
      const a = phase + (i * tau) / 16,
        d = a + tau / 16
      b.quad(
        offset(p, a, r),
        offset(p, d, r),
        offset(p, d, r + 0.044),
        offset(p, a, r + 0.044),
        0x94ebe0,
        0.75,
        1,
        -1 - i * 0.1,
        -1.1 - i * 0.1,
      )
    }
  }
  function falls(x: number, z: number, width: number, h: number) {
    const b = at(x, z)
    // Rock ledge rises from the outer lagoon. Bend over the lip in strips,
    // breaking the sheet into separate streamers before it hits the foam.
    islands.push({ x, z: z - 2.8, r: 3.32 })
    mass(b, [x, -0.34, z - 2.8], 3.32, h + 0.44, 0x72928f, 0x8dc46a)
    for (const side of [-1, 1]) {
      cliff(x + side * (width * 0.5 + 1.22), z - 1.5, 1.78, h + 0.41 * random(), side + 1)
      tuft(x + side * width * 0.49, h * 0.98, z - 0.7, 0.54, true)
    }
    const profile = [
      [h + 0.18, -1.92],
      [h + 0.11, -0.25],
      [h, 0.08],
      [h - 0.24, 0.37],
      [h * 0.59, 0.65],
      [0.045, 0.79],
    ]
    const strips = 23
    for (let i = 0; i < strips; i++) {
      const left = x + width * (i / strips - 0.5),
        right = left + width / strips + 0.018
      const c = pick([0xa4f8f4, 0x55cdda, 0x40b3c2, 0x77e3e7])
      const dz = random() * 0.09
      const strength = 0.9 + 0.13 * cos(i * 0.62)
      for (let j = 1; j < profile.length; j++) {
        const [y1, z1] = profile[j - 1],
          [y2, z2] = profile[j]
        b.quad(
          [left, y1, z + z1 + dz],
          [right, y1, z + z1 + dz],
          [right, y2, z + z2 + dz],
          [left, y2, z + z2 + dz],
          c,
          strength,
          strength,
          y1 - h - 1,
          y2 - h - 1,
        )
      }
      if (i % 4 === 1) {
        const impact: Point = [left, 0.022 + i * 0.001, z + 0.97]
        ripple(b, impact, 0.71, i)
        ripple(b.extra(), impact, 1.04, i + 0.5)
      }
      mass(
        b,
        [left, -0.06, z + 0.87 + random() * 0.25],
        0.27 + 0.32 * random(),
        0.24 + 0.35 * random(),
        0x85dfda,
        0xe6fff9,
        true,
        5,
      )
    }
  }

  function fountain(x: number, z: number, r: number, angle: number) {
    const b = at(x, z),
      p: Point = [x, 0.013, z]
    // Behind the spawn, two tiled courses enclose a narrow reflecting pool.
    // The front half is flush with the lane so the exit is easy to read.
    for (let i = -10; i < 10; i++) {
      const a = angle + i * 0.123,
        d = a + 0.123
      for (const ring of [0.79, 0.986]) {
        const inside = offset(p, a, r * ring),
          outside = offset(p, d, r * ring)
        const top = lift(inside, 0.125),
          end = lift(outside, 0.125)
        b.quad(inside, outside, end, top, 0xc5934c)
        b.quad(top, end, offset(p, d, r * ring + 0.108, 0.125), offset(p, a, r * ring + 0.108, 0.125), 0xffedc2)
      }
      b.quad(
        offset(p, a, r * 0.79, 0.068),
        offset(p, d, r * 0.79, 0.068),
        offset(p, d, r * 0.99, 0.068),
        offset(p, a, r * 0.99, 0.068),
        0x48d5cf,
        0.77,
        1.03,
        -1,
        -1.22,
      )
    }
    for (let i = -2; i <= 2; i++) {
      const a = angle + i * 0.492,
        q = offset(p, a, 0.897 * r, 0.08)
      for (let j = 0; j < 8; j++) leaf(b, q, j * 0.785, 0.46, 0.18, 0.34, 0xffbe5a)
      bloom(b, lift(q, 0.28), 0.34, 0xfff4df)
      for (let j = -1; j <= 1; j++) {
        // Thin arcing streams with travelling highlights.
        const aim = a + Math.PI + j * 0.8
        let prev = lift(q, 0.37)
        if (!j) {
          const impact = offset(q, aim, 0.66, 0.002)
          ripple(b, impact, 0.26, i)
          ripple(b, impact, 0.43, i + 1)
        }
        for (let k = 1; k <= 8; k++) {
          const t = k / 8
          const next = offset(q, aim, t * 0.66, 0.37 * (1 - t) + 3.54 * t * (1 - t))
          b.quad(
            offset(prev, aim + 1.57, 0.039),
            offset(prev, aim - 1.57, 0.039),
            offset(next, aim - 1.57, 0.034),
            offset(next, aim + 1.57, 0.034),
            0x65ede6,
            1,
            1,
            -k * 0.28,
            -(k + 1) * 0.28,
          )
          prev = next
        }
      }
    }
  }
  function banner(x: number, z: number, team: number, side: number) {
    const b = at(x, z),
      p: Point = [x, -0.04, z],
      gold = 0xe7ae51
    stem(b, p, lift(p, 0.35), 0.37, 0.26, 0xf7dfac, 8)
    stem(b, p, lift(p, 3.44), 0.082, 0.054, 0x925438)
    for (const y of [0.35, 0.48, 2.94, 3.28]) stem(b, lift(p, y), lift(p, y + 0.12), 0.126, 0.125, gold)
    stem(b, lift(p, 3.4), lift(p, 3.87), 0.138, 0.005, 0xffcf67)
    // Gold edged swallowtail with enamel panels and a stitched lozenge.
    const point = (u: number, v: number): Point => [
      x + side * (0.04 + u * 1.21 + 0.19 * v),
      3.25 - v * 1.91 - 0.14 * u,
      z + 0.15 * sin(u * 5 + v * 3),
    ]
    for (let i = 0; i < 8; i++) {
      const u = i / 8,
        v = (i + 1) / 8
      const fringe = (t: number) => 0.81 + 0.19 * Math.abs(t * 2 - 1)
      const rows = (t: number) => [0, 0.064, 0.16, 0.28, 0.44, 0.6, fringe(t) - 0.064, fringe(t)]
      const a = rows(u),
        d = rows(v)
      for (let j = 0; j < 7; j++) {
        const inner = ((i === 3 || i === 4) && j >= 2 && j <= 5) || ((i === 2 || i === 5) && j >= 3 && j <= 4)
        const tint =
          i === 0 || i === 7 || j === 0 || j === 6 ? 0xffcf62 : inner ? 0xfff1b5 : team ? 0xe94a42 : 0x3174c7
        b.quad(point(u, a[j]), point(u, a[j + 1]), point(v, d[j + 1]), point(v, d[j]), tint, 0.92, 1, u, v)
      }
    }
  }

  function finish(root: THREE.Group) {
    const strips: ReturnType<typeof Batch.strip>[] = []
    const { texture, update } = brush.finish()
    const { material, depth } = gardenMaterials(clock, texture)
    for (const [key, cells] of rows) {
      const columns = [...cells.keys()].sort((a, b) => a - b)
      const strip = Batch.strip(
        material,
        columns.map((col) => cells.get(col)!),
      )
      strip.mesh.customDepthMaterial = depth
      root.add(strip.mesh)
      strips.push(strip)
      rows.delete(key)
    }
    const groups = [material]
    const frustum = new THREE.Frustum()
    const clip = new THREE.Matrix4()
    return {
      material,
      detail(low: boolean, camera: THREE.Camera, units?: readonly Unit[]) {
        update(units)
        camera.updateMatrixWorld()
        frustum.setFromProjectionMatrix(
          clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        )
        let visible = 0
        for (let i = 0; i < strips.length; i++) {
          const { mesh, spans } = strips[i]
          let start = Infinity,
            end = 0
          for (let j = 0; j < spans.length; j++) {
            const cell = spans[j]
            if (!frustum.intersectsBox(cell.bounds)) continue
            if (start === Infinity) start = cell.start
            end = cell.end
          }
          mesh.visible = end > start
          if (!mesh.visible) continue
          visible++
          mesh.material = low ? groups : material
          mesh.geometry.setDrawRange(start, end - start)
        }
        return visible
      },
    }
  }
  return { rock, grass, lily, tuft, cliff, ridge, falls, banner, fountain, islands, finish, at, tree, mass }
}
