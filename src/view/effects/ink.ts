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
  // WebGL clears the ranges after every partial upload. Keep the one span
  // instead of building a new list for each frame.
  const span = { start: 0, count: 0 }
  attr.updateRanges.push(span)
  return Object.assign(attr, { span, clearUpdateRanges() {} })
}
function upload(attr: ReturnType<typeof dynamic>, count: number) {
  attr.span.count = count * attr.itemSize
  attr.needsUpdate = true
}

type Blade = { base: Color; accent: Color }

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
  // V8 boxes every number passed to a call it does not inline. The public
  // strokes only set these measurements, which keeps ribbon, gem and blade small
  // enough (75 bytecodes) to inline into any effect. The point helpers stay
  // under 30, where V8 always inlines. Default parameters copy every argument,
  // so optional ones fall back with ?? instead.
  private y = 0
  private endY = 0
  private width = 0
  private endWidth = 0
  private alpha = 0
  private endAlpha = 0
  private angle = 0
  private span = 0
  private dx = 0
  private dz = 0
  private fade = 0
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
  // A single object shape keeps coordinates unboxed. The z, x order is
  // deliberate, since plain { x, z } shares its layout with the rest of the game.
  private next() {
    return (this.points[this.cursor++] ??= { z: 0, x: 0 })
  }

  // Copy units, events and zones through here before drawing them.
  at(x: number, z: number) {
    const v = this.next()
    v.x = x
    v.z = z
    return v
  }

  radial(p: Vec, angle: number, r: number) {
    this.angle = angle
    this.width = r
    return this.turn(p)
  }

  private turn(p: Vec) {
    const { angle, width: r } = this
    const v = this.next()
    v.x = p.x + r * Math.cos(angle)
    v.z = p.z + r * Math.sin(angle)
    return v
  }

  lerp(p: Vec, q: Vec, t: number) {
    this.span = t
    return this.between(p, q)
  }

  private between(p: Vec, q: Vec) {
    const t = this.span
    const v = this.next()
    v.x = p.x + (q.x - p.x) * t
    v.z = p.z + (q.z - p.z) * t
    return v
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
    y?: number,
    start?: number,
    sweep?: number,
    innerAlpha?: number,
    rise?: number,
    taper?: boolean,
  ) {
    this.width = r
    this.endWidth = width
    this.alpha = opacity
    this.y = y ?? 0.065
    this.angle = start ?? 0
    this.span = sweep ?? TAU
    this.endAlpha = innerAlpha ?? 1
    this.endY = rise ?? 0
    this.sweep(p, c, taper)
  }

  private sweep(p: Vec, c: Color, taper?: boolean) {
    const r = this.width,
      width = this.endWidth,
      opacity = this.alpha,
      y = this.y,
      start = this.angle,
      sweep = this.span,
      innerAlpha = this.endAlpha,
      rise = this.endY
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
    // Turn through fields. A double carried by a loop variable is boxed on
    // every pass until the code reaches V8's top tier.
    this.dx = Math.cos(start)
    this.dz = Math.sin(start)
    let n = this.n,
      v = 3 * n,
      k = 4 * n,
      i = this.i
    this.fade = 1
    for (let j = 0; j <= count; j++) {
      const dx = this.dx,
        dz = this.dz,
        t = j / count
      if (taper) this.fade = 4 * t * (1 - t)
      const f = this.fade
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
      this.dx = dx * cos - dz * sin
      this.dz = dz * cos + dx * sin
    }
    this.n = n
    this.i = i
  }

  // Horizontal ribbon between two heights. Widths are half widths.
  ribbon(
    p: Vec,
    q: Vec,
    y: number,
    endY: number,
    w: number,
    endW: number,
    c: Color,
    a: number,
    endA?: number,
  ) {
    this.y = y
    this.endY = endY
    this.width = w
    this.endWidth = endW
    this.alpha = a
    this.endAlpha = endA ?? a
    this.quad(p, q, c)
  }

  private quad(p: Vec, q: Vec, c: Color) {
    if (this.n + 4 > this.xyz.count) return
    const { y, endY, width: w, endWidth: endW, alpha: a, endAlpha: endA } = this
    const px = p.x,
      pz = p.z,
      qx = q.x,
      qz = q.z
    const x = qx - px,
      z = qz - pz
    // A point has no direction. Dividing its zeros by any length is safe.
    const len = Math.max(Number.MIN_VALUE, Math.sqrt(x * x + z * z))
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
    let k = 4 * n
    for (let j = 0; j < 4; j++) {
      rgba[k++] = red
      rgba[k++] = green
      rgba[k++] = blue
      k++
    }
    rgba[k - 13] = rgba[k - 9] = a
    rgba[k - 5] = rgba[k - 1] = endA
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

  // A curled blade with a pale lip. The bend stays visible from overhead.
  blade(p: Vec, angle: number, y: number, size: number, a: number, paint: Blade) {
    this.angle = angle
    this.y = y
    this.width = size
    this.alpha = a
    this.curl(p, paint)
  }

  private curl(p: Vec, { base, accent }: Blade) {
    const { angle, y, width: size, alpha: a } = this
    const fold = this.radial(p, angle + 0.17, size * 0.56)
    const tip = this.radial(p, angle, size)
    const h = y + size * 0.19,
      top = y + size * 0.6,
      w = size * 0.29
    this.ribbon(p, fold, y, h, 0, w, base, a)
    this.ribbon(fold, tip, h, top, w, 0, accent, a)
    if (!this.low) this.ribbon(p, tip, y, top, size * 0.075, 0, white, 0.12 * a, a)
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
  gem(p: Vec, y: number, r: number, h: number, c: Color, a: number, angle?: number) {
    this.y = y
    this.width = r
    this.endY = h
    this.alpha = a
    this.angle = angle ?? 0
    this.crystal(p, c)
  }

  private crystal(p: Vec, c: Color) {
    const { y, width: r, endY: h, alpha: a, angle } = this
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
