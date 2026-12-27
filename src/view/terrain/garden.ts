import * as THREE from 'three'
import type { Circle } from '../../sim/types.ts'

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

// Flat faces share a single material. Positive motion weights mark wind-blown
// tips. Negative weights encode the fall distance along each curtain of water.
export class Batch {
  // A single growable typed array keeps the build-time heap close to
  // the size of the uploaded vertex data, even in a full classic arena.
  private data = new Float32Array(7 * 1024)
  private count = 0
  private cover?: Batch
  private detail?: Batch
  groundCover(): Batch {
    return (this.cover ??= new Batch())
  }
  extra(): Batch {
    return (this.detail ??= new Batch())
  }
  vertex(p: Point, c: number, scale: number, m: number) {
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
    this.count += 7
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
      const start = offset / 7
      const bounds = new THREE.Box3()
      // Adjacent essential ranges touch in pairs. Battery can draw both in
      // a single group, and the draw range still trims the outermost cell.
      const essential = (cell.count + (cell.cover?.count ?? 0)) / 7
      const extra = ((cell.detail?.count ?? 0) + (cell.cover?.detail?.count ?? 0)) / 7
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
      if (offset === start * 7) continue
      for (let i = start * 7; i < offset; i += 7) bounds.expandByPoint(point.fromArray(data, i))
      // Include the maximum wind displacement of leaf and silk tips.
      spans.push({ start, end: offset / 7, bounds: bounds.expandByScalar(0.3) })
    }
    const buffer = new THREE.InterleavedBuffer(data, 7)
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
    g.setAttribute('color', new THREE.InterleavedBufferAttribute(buffer, 3, 3))
    g.setAttribute('motion', new THREE.InterleavedBufferAttribute(buffer, 1, 6))
    g.computeVertexNormals()
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>(g, material)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.castShadow = false
    return { mesh, spans }
  }
}

export function garden(clock: { value: number }) {
  const random = sampler(721)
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

  // Irregular columns with a recessed foot, fractured shoulders and a
  // sunlit cap. A short profile with the same topology makes a cloud of leaves.
  function mass(
    b: Batch,
    p: Point,
    r: number,
    h: number,
    tint: number,
    cap: number,
    crown = false,
    sides = 7,
  ) {
    const phase = random() * tau
    const base: Point[] = [],
      rim: Point[] = [],
      top: Point[] = []
    const peak = offset(p, phase, 0.16 * r, h)
    for (let i = 0; i < sides; i++) {
      const a = phase + (tau * (i + 0.28 * random())) / sides,
        w = r * (0.82 + 0.23 * random())
      base.push(offset(p, a, w * (crown ? 0.4 : 0.97)))
      rim.push(offset(p, a, w, h * (crown ? 0.44 + 0.16 * random() : 0.66 + 0.18 * random())))
      top.push(offset(peak, a, w * (crown ? 0.52 : 0.73), -Math.min(h, r) * (0.04 + 0.13 * random())))
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides,
        f = 0.8 + 0.28 * random()
      b.quad(base[i], base[j], rim[j], rim[i], tint, f * 0.38, f)
      b.quad(rim[i], rim[j], top[j], top[i], crown ? cap : tint, f * 0.8, f * 1.18)
      b.tri(peak, top[i], top[j], cap, 1.12, f)
    }
  }
  function stem(b: Batch, p: Point, end: Point, r: number, s: number, c: number, sides = 5) {
    for (let i = 0; i < sides; i++) {
      const a = (i * tau) / sides,
        d = ((i + 1) * tau) / sides
      b.quad(offset(p, a, r), offset(p, d, r), offset(end, d, s), offset(end, a, s), c, 0.6, 1)
    }
  }
  function leaf(b: Batch, p: Point, a: number, l: number, w: number, h: number, tint: number, wind = 0) {
    const middle = offset(p, a, l * 0.48, h * 0.76 + 0.06 * l)
    const u = offset(middle, a + Math.PI / 2, w),
      v = offset(middle, a - Math.PI / 2, w)
    const tip = offset(p, a, l, h)
    b.tri(p, u, v, tint, 0.42, 0.94, 0, wind * 0.48)
    b.tri(tip, v, u, tint, 1.32, 0.94, wind, wind * 0.48)
  }
  function bloom(b: Batch, p: Point, r: number, color: number) {
    const center = lift(p, 0.48 * r)
    for (let i = 0; i < 5; i++) {
      const a = (i * tau) / 5,
        q = offset(p, a, r, 0.4 * r)
      b.tri(p, offset(q, a + 1.57, 0.44 * r), offset(q, a - 1.57, 0.44 * r), color, 0.7, 1.25)
    }
    b.tri(offset(center, 0, r * 0.39), offset(center, 2.1, r * 0.39), offset(center, 4.2, r * 0.39), 0xffcd4b)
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
      for (let i = 0; i < 3; i++)
        bloom(
          b,
          offset(p, i * 2.1, 0.33 * s, s * (0.55 + random() * 0.32)),
          s * (0.17 + 0.14 * random()),
          color,
        )
    }
  }
  function vine(b: Batch, p: Point, length: number, phase: number) {
    let q = p
    for (let i = 1; i <= length / 0.14; i++) {
      const next: Point = [p[0] + 0.12 * sin(phase + i * 0.65), p[1] - 0.14 * i, p[2] + 0.018 * i]
      b.quad(
        offset(q, 0, 0.023),
        offset(q, Math.PI, 0.023),
        offset(next, Math.PI, 0.023),
        offset(next, 0, 0.023),
        0x527e4b,
      )
      leaf(
        b,
        next,
        ((i % 2) * 2 - 1) * 1.13 + 1.57,
        0.15 + random() * 0.15,
        0.086,
        -0.16,
        pick([0x5ea445, 0x92c951, 0xbadc57]),
      )
      if (i % 6 === 3) bloom(b, next, 0.084, 0xfff3c4)
      q = next
    }
  }
  // The canopy is a set of staggered, flattened boughs. A dark underside,
  // a broken sunlit edge and a different silhouette for each family read
  // even when the camera sees the tree almost entirely from above.
  const palettes = [
    [0x174c49, 0x307856, 0x74ae4c, 0xc7dc62],
    [0x103f43, 0x196358, 0x389574, 0x99cb76],
    [0x872e27, 0xbe4930, 0xeb7534, 0xffc968],
    [0xa95120, 0xdb8120, 0xf3b52d, 0xffe477],
    [0x904249, 0xcb6662, 0xf7a582, 0xffe1b8],
  ]
  function tree(p: Point, s: number, theme: number) {
    const b = at(p[0], p[2]),
      palette = palettes[theme]
    const pine = theme < 2,
      a = random() * tau
    const bend = offset(p, a, 0.23 * s, 0.56 * s)
    const fork = offset(bend, a + 2.52, 0.32 * s, 0.51 * s)
    stem(b, p, bend, 0.23 * s, 0.14 * s, 0x593833)
    stem(b, bend, fork, 0.15 * s, 0.09 * s, 0x82513b)
    for (let i = 0; i < 6; i++) {
      const angle = a + 2.4 * i
      const start = i < 3 ? bend : fork
      const q = offset(p, angle, (i === 5 ? 0.07 : 0.85 - i * 0.063) * s, (0.78 + i * 0.196) * s)
      const elbow = offset(q, angle, -0.19 * s, -0.28 * s)
      stem(b, start, elbow, 0.089 * s, 0.058 * s, 0x624032, 4)
      stem(b, elbow, q, 0.06 * s, 0.024 * s, 0x784838, 4)
      const r = (0.67 + random() * 0.25) * s,
        h = r * (pine ? 0.48 : 0.79)
      const edge: Point[] = [],
        top: Point[] = []
      for (let j = 0; j < 10; j++) {
        const t = angle + (j * tau) / 10
        const w = r * (j % 2 ? 0.68 : 1) * (0.86 + 0.22 * random())
        edge.push(offset(q, t, w, h * (0.09 + random() * 0.18)))
        top.push(offset(q, t, w * (pine ? 0.63 : 0.79), h * (0.54 + random() * 0.31)))
      }
      for (let j = 0; j < 10; j++) {
        const k = (j + 1) % 10,
          light = 0.76 + random() * 0.37
        b.tri(lift(q, -0.12 * r), edge[j], edge[k], palette[0], 0.35, light)
        b.quad(edge[j], edge[k], top[k], top[j], palette[1], light * 0.58, light * 1.25)
        b.tri(lift(q, h), top[j], top[k], palette[2], i < 2 ? 0.8 : 1.24, light)
        if (j % 2) continue
        const tip = top[j],
          t = angle + (j * tau) / 10
        if (pine) {
          for (let n = -1; n <= 1; n++)
            leaf(b.extra(), tip, t + n * 0.73, r * 0.47, 0.095 * r, r * 0.14, palette[3], 0.17)
        } else {
          // Fan leaves, with a small cleft cut into each gold rim.
          const base = offset(tip, t, -0.1 * r, 0.01)
          for (let n = -1; n <= 1; n++) {
            const u = t + n * 1.05,
              l = r * (0.38 + random() * 0.19)
            const notch = offset(base, u, l * 0.77, l * 0.48)
            for (const side of [-1, 1]) {
              const end = offset(base, u + side * 0.29, l, l * 0.51)
              b.extra().tri(base, notch, end, palette[3], 0.61, 1.24, 0, 0.25)
              b.extra().tri(
                base,
                end,
                offset(base, u + side * 0.67, l * 0.82, l * 0.29),
                palette[3],
                0.66,
                1.06,
                0,
                0.25,
              )
            }
          }
        }
      }
    }
  }

  // A broken limestone face follows the blocking circle at ankle height.
  // The upper ledge drifts toward the high side and erodes into a saddle.
  // Using the same angles for each course seals the gaps between layers.
  function limestone(b: Batch, p: Point, r: number, h: number, tea: boolean) {
    const phase = random() * tau
    const n = 12
    const foot: Point[] = [],
      step: Point[] = [],
      ledge: Point[] = [],
      lip: Point[] = [],
      cap: Point[] = []
    const lean = 0.06 + 0.11 * random()
    const shift = offset(p, phase, lean * r)
    const stone = pick([0x7e9b96, 0x799498, 0x8a9c90, 0x98a998])
    const moss = pick([0x91bf53, 0x7daa59, 0x8ba952, 0xb0c661])
    const split = 0.27 + 0.18 * random()
    for (let i = 0; i < n; i++) {
      const a = phase + ((i + random() * 0.5) * tau) / n
      const d = cos(a - phase)
      const erosion = 0.5 + 0.5 * sin(3 * a + phase)
      const top = 0.76 + d * 0.16 + random() * 0.14
      const k = r * (0.9 + 0.09 * random())
      foot.push(offset(p, a, k * 1.025))
      step.push(offset(p, a, k * (0.94 + 0.07 * erosion), (split + 0.085 * d) * h))
      ledge.push(offset(p, a, k * (0.79 + 0.15 * erosion), (split + 0.11 * d + 0.06) * h))
      const radius = k * (0.65 + 0.18 * random() + 0.065 * erosion - lean * d)
      lip.push(offset(shift, a, radius, (top - 0.075) * h))
      cap.push(offset(shift, a, radius * (0.72 + 0.18 * random()), top * h))
    }
    const peak = lift(shift, h)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const light = 0.67 + 0.45 * random()
      const green = (i + 3) % 6 < 3 || tea
      b.quad(foot[i], foot[j], step[j], step[i], stone, 0.31, light)
      b.quad(step[i], step[j], ledge[j], ledge[i], green ? moss : 0xd2ceaa, light, light * 0.58)
      b.quad(ledge[i], ledge[j], lip[j], lip[i], stone, light * 0.53, light * 1.23)
      b.quad(lip[i], lip[j], cap[j], cap[i], green ? 0x618c55 : 0xc1c6ab, light * 0.7, light * 1.14)
      b.tri(peak, cap[i], cap[j], green ? moss : 0xaab782, 0.51, light)
      if (green && i % 3 === 0) vine(b.extra(), lip[i], h * 0.47, i)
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
    const theme = [1, 3, 0, 1, 0, 3, 1, 0][index % 8]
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
  function grass({ x, z, r }: Circle) {
    const b = at(x, z).groundCover()
    // Group blades into sheaves with a dark heart and fresh tips. Keep
    // their roots inside the visibility circle, with shorter perimeter tufts.
    for (let i = 0; i < Math.PI * r * r * 5; i++) {
      const d = Math.sqrt(random()),
        a = random() * tau
      const p = offset([x, 0.004, z], a, d * (r - 0.08))
      const h = (0.61 + 0.49 * random()) * (1 - 0.35 * Math.pow(d, 6))
      const sun = sin(p[0] * 2.4 + sin(p[2] * 1.5)) + cos(p[2] * 2.8)
      const color = sun > 0.82 ? 0x9cc743 : sun > -0.48 ? 0x56b947 : 0x21955d
      for (let j = 0; j < 5; j++) {
        const angle = j * 2.4 + a
        const foot = offset(p, angle, 0.056)
        const mid = offset(foot, angle, 0.094, h * 0.54)
        const tip = offset(p, angle, 0.21 + random() * 0.18, h * (0.73 + random() * 0.46))
        const l = offset(mid, angle + 1.57, 0.096),
          right = offset(mid, angle - 1.57, 0.096)
        const blades = j < 3 ? b : b.extra()
        blades.tri(foot, l, right, color, 0.12, 0.71, 0, 0.34)
        blades.tri(tip, l, right, color, 1.7, 0.71, 1, 0.34)
      }
      if (i % 6 === 0) {
        const q = lift(p, h * 0.99)
        const tip = offset(q, 0.28, 0.16, 0.29)
        b.tri(q, offset(q, 0, 0.06), tip, 0xd7ee78, 0.84, 1.25, 0.82, 1)
        b.tri(tip, offset(q, 0, 0.03, 0.12), offset(q, 0, 0.18, 0.16), 0xffe28d, 1.23, 0.91, 1, 0.89)
      }
    }
  }
  function lily(x: number, z: number, r: number, flower: boolean) {
    const b = at(x, z).groundCover(),
      p: Point = [x, 0.023 + random() * 0.018, z],
      a = random() * tau
    for (let i = 0; i < 10; i++) {
      b.tri(
        p,
        offset(p, a + i * 0.56, r, 0.022),
        offset(p, a + (i + 1) * 0.56, r, 0.022),
        i % 2 ? 0x3c9161 : 0x50a86a,
        0.52,
        1.25,
      )
    }
    if (flower) {
      for (let i = 0; i < 8; i++)
        leaf(b, lift(p, 0.025), a + i * 0.79, r * 0.87, 0.28 * r, 0.68 * r, 0xff81a8)
      bloom(b, lift(p, 0.38 * r), 0.53 * r, 0xffebdf)
    }
  }
  function cliff(x: number, z: number, r: number, h: number, index: number, far = false) {
    const p: Point = [x, -0.42, z],
      b = at(x, z)
    const t = far ? 0x599aa1 : pick([0x657e84, 0x6f8e8a, 0x90a496])
    if (!far) islands.push({ x, z, r })
    if (far) {
      mass(b, p, r, h + 0.42, t, 0x85b7a0, false, 8)
      return
    }
    limestone(b, p, r, h + 0.42, index % 3 === 1)
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + index
      const q = offset(p, a, r * 0.76)
      mass(b, q, r * 0.49, h * (0.47 + 0.41 * random()) + 0.4, t, 0x97b662)
    }
    if (index % 3 !== 1)
      tree([x, h * 0.96, z], Math.min(h * 0.69, r * 0.67, 1.83), [1, 0, 3, 0, 3, 1, 3][index % 7])
    for (let i = 0; i < 3; i++)
      vine(b, [x + (0.45 * i - 0.42) * r, h * 0.92, z + 0.86 * r], Math.min(h * 0.87, 2.2), i * 1.7)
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
        b.quad(
          top,
          end,
          offset(p, d, r * ring + 0.108, 0.125),
          offset(p, a, r * ring + 0.108, 0.125),
          0xffedc2,
        )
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
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.gardenTime = clock
      shader.vertexShader =
        'uniform float gardenTime; attribute float motion; varying vec2 fall;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          fall=vec2(-motion,position.x);
          if(motion>0.) {
            float front=position.x*.78+position.z*.41+gardenTime*1.92;
            float gust=sin(front+.72*sin(position.z*1.3+gardenTime*.83));
            transformed.x+=motion*(.052+.125*gust);
            transformed.z+=motion*.069*sin(position.x*2.7+gardenTime*2.75+gust);
          }`,
        )
      shader.fragmentShader =
        'uniform float gardenTime; varying vec2 fall;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          if(fall.x>0.) {
            float wave=sin(fall.x*4.4-gardenTime*8.7+sin(fall.y*4.1)*1.4);
            wave+=.32*sin(fall.x*8.3-gardenTime*13.2+fall.y*21.);
            outgoingLight=mix(diffuseColor.rgb,vec3(.88,1.,1.),.065+.61*smoothstep(.54,1.24,wave));
          }
          #include <opaque_fragment>`,
        )
    }
    for (const [key, cells] of rows) {
      const columns = [...cells.keys()].sort((a, b) => a - b)
      const strip = Batch.strip(
        material,
        columns.map((col) => cells.get(col)!),
      )
      root.add(strip.mesh)
      strips.push(strip)
      rows.delete(key)
    }
    const groups = [material]
    const frustum = new THREE.Frustum()
    const clip = new THREE.Matrix4()
    return {
      material,
      detail(low: boolean, camera: THREE.Camera) {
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
  return { rock, grass, lily, tuft, cliff, falls, banner, fountain, islands, finish, at, tree, mass }
}
