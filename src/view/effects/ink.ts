import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
} from 'three'
import type { UploadStage } from '../upload.ts'
import type { Vec } from '../../sim/types.ts'

export const TAU = Math.PI * 2
export const crossAxes = [0, TAU / 4] as const
export const white = new Color(0xfffcef)
export const gold = new Color(0xffc043)
export const mint = new Color(0x43ffae)
export const ice = new Color(0x62eaff)
export const red = new Color(0xff3b35)
export const ink = new Color(0x281642)

// All geometry is in world space. Keep the order of transparent layers inside
// a single mesh, with opaque scenery and actors still able to occlude it.
const maxVertices = 65532
// A softly scalloped silhouette for small clouds. Both quality levels sample
// the same four lobes, using a single triangle fan instead of overlapping disks.
const puffRim = Array.from({ length: 24 }, (_, i) => {
  const a = (i * TAU) / 24
  const r = 0.85 + 0.15 * Math.cos(4 * a)
  return { x: r * Math.cos(a), z: r * Math.sin(a) }
})
function dynamic(data: Float32Array | Uint16Array, size: number) {
  const attr = new BufferAttribute(data, size).setUsage(DynamicDrawUsage)
  return Object.assign(attr, { span: { start: 0, count: 0 } })
}
function upload(attr: ReturnType<typeof dynamic>, count: number) {
  // WebGL clears the ranges after each partial upload. Reuse the descriptor,
  // including when we build two frames without a render between them.
  attr.clearUpdateRanges()
  attr.span.count = count * attr.itemSize
  attr.updateRanges.push(attr.span)
  attr.needsUpdate = true
}

export class Ink {
  private readonly xyz
  private readonly color
  private readonly indices
  private readonly geo = new BufferGeometry()
  private readonly mat = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: false,
    toneMapped: false,
    forceSinglePass: true,
  })
  private readonly mesh = new Mesh(this.geo, this.mat)
  private n = 0
  private i = 0
  private cursor = 0
  private readonly points: Vec[] = []
  low = false

  constructor(parent: Object3D, capacity = maxVertices) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > maxVertices) {
      throw new RangeError('Invalid Ink vertex capacity')
    }
    this.xyz = dynamic(new Float32Array(3 * capacity), 3)
    this.color = dynamic(new Float32Array(4 * capacity), 4)
    this.indices = dynamic(new Uint16Array(4 * capacity), 1)
    this.geo.setAttribute('position', this.xyz)
    this.geo.setAttribute('color', this.color)
    this.geo.setIndex(this.indices)
    this.geo.setDrawRange(0, 0)
    this.mesh.name = 'Spellwork'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    parent.add(this.mesh)
  }

  warm(stage: UploadStage) {
    const scene = this.mesh.parent
    this.begin(false)
    this.gem(this.at(0, 0), 0, 0.08, 0.1, gold, 1)
    this.end()
    this.mesh.removeFromParent()
    try {
      stage.draw(this.mesh)
    } finally {
      this.begin(false)
      this.end()
      scene?.add(this.mesh)
    }
  }

  begin(low: boolean) {
    this.n = this.i = this.cursor = 0
    this.low = low
  }

  // Transient positions live through end(). Keep independent entries for
  // both endpoints of a ribbon, including nested arcs and long trails.
  at(x: number, z: number) {
    const v = (this.points[this.cursor++] ??= { x: 0, z: 0 })
    v.x = x
    v.z = z
    return v
  }

  radial(p: Vec, angle: number, r: number) {
    return this.at(p.x + r * Math.cos(angle), p.z + r * Math.sin(angle))
  }

  lerp(p: Vec, q: Vec, t: number) {
    return this.at(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t)
  }

  end() {
    this.mesh.visible = !!this.i
    this.geo.setDrawRange(0, this.i)
    if (!this.i) return
    upload(this.xyz, this.n)
    upload(this.color, this.n)
    upload(this.indices, this.i)
  }

  dispose() {
    this.points.length = 0
    this.mesh.removeFromParent()
    this.geo.dispose()
    this.mat.dispose()
  }

  private point(x: number, y: number, z: number, c: Color, a: number, light = 1) {
    const pos = this.xyz.array,
      rgba = this.color.array
    const i = this.n * 3,
      k = this.n * 4
    pos[i] = x
    pos[i + 1] = y
    pos[i + 2] = z
    rgba[k] = c.r * light
    rgba[k + 1] = c.g * light
    rgba[k + 2] = c.b * light
    rgba[k + 3] = a
    this.n++
  }

  private tri(a: number, b: number, c: number) {
    const ix = this.indices.array
    ix[this.i++] = a
    ix[this.i++] = b
    ix[this.i++] = c
  }

  // Width extends inward so the outer edge is the actual collision radius.
  // A raised inner edge makes a cylindrical curtain, a wide one a soft disk.
  arc(
    p: Vec,
    r: number,
    width: number,
    c: Color,
    opacity: number,
    y = 0.065,
    start = 0,
    sweep = TAU,
    innerAlpha = 1,
    rise = 0,
    taper = false,
  ) {
    if (opacity < 0.005 || r < 0.01 || sweep < 0.01) return
    const count = Math.max(3, Math.ceil(sweep * Math.min(10, 4 + r) * (this.low ? 0.6 : 1)))
    if (this.n + 2 * (count + 1) > this.xyz.count) return
    const da = sweep / count,
      cos = Math.cos(da),
      sin = Math.sin(da)
    let dx = Math.cos(start),
      dz = Math.sin(start)
    for (let j = 0; j <= count; j++) {
      const k = this.n,
        t = j / count
      const f = taper ? 4 * t * (1 - t) : 1
      const inner = Math.max(0, r - width * f)
      this.point(p.x + dx * r, y, p.z + dz * r, c, opacity * f)
      this.point(p.x + dx * inner, y + rise, p.z + dz * inner, c, opacity * f * innerAlpha)
      if (j) {
        this.tri(k - 2, k - 1, k)
        this.tri(k, k - 1, k + 1)
      }
      const x = dx
      dx = x * cos - dz * sin
      dz = dz * cos + x * sin
    }
  }

  // Horizontal ribbon between two heights. Widths are half widths.
  ribbon(p: Vec, q: Vec, y: number, endY: number, w: number, endW: number, c: Color, a: number, endA = a) {
    if (this.n + 4 > this.xyz.count) return
    const x = q.x - p.x,
      z = q.z - p.z
    const len = Math.sqrt(x * x + z * z) || 1
    const dx = -z / len,
      dz = x / len,
      k = this.n
    this.point(p.x - dx * w, y, p.z - dz * w, c, a)
    this.point(p.x + dx * w, y, p.z + dz * w, c, a)
    this.point(q.x - dx * endW, endY, q.z - dz * endW, c, endA)
    this.point(q.x + dx * endW, endY, q.z + dz * endW, c, endA)
    this.tri(k, k + 1, k + 2)
    this.tri(k + 2, k + 1, k + 3)
  }

  puff(p: Vec, y: number, r: number, angle: number, rim: Color, core: Color, a: number, edge: number) {
    const step = this.low ? 2 : 1
    if (a < 0.01 || this.n + 1 + puffRim.length / step > this.xyz.count) return
    const k = this.n,
      x = r * Math.cos(angle),
      z = r * Math.sin(angle)
    this.point(p.x, y + r * 0.48, p.z, core, a)
    for (let i = 0; i < puffRim.length; i += step) {
      const v = puffRim[i]
      this.point(p.x + x * v.x - z * v.z, y, p.z + z * v.x + x * v.z, rim, a * edge)
      if (i) this.tri(k, this.n - 2, this.n - 1)
    }
    this.tri(k, this.n - 1, k + 1)
  }

  // Faceted double pyramid. The highlight and shadow faces stay readable
  // against sunlit ground even when the particle is only a few pixels wide.
  gem(p: Vec, y: number, r: number, h: number, c: Color, a: number, angle = 0) {
    if (this.n + 6 > this.xyz.count || a < 0.01) return
    const k = this.n,
      x = Math.cos(angle) * r,
      z = Math.sin(angle) * r
    this.point(p.x, y + h, p.z, white, a)
    this.point(p.x + x, y, p.z + z, c, a)
    this.point(p.x - z, y, p.z + x, c, a, 0.68)
    this.point(p.x - x, y, p.z - z, c, a, 1.25)
    this.point(p.x + z, y, p.z - x, c, a)
    this.point(p.x, y - h, p.z, c, a, 0.34)
    for (let j = 1; j <= 4; j++) {
      const next = k + (j % 4) + 1
      this.tri(k, k + j, next)
      this.tri(k + 5, next, k + j)
    }
  }
}
