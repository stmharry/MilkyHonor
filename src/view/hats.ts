import type { UploadStage } from './upload.ts'
import * as T from 'three'
import { hatSocket } from '../art/cosmetics.ts'
import { MeshBuilder } from '../art/mesh.ts'
import type { Unit } from '../sim/types.ts'

export const VISIBLE_HATS = 22
const scaleByHeight = Array.from({ length: VISIBLE_HATS }, (_, i) =>
  Math.max(0.41, 1.08 * Math.pow(0.926, i)),
)
const turnByHeight = Array.from({ length: VISIBLE_HATS }, (_, i) => 0.08 * Math.sin(i))
const names = ['crown', 'chef', 'wizard', 'frog', 'cowboy', 'party', 'egg', 'top', 'halo']
const rise = [0.45, 0.52, 0.68, 0.42, 0.44, 0.67, 0.32, 0.5]
const gold = 0xffc344,
  lemon = 0xffed90,
  silk = 0xfff4d6,
  ink = 0x222340,
  cherry = 0xf34566
const tau = 2 * Math.PI

// Paint each hat once. Brims, jewels and the two frog eyes share its draw.
function makeHat(style: number) {
  const m = new MeshBuilder()
  const band = (y: number, r: number, top: number, h: number, color: number) =>
    m.pillar([0, y, 0], r, top, h, color, 12)
  switch (style) {
    case 0:
      band(0.19, 0.39, 0.43, 0.34, gold)
      band(0.29, 0.365, 0.368, 0.21, 0xa9225b)
      band(0.07, 0.446, 0.45, 0.08, lemon)
      for (let i = 0; i < 6; i++) {
        const a = (i * tau) / 6,
          x = 0.38 * Math.sin(a),
          z = 0.38 * Math.cos(a)
        m.pillar([x, 0.37, z], 0.17, 0.016, 0.34, i % 2 ? gold : lemon, 4)
        m.rock([x * 1.12, 0.2, z * 1.12], [0.068, 0.093, 0.068], i % 2 ? 0x15eaee : cherry)
      }
      break
    case 1:
      band(0.15, 0.355, 0.35, 0.28, silk)
      band(0.12, 0.364, 0.36, 0.08, cherry)
      for (let i = 0; i < 5; i++) {
        const a = (i * tau) / 5
        m.rock(
          [0.245 * Math.sin(a), 0.36, 0.245 * Math.cos(a)],
          [0.26, 0.228, 0.26],
          i % 2 ? 0xe0f1ff : 0xffffff,
        )
      }
      m.rock([0, 0.4, 0], [0.3, 0.2, 0.3], 0xffffff)
      break
    case 2:
      band(0.055, 0.59, 0.55, 0.082, 0x5936af)
      m.pillar([0, 0.385, 0], 0.39, 0.025, 0.71, 0x865ae6, 10, [0, 0, -0.12])
      band(0.178, 0.388, 0.344, 0.115, 0xffaf47)
      m.rock([0, 0.21, 0.39], [0.11, 0.11, 0.061], 0x68fff9)
      m.rock([0.05, 0.745, 0], [0.08, 0.085, 0.08], lemon)
      break
    case 3:
      band(0.08, 0.564, 0.428, 0.132, 0x4ad88d)
      band(0.253, 0.42, 0.35, 0.29, 0x27b97c)
      band(0.172, 0.425, 0.41, 0.061, lemon)
      for (const x of [-0.208, 0.208]) {
        m.rock([x, 0.36, 0.24], [0.15, 0.16, 0.151], 0xb0ff70)
        m.rock([x, 0.4, 0.341], [0.07, 0.073, 0.062], ink)
      }
      break
    case 4:
      m.oval([0, 0.09, 0], [0.694, 0.078, 0.52], 0xe59139, undefined, 10)
      for (const s of [-1, 1])
        m.oval([s * 0.49, 0.149, 0], [0.203, 0.06, 0.386], 0xffb348, [0, 0, s * 0.55], 8)
      band(0.276, 0.391, 0.312, 0.33, 0xcf6624)
      band(0.197, 0.391, 0.37, 0.097, 0x652951)
      m.rock([0, 0.18, 0.382], [0.11, 0.12, 0.035], lemon)
      break
    case 5:
      band(0.058, 0.44, 0.405, 0.1, 0x56ebec)
      band(0.363, 0.383, 0.031, 0.655, cherry)
      band(0.242, 0.285, 0.246, 0.095, 0xffd74d)
      band(0.461, 0.17, 0.118, 0.077, 0xfff1be)
      m.rock([0, 0.694, 0], [0.102, 0.106, 0.102], 0x59e7f8)
      break
    case 6:
      band(0.071, 0.358, 0.453, 0.123, 0x8e3248)
      m.oval([0.05, 0.16, 0], [0.525, 0.168, 0.426], cherry, [0, 0, 0.13], 10)
      m.oval([-0.065, 0.266, 0.097], [0.378, 0.076, 0.304], 0xffffea, undefined, 10)
      m.oval([-0.11, 0.325, 0.118], [0.18, 0.117, 0.17], 0xffb317, undefined, 8)
      break
    case 7:
      band(0.052, 0.566, 0.535, 0.083, ink)
      band(0.296, 0.344, 0.421, 0.43, 0x343058)
      band(0.204, 0.381, 0.398, 0.119, 0x9b71fb)
      band(0.515, 0.434, 0.421, 0.053, 0x6758a6)
      m.rock([0, 0.19, 0.386], [0.078, 0.09, 0.056], gold)
      break
    default:
      // Additive glints encircle the last physical crown after the budget.
      for (let i = 0; i < 16; i++) {
        const a = (i * tau) / 16,
          b = ((i + 1) * tau) / 16
        m.beam(
          [0.67 * Math.sin(a), 0, 0.67 * Math.cos(a)],
          [0.67 * Math.sin(b), 0, 0.67 * Math.cos(b)],
          0.035,
          0xffb01c,
          0.035,
          4,
        )
        if (!(i % 2)) m.rock([0.79 * Math.sin(a), 0.14, 0.79 * Math.cos(a)], [0.065, 0.177, 0.065], lemon)
      }
  }
  return m.geometry()
}

const up = new T.Vector3(0, 1, 0)
export class HatTowers {
  private motion = new WeakMap<
    T.Group,
    {
      socket: T.Object3D
      last: number
      phase: number
      run: number
      x: number
      z: number
    }
  >()
  private material = new T.MeshLambertMaterial({ vertexColors: true })
  private glow = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  private meshes: T.InstancedMesh[] = []
  private matrix = new T.Matrix4()
  private rotation = new T.Quaternion()
  private yaw = new T.Quaternion()
  private point = new T.Vector3()
  private axis = new T.Vector3()
  private scale = new T.Vector3()
  constructor(private scene: T.Scene) {}

  begin() {
    for (const m of this.meshes) if (m) m.count = 0
  }
  warm(stage: UploadStage) {
    this.begin()
    for (let i = 0; i < names.length; i++) this.add(i, 1, false)
    this.end()
    const fresh = this.meshes.filter((m) => !m.parent)
    if (fresh.length) stage.draw(...fresh)
    for (const m of fresh) this.scene.add(m)
    this.begin()
    this.end()
  }
  private add(style: number, size: number, attach = true) {
    let mesh = this.meshes[style]
    if (!mesh || mesh.count === mesh.instanceMatrix.count) {
      const first = mesh
      mesh = new T.InstancedMesh(
        first?.geometry ?? makeHat(style),
        style === 8 ? this.glow : this.material,
        first ? first.instanceMatrix.count * 2 : 64,
      )
      mesh.count = 0
      mesh.name = 'cappa-' + names[style]
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      if (first) {
        mesh.instanceMatrix.array.set(first.instanceMatrix.array)
        mesh.count = first.count
        first.removeFromParent()
        first.dispose()
      }
      mesh.castShadow = mesh.receiveShadow = style !== 8
      if (attach) this.scene.add(mesh)
      this.meshes[style] = mesh
    }
    this.scale.setScalar(size)
    mesh.setMatrixAt(mesh.count++, this.matrix.compose(this.point, this.rotation, this.scale))
  }
  stack(root: T.Group, u: Unit, time: number, size: number) {
    let swing = this.motion.get(root)
    if (!swing) {
      swing = {
        socket: hatSocket(root, u.hero!, u.accessory),
        last: time,
        phase: time * 2.2 + u.id * 1.6,
        run: 0,
        x: 0,
        z: 0,
      }
      this.motion.set(root, swing)
    }
    swing.socket.getWorldPosition(this.point)
    const count = Math.min(VISIBLE_HATS, u.hats!)
    // Integrate phase across starts, stops and fast turns. Multiplying the
    // absolute clock by a changing cadence would teleport the top of the stack.
    const dt = Math.max(0, Math.min(0.15, time - swing.last))
    swing.last = time
    const amount = 1 - Math.exp(-10 * dt)
    swing.run += (Number(!!u.moving) - swing.run) * amount
    swing.x += ((u.moving ? u.dir.x * 0.17 : 0) - swing.x) * amount
    swing.z += ((u.moving ? u.dir.z * 0.17 : 0) - swing.z) * amount
    swing.phase += dt * (2.2 + swing.run * 5.2)
    const phase = swing.phase
    const wave = (0.048 + swing.run * 0.122) * Math.sin(phase)
    const facing = root.rotation.y
    this.point.y += size * (0.012 + (0.008 + swing.run * 0.019) * Math.sin(phase * 2))
    for (let i = 0; i < count; i++) {
      const style = u.hats! > VISIBLE_HATS && i === count - 1 ? 0 : (u.id * 3 + i * 5) % 8
      const k = size * scaleByHeight[i]
      const lean = wave * Math.sin(i * 0.57 + phase * 0.5)
      this.axis.set(lean - swing.x, 1, 0.4 * lean - swing.z).normalize()
      this.rotation
        .setFromUnitVectors(up, this.axis)
        .multiply(this.yaw.setFromAxisAngle(up, facing + turnByHeight[i]))
      this.add(style, k)
      this.point.addScaledVector(this.axis, rise[style] * k)
    }
    if (u.hats! > VISIBLE_HATS) {
      this.rotation.setFromAxisAngle(up, time * 1.7)
      this.add(8, size * (0.77 + 0.07 * Math.cos(time * 4)))
    }
    return this.point.y
  }
  end() {
    let visible = 0
    for (const m of this.meshes)
      if (m) {
        m.visible = m.count > 0
        if (!m.visible) continue
        visible++
        // A 64-slot block is 4 KiB. The single bufferSubData path
        // avoids allocating, sorting and merging new update ranges per hat.
        m.instanceMatrix.needsUpdate = true
      }
    return visible
  }
  dispose() {
    for (const m of this.meshes)
      if (m) {
        m.removeFromParent()
        m.geometry.dispose()
        m.dispose()
      }
    this.meshes.length = 0
    this.material.dispose()
    this.glow.dispose()
  }
}
