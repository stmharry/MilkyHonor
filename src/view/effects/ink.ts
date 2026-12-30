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
// Light on the four sides of a gem and its underside.
const facets = [1, 0.68, 1.25, 1, 0.34] as const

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
  // V8 boxes every number passed to a call it does not inline. Hand strokes
  // their measurements here instead. Read them all before drawing.
  private readonly pen = new Float64Array(8)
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
  // Copy units, events and zones through here before drawing them. A single
  // object shape keeps coordinates unboxed. The z, x order is deliberate,
  // since plain { x, z } shares its layout with the rest of the game.
  at(x: number, z: number) {
    const v = (this.points[this.cursor++] ??= { z: 0, x: 0 })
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
    const s = this.pen
    s[0] = r
    s[1] = width
    s[2] = opacity
    s[3] = y
    s[4] = start
    s[5] = sweep
    s[6] = innerAlpha
    s[7] = rise
    this.sweep(p, c, taper)
  }

  private sweep(p: Vec, c: Color, taper: boolean) {
    const s = this.pen
    const r = s[0],
      width = s[1],
      opacity = s[2],
      y = s[3],
      start = s[4],
      sweep = s[5],
      innerAlpha = s[6],
      rise = s[7]
    if (opacity < 0.005 || r < 0.01 || sweep < 0.01) return
    const count = Math.max(3, Math.ceil(sweep * Math.min(10, 4 + r) * (this.low ? 0.6 : 1)))
    if (this.n + 2 * (count + 1) > this.xyz.count) return
    const da = sweep / count,
      cos = Math.cos(da),
      sin = Math.sin(da)
    // Read the shared position and color once, outside the vertex loop.
    const px = p.x,
      pz = p.z,
      red = c.r,
      green = c.g,
      blue = c.b,
      top = y + rise,
      pos = this.xyz.array,
      rgba = this.color.array,
      ix = this.indices.array
    let dx = Math.cos(start),
      dz = Math.sin(start),
      n = this.n,
      v = 3 * n,
      k = 4 * n,
      i = this.i
    for (let j = 0; j <= count; j++) {
      const t = j / count
      const f = taper ? 4 * t * (1 - t) : 1
      const inner = Math.max(0, r - width * f)
      const a = opacity * f
      pos[v++] = px + dx * r
      pos[v++] = y
      pos[v++] = pz + dz * r
      pos[v++] = px + dx * inner
      pos[v++] = top
      pos[v++] = pz + dz * inner
      rgba[k++] = red
      rgba[k++] = green
      rgba[k++] = blue
      rgba[k++] = a
      rgba[k++] = red
      rgba[k++] = green
      rgba[k++] = blue
      rgba[k++] = a * innerAlpha
      if (j) {
        ix[i++] = n - 2
        ix[i++] = n - 1
        ix[i++] = n
        ix[i++] = n
        ix[i++] = n - 1
        ix[i++] = n + 1
      }
      n += 2
      const x = dx
      dx = x * cos - dz * sin
      dz = dz * cos + x * sin
    }
    this.n = n
    this.i = i
  }

  // Horizontal ribbon between two heights. Widths are half widths.
  ribbon(p: Vec, q: Vec, y: number, endY: number, w: number, endW: number, c: Color, a: number, endA = a) {
    const s = this.pen
    s[0] = y
    s[1] = endY
    s[2] = w
    s[3] = endW
    s[4] = a
    s[5] = endA
    this.quad(p, q, c)
  }

  private quad(p: Vec, q: Vec, c: Color) {
    if (this.n + 4 > this.xyz.count) return
    const s = this.pen
    const y = s[0],
      endY = s[1],
      w = s[2],
      endW = s[3],
      a = s[4],
      endA = s[5]
    const px = p.x,
      pz = p.z,
      qx = q.x,
      qz = q.z
    const x = qx - px,
      z = qz - pz
    const len = Math.sqrt(x * x + z * z) || 1
    const dx = -z / len,
      dz = x / len
    const pos = this.xyz.array,
      ix = this.indices.array
    const n = this.n,
      v = 3 * n
    pos[v] = px - dx * w
    pos[v + 1] = y
    pos[v + 2] = pz - dz * w
    pos[v + 3] = px + dx * w
    pos[v + 4] = y
    pos[v + 5] = pz + dz * w
    pos[v + 6] = qx - dx * endW
    pos[v + 7] = endY
    pos[v + 8] = qz - dz * endW
    pos[v + 9] = qx + dx * endW
    pos[v + 10] = endY
    pos[v + 11] = qz + dz * endW
    const rgba = this.color.array,
      red = c.r,
      green = c.g,
      blue = c.b
    for (let j = 0, k = 4 * n; j < 4; j++) {
      rgba[k++] = red
      rgba[k++] = green
      rgba[k++] = blue
      rgba[k++] = j < 2 ? a : endA
    }
    let i = this.i
    ix[i++] = n
    ix[i++] = n + 1
    ix[i++] = n + 2
    ix[i++] = n + 2
    ix[i++] = n + 1
    ix[i++] = n + 3
    this.i = i
    this.n = n + 4
  }

  puff(p: Vec, y: number, r: number, angle: number, rim: Color, core: Color, a: number, edge: number) {
    const step = this.low ? 2 : 1
    if (a < 0.01 || this.n + 1 + puffRim.length / step > this.xyz.count) return
    const px = p.x,
      pz = p.z,
      x = r * Math.cos(angle),
      z = r * Math.sin(angle)
    const pos = this.xyz.array,
      rgba = this.color.array,
      ix = this.indices.array
    const center = this.n
    let n = center,
      v = 3 * n,
      k = 4 * n,
      j = this.i
    pos[v++] = px
    pos[v++] = y + r * 0.48
    pos[v++] = pz
    rgba[k++] = core.r
    rgba[k++] = core.g
    rgba[k++] = core.b
    rgba[k++] = a
    n++
    const red = rim.r,
      green = rim.g,
      blue = rim.b,
      alpha = a * edge
    for (let i = 0; i < puffRim.length; i += step) {
      const q = puffRim[i]
      pos[v++] = px + x * q.x - z * q.z
      pos[v++] = y
      pos[v++] = pz + z * q.x + x * q.z
      rgba[k++] = red
      rgba[k++] = green
      rgba[k++] = blue
      rgba[k++] = alpha
      n++
      if (i) {
        ix[j++] = center
        ix[j++] = n - 2
        ix[j++] = n - 1
      }
    }
    ix[j++] = center
    ix[j++] = n - 1
    ix[j++] = center + 1
    this.i = j
    this.n = n
  }

  // Faceted double pyramid. The highlight and shadow faces stay readable
  // against sunlit ground even when the particle is only a few pixels wide.
  gem(p: Vec, y: number, r: number, h: number, c: Color, a: number, angle = 0) {
    const s = this.pen
    s[0] = y
    s[1] = r
    s[2] = h
    s[3] = a
    s[4] = angle
    this.crystal(p, c)
  }

  private crystal(p: Vec, c: Color) {
    const s = this.pen
    const y = s[0],
      r = s[1],
      h = s[2],
      a = s[3],
      angle = s[4]
    if (this.n + 6 > this.xyz.count || a < 0.01) return
    const px = p.x,
      pz = p.z,
      x = Math.cos(angle) * r,
      z = Math.sin(angle) * r
    const pos = this.xyz.array,
      rgba = this.color.array,
      ix = this.indices.array
    const n = this.n,
      v = 3 * n
    pos[v] = px
    pos[v + 1] = y + h
    pos[v + 2] = pz
    pos[v + 3] = px + x
    pos[v + 4] = y
    pos[v + 5] = pz + z
    pos[v + 6] = px - z
    pos[v + 7] = y
    pos[v + 8] = pz + x
    pos[v + 9] = px - x
    pos[v + 10] = y
    pos[v + 11] = pz - z
    pos[v + 12] = px + z
    pos[v + 13] = y
    pos[v + 14] = pz - x
    pos[v + 15] = px
    pos[v + 16] = y - h
    pos[v + 17] = pz
    let k = 4 * n
    rgba[k++] = white.r
    rgba[k++] = white.g
    rgba[k++] = white.b
    rgba[k++] = a
    const red = c.r,
      green = c.g,
      blue = c.b
    for (let j = 0; j < 5; j++) {
      const light = facets[j]
      rgba[k++] = red * light
      rgba[k++] = green * light
      rgba[k++] = blue * light
      rgba[k++] = a
    }
    let i = this.i
    for (let j = 1; j <= 4; j++) {
      const next = n + (j % 4) + 1
      ix[i++] = n
      ix[i++] = n + j
      ix[i++] = next
      ix[i++] = n + 5
      ix[i++] = next
      ix[i++] = n + j
    }
    this.i = i
    this.n = n + 6
  }
}
