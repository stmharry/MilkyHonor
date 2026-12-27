import * as T from 'three'
import { finishes, type Finish } from './finish.ts'

export type Point = [x: number, y: number, z: number]
export type Ring = [y: number, radius: number, depth?: number, x?: number, z?: number]
export interface Motion {
  time: number
  travel: number
  breath: number
  stride: number
  step: number
  attack: number
  hurt: number
  damage: number
  blink: number
}
type Pose = (bone: T.Bone, m: Motion) => void
interface Joint {
  parent: number
  pivot: T.Vector3
  pose: Pose
}

// Rigid parts share one indexed surface and draw call. Author in bind space,
// then rotate each part about its own hinge without stretching its neighbours.
export class Sculpt {
  readonly joints: Joint[] = [{ parent: -1, pivot: new T.Vector3(), pose() {} }]
  readonly position: number[] = []
  readonly color: number[] = []
  readonly polish: number[] = []
  readonly triangles: number[] = []
  readonly bone: number[] = []
  readonly weight: number[] = []

  finish() {
    const g = new T.BufferGeometry()
    g.setIndex(this.triangles)
    g.setAttribute('position', new T.Float32BufferAttribute(this.position, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.color, 3))
    g.setAttribute('finish', new T.Uint8BufferAttribute(this.polish, 3, true))
    g.setAttribute('skinIndex', new T.Uint8BufferAttribute(this.bone, 4))
    g.setAttribute('skinWeight', new T.Uint8BufferAttribute(this.weight, 4, true))
    g.computeVertexNormals()
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return { geometry: g, joints: this.joints }
  }
}

const tau = 2 * Math.PI
export const sides = [-1, 1] as const

export class Part {
  constructor(
    private sculpt: Sculpt,
    private joint = 0,
    private transform = new T.Matrix4(),
    private finish?: Finish,
  ) {}

  surface(finish: Finish) {
    return new Part(this.sculpt, this.joint, this.transform, finish)
  }

  private vertex(point: T.Vector3, tint: T.Color, finish: Finish, light: number) {
    const s = this.sculpt
    const { x, y, z } = point.applyMatrix4(this.transform)
    const [roughness, metalness, glow] = finishes[finish]
    // Broad mineral bands in bind space. A weathered vein is slightly
    // warmer and rougher, with no texture lookup or moving grain.
    const wear = finish === 'stone' ? .5 + .5 * Math.sin(7*x + 5*y - 3*z + Math.sin(8*z)) : 0
    s.position.push(x, y, z)
    s.color.push(tint.r * light * (1-.05*wear), tint.g * light * (1-.095*wear), tint.b * light * (1-.15*wear))
    s.polish.push(roughness + Math.round(29*wear), metalness, glow)
    s.bone.push(this.joint, 0, 0, 0)
    s.weight.push(255, 0, 0, 0)
    return s.position.length / 3 - 1
  }

  // Bones are aligned with the model axes at rest, including on mirrored limbs.
  hinge(at: Point, pose: Pose) {
    const pivot = new T.Vector3(...at).applyMatrix4(this.transform)
    const index = this.sculpt.joints.push({parent: this.joint, pivot, pose}) - 1
    return new Part(this.sculpt, index, this.transform, this.finish)
  }

  at(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0) {
    const local = new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ'))
    local.setPosition(x, y, z)
    return new Part(this.sculpt, this.joint, this.transform.clone().multiply(local), this.finish)
  }

  around(count: number, radius: number, fn: (part: Part, i: number) => void, offset = 0) {
    for (let i = 0; i < count; ++i) {
      const a = tau * i / count + offset
      fn(this.at(radius * Math.sin(a), 0, radius * Math.cos(a), a), i)
    }
  }

  // An isolated plane keeps the ridges between gem cuts and roof tiles sharp.
  face(color: number, a: Point, b: Point, c: Point, d?: Point, light: number | [a: number, b: number, c: number, d?: number] = 1) {
    const s = this.sculpt
    const start = s.position.length / 3
    const tint = new T.Color(color)
    const finish = this.finish ?? paint(color)
    const v = new T.Vector3()
    this.vertex(v.set(...a), tint, finish, typeof light === 'number' ? light : light[0])
    this.vertex(v.set(...b), tint, finish, typeof light === 'number' ? light : light[1])
    this.vertex(v.set(...c), tint, finish, typeof light === 'number' ? light : light[2])
    if (d) this.vertex(v.set(...d), tint, finish, typeof light === 'number' ? light : light[3] ?? light[2])
    s.triangles.push(start, start + 1, start + 2)
    if (d) s.triangles.push(start, start + 2, start + 3)
  }

  // A sequence of horizontal elliptical sections, bottom to top. Single
  // vertex poles close the ends. Split edges preserve crisp mineral facets.
  loft(color: number, rings: Ring[], n = 10, cut = false) {
    const s = this.sculpt
    const tint = new T.Color(color)
    const finish = this.finish ?? paint(color)
    const point = new T.Vector3()
    const vertex = (r: Ring, i: number, light: number) => {
      const [y, rx, rz = rx, x = 0, z = 0] = r
      const a = tau * i / n
      point.set(x + rx * Math.sin(a), y, z + rz * Math.cos(a))
      return this.vertex(point, tint, finish, light)
    }
    const surface = (a: number, b: number, c: number, d: number) => {
      if (a !== b) s.triangles.push(a, b, c)
      if (d !== c) s.triangles.push(a, c, d)
    }
    let prev: number[] = []
    for (let k = 0; k < rings.length; ++k) {
      const r = rings[k]
      const light = 0.71 + 0.34 * k / (rings.length - 1)
      if (cut) {
        if (!k) continue
        const lower = rings[k-1]
        for (let i = 0; i < n; ++i) {
          const l = light * [1.18, .78, 1, .87][i%4]
          const a = vertex(lower, i, l * .78)
          const b = lower[1] ? vertex(lower, i+1, l * .78) : a
          const c = vertex(r, i+1, l)
          const d = r[1] ? vertex(r, i, l) : c
          surface(a, b, c, d)
        }
      } else {
        const row: number[] = []
        for (let i = 0; i < n; ++i) row.push(!r[1] && i ? row[0] : vertex(r, i, light))
        if (k) for (let i = 0; i < n; ++i) {
          const j = (i+1)%n
          surface(prev[i],prev[j],row[j],row[i])
        }
        prev = row
      }
    }
  }

  oval(c: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, roll = 0, n = 8) {
    const rings: Ring[] = []
    const rows = Math.ceil(n * .5)
    for (let i = 0; i <= rows; ++i) {
      const a = Math.PI * i / rows
      const r = i === rows ? 0 : Math.sin(a)
      rings.push([-ry*Math.cos(a), rx*r, rz*r])
    }
    this.at(x,y,z,0,0,roll).loft(c,rings,n)
  }

  gem(c: number, x: number, y: number, z: number, w: number, h: number, d = w, n = 6) {
    this.at(x,y,z).loft(c,[[-h,0],[-h*.22,w,d],[h*.48,w*.88,d*.88],[h,0]],n,true)
  }

  band(c: number, y: number, r: number, h: number, n = 12) {
    this.loft(c,[[y-h/2,0],[y-h/2,r*.92],[y-h*.25,r],[y+h*.25,r],[y+h/2,r*.92],[y+h/2,0]],n)
  }
}

export const ink = 0x242038, shadow = 0x33445c, ivory = 0xffefd1, sand = 0xd2ac82
export const brass = 0xe49b45, gold = 0xffd87a, white = 0xfffdf2
export const blue = {deep:0x243375, mid:0x276bdf, gem:0x36dcff, glow:0xc6ffff}
export const red = {deep:0x912944, mid:0xf44138, gem:0xff7644, glow:0xffec98}
export type Enamel = typeof blue

// Shared pigments have the same finish on both teams. A part can opt into
// a different material when the same ivory is used for stone or armour.
function paint(color: number): Finish {
  switch (color) {
    case brass: return 'bronze'
    case gold: return 'gilt'
    case ivory:
    case white: return 'porcelain'
    case blue.deep:
    case red.deep:
    case blue.mid:
    case red.mid: return 'lacquer'
    case blue.gem:
    case red.gem:
    case blue.glow:
    case red.glow: return 'cabochon'
    default: return 'down'
  }
}
