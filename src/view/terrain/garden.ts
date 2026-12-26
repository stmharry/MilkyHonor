import * as THREE from 'three'
import type { Circle } from '../../sim/types.ts'

export const tau = Math.PI * 2
export function sampler(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
export type Point = [number, number, number]
const { sin, cos } = Math
const offset = ([x, y, z]: Point, a: number, r: number, h = 0): Point => [
  x + r * cos(a),
  y + h,
  z + r * sin(a),
]
const lift = ([x, y, z]: Point, h: number): Point => [x, y + h, z]
const colors = new Map<number, THREE.Color>()
function dye(tint: number) {
  let color = colors.get(tint)
  if (!color) colors.set(tint, (color = new THREE.Color(tint)))
  return color
}

// Flat faces share a single material. Positive motion weights mark wind-blown
// tips. Negative weights encode the fall distance along each curtain of water.
class Batch {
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
  finish(material: THREE.Material) {
    const g = new THREE.BufferGeometry()
    // One colour draw per cell. Only the solid prefix (cliffs, trees, banners,
    // buildings) needs a shadow. Keep optional leaves and blades at the end.
    const essential = this.count + (this.cover?.count ?? 0)
    const data = new Float32Array(essential + (this.detail?.count ?? 0) + (this.cover?.detail?.count ?? 0))
    let offset = 0
    for (const part of [this, this.cover, this.detail, this.cover?.detail]) {
      if (!part) continue
      data.set(part.data.subarray(0, part.count), offset)
      offset += part.count
    }
    const buffer = new THREE.InterleavedBuffer(data, 7)
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
    g.setAttribute('color', new THREE.InterleavedBufferAttribute(buffer, 3, 3))
    g.setAttribute('motion', new THREE.InterleavedBufferAttribute(buffer, 1, 6))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    g.boundingSphere!.radius += 0.25
    const mesh = new THREE.Mesh(g, material)
    mesh.receiveShadow = true
    const solid = this.count / 7
    mesh.castShadow = solid > 0
    if (solid > 0 && solid < data.length / 7) {
      let visible = Infinity
      mesh.onBeforeShadow = () => {
        visible = g.drawRange.count
        g.setDrawRange(0, solid)
      }
      mesh.onAfterShadow = () => g.setDrawRange(0, visible)
    }
    return { mesh, essential: essential / 7 }
  }
}

export function garden(clock: { value: number }) {
  const random = sampler(721)
  const pick = (palette: number[]) => palette[Math.floor(random() * palette.length)]
  const cells = new Map<string, Batch>()
  const islands: Circle[] = []
  function at(x: number, z: number) {
    const key = Math.floor(x / 20) + ',' + Math.floor(z / 20)
    let b = cells.get(key)
    if (!b) cells.set(key, (b = new Batch()))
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
  const palettes = [
    [0x24745e, 0x49a66a, 0x87c954, 0xc1e75c],
    [0x24615b, 0x248f7b, 0x47b987, 0x92da74],
    [0xb54858, 0xe96665, 0xff997a, 0xffce8e],
    [0xbc6645, 0xe78c43, 0xffbf4f, 0xffdf79],
    [0x94506a, 0xde7189, 0xffa5ae, 0xffdbbb],
  ]
  function tree(p: Point, s: number, theme: number) {
    const b = at(p[0], p[2]),
      palette = palettes[theme],
      a = random() * tau
    const fork = offset(p, a, 0.18 * s, 0.76 * s)
    stem(b, p, fork, 0.21 * s, 0.12 * s, 0x895645)
    for (let i = 0; i < 5; i++) {
      const angle = a + 2.4 * i
      const q = offset(fork, angle, (i === 4 ? 0 : 0.66) * s, (i === 4 ? 0.87 : 0.17 + i * 0.13) * s)
      stem(b, fork, q, 0.105 * s, 0.055 * s, 0x84574c)
      const r = (0.57 + 0.25 * random()) * s
      mass(b, lift(q, -0.19 * s), r, 0.87 * r, palette[0], palette[1], true)
      for (let j = 0; j < 3; j++) {
        const theta = angle + 2.09 * j
        const tip = offset(q, theta, 0.55 * r, r * (0.01 + 0.24 * random()))
        mass(j === 2 ? b.extra() : b, tip, r * 0.58, r * 0.54, palette[1], palette[j === 2 ? 1 : 2], true, 5)
        for (let k = 0; k < 3; k++) {
          const dir = theta + k * 1.8
          leaf(
            b.extra(),
            offset(tip, dir, 0.21 * r, 0.45 * r),
            dir,
            0.22 * r,
            0.08 * r,
            0.068 * r,
            palette[3],
            0.12,
          )
        }
      }
    }
  }

  function rock({ x, z, r }: Circle, index: number) {
    const b = at(x, z),
      h = Math.min(1.64, 0.61 * r + 0.35)
    const c = pick([0x889d98, 0x789399, 0x9ca89a, 0xa8afa3])
    mass(b, [x, -0.19, z], r, h + 0.19, c, 0xb2c095, false, 9)
    const high: Point = [x - 0.19 * r, h * 0.59, z - 0.26 * r]
    mass(b, high, r * 0.67, h * 0.7, 0xb8bbaa, index % 3 ? 0x93bf67 : 0xe3d9b4)
    for (let i = 0; i < 5; i++) {
      const a = (i * tau) / 5 + index,
        p = offset([x, -0.11, z], a, 0.83 * r)
      const s = r * (0.21 + 0.13 * random())
      mass(b, p, s, Math.min(0.82, s * 1.32), c, i % 2 ? 0x87b761 : 0xcaceaf, false, 5)
      tuft(p[0], 0.03, p[2], Math.min(0.62, 0.24 * r), i % 2 === 0)
    }
    if (index % 3 !== 2 && r > 1.05)
      tree([high[0], h * 1.13, z - 0.08 * r], Math.min(0.97, r * 0.46), [0, 1, 0, 2, 1, 4, 3][index % 7])
    else tuft(high[0], h * 1.25, high[2], 0.5, true)
    for (let i = 0; i < 3; i++)
      vine(b, [x + (0.25 * i - 0.29) * r, h * 0.93, z + 0.83 * r], h * (0.53 + 0.25 * random()), i)
  }

  function grass({ x, z, r }: Circle) {
    const b = at(x, z).groundCover()
    // Group blades into sheaves with a dark heart and fresh tips. Keep
    // their roots inside the visibility circle, with shorter perimeter tufts.
    for (let i = 0; i < Math.PI * r * r * 6; i++) {
      const d = Math.sqrt(random()),
        a = random() * tau
      const p = offset([x, 0.004, z], a, d * r)
      const h = (0.61 + 0.49 * random()) * (1 - 0.35 * Math.pow(d, 6))
      const color = pick([0x68bd59, 0x8ecd4e, 0x40b467, 0x55bd6a, 0x95d953])
      for (let j = 0; j < 5; j++) {
        const angle = j * 2.4 + a
        const foot = offset(p, angle, 0.056)
        const mid = offset(foot, angle, 0.075, h * 0.52)
        const tip = offset(p, angle, 0.17 + random() * 0.19, h * (0.73 + random() * 0.46))
        const l = offset(mid, angle + 1.57, 0.072),
          right = offset(mid, angle - 1.57, 0.072)
        const blades = j < 3 ? b : b.extra()
        blades.tri(foot, l, right, color, 0.19, 0.84, 0, 0.34)
        blades.tri(tip, l, right, color, 1.57, 0.84, 1, 0.34)
      }
      if (i % 8 === 0) {
        const q = lift(p, h * 1.03)
        b.tri(offset(q, 0, 0.047), offset(q, Math.PI, 0.047), lift(q, 0.25), 0xffed95, 0.84, 1.25, 0.82, 1)
      }
    }
  }
  function lily(x: number, z: number, r: number, flower: boolean) {
    const b = at(x, z).groundCover(),
      p: Point = [x, 0.028 + random() * 0.034, z],
      a = random() * tau
    for (let i = 0; i < 10; i++) {
      b.tri(
        p,
        offset(p, a + i * 0.56, r, 0.022),
        offset(p, a + (i + 1) * 0.56, r, 0.022),
        0x54ad71,
        0.65,
        i % 2 ? 1 : 1.14,
      )
    }
    if (flower) {
      for (let i = 0; i < 8; i++) leaf(b, lift(p, 0.025), a + i * 0.79, r * 0.7, 0.21 * r, 0.54 * r, 0xff91ae)
      bloom(b, lift(p, 0.38 * r), 0.53 * r, 0xffebdf)
    }
  }
  function cliff(x: number, z: number, r: number, h: number, index: number, far = false) {
    const p: Point = [x, -0.42, z],
      b = at(x, z)
    const t = far ? 0x599aa1 : pick([0x657e84, 0x6f8e8a, 0x90a496])
    if (!far) islands.push({ x, z, r })
    mass(b, p, r, h + 0.42, t, far ? 0x85b7a0 : 0x91bd64, false, 9)
    if (far) return
    mass(b, [x, h * 0.66, z], r * 0.81, h * 0.37, 0x99aa88, 0x96c85e)
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + index
      const q = offset(p, a, r * 0.76)
      mass(b, q, r * 0.49, h * (0.47 + 0.41 * random()) + 0.4, t, 0x97b662)
    }
    if (index % 3 !== 1)
      tree([x, h * 0.96, z], Math.min(h * 0.69, r * 0.67, 1.83), [1, 0, 3, 0, 4, 1, 2][index % 7])
    for (let i = 0; i < 3; i++)
      vine(b, [x + (0.45 * i - 0.42) * r, h * 0.92, z + 0.86 * r], Math.min(h * 0.87, 2.2), i * 1.7)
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
    for (let i = 0; i < 17; i++) {
      const left = x + width * (i / 17 - 0.5),
        right = left + width / 17
      const c = pick([0xa4f8f4, 0x6bdcdf, 0x50cbd6, 0x7feaec])
      const dz = random() * 0.13
      for (let j = 1; j < profile.length; j++) {
        const [y1, z1] = profile[j - 1],
          [y2, z2] = profile[j]
        b.quad(
          [left, y1, z + z1 + dz],
          [right, y1, z + z1 + dz],
          [right, y2, z + z2 + dz],
          [left, y2, z + z2 + dz],
          c,
          1,
          1,
          y1 - h - 1,
          y2 - h - 1,
        )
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
        d = a + 0.119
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
      for (let j = 0; j < 8; j++) leaf(b, q, j * 0.785, 0.31, 0.104, 0.23, 0xffce69)
      bloom(b, lift(q, 0.22), 0.29, 0xfff4df)
      for (let j = -1; j <= 1; j++) {
        // Thin arcing streams with travelling highlights.
        const aim = a + Math.PI + j * 0.8
        let prev = lift(q, 0.27)
        for (let k = 1; k <= 8; k++) {
          const t = k / 8
          const next = offset(q, aim, t * 0.66, 0.27 * (1 - t) + 2.84 * t * (1 - t))
          b.quad(
            offset(prev, 0, 0.027),
            offset(prev, Math.PI, 0.027),
            offset(next, Math.PI, 0.027),
            offset(next, 0, 0.027),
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
    const ranges: { geometry: THREE.BufferGeometry; essential: number }[] = []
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
            float gust=sin(position.x*1.7+position.z*.91+gardenTime*2.4);
            transformed.x+=motion*(.06+.082*gust);
            transformed.z+=motion*.067*sin(position.x*3.2+gardenTime*3.2+gust);
          }`,
        )
      shader.fragmentShader =
        'uniform float gardenTime; varying vec2 fall;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          if(fall.x>0.) {
            float wave=sin(fall.x*5.-gardenTime*9.+sin(fall.y*17.)*3.);
            outgoingLight=mix(diffuseColor.rgb,vec3(.88,1.,1.),.08+.56*smoothstep(.64,1.,wave));
          }
          #include <opaque_fragment>`,
        )
    }
    for (const [key, batch] of cells) {
      const { mesh, essential } = batch.finish(material)
      root.add(mesh)
      if (essential < mesh.geometry.attributes.position.count)
        ranges.push({ geometry: mesh.geometry, essential })
      cells.delete(key)
    }
    let reduced = false
    return {
      material,
      detail(low: boolean) {
        if (reduced === low) return
        reduced = low
        for (const { geometry, essential } of ranges) geometry.setDrawRange(0, low ? essential : Infinity)
      },
    }
  }
  return { rock, grass, lily, tuft, cliff, falls, banner, fountain, islands, finish, at, tree, mass }
}
