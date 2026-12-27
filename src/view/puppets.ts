import * as T from 'three'
import { makeActor, type Actor } from '../art/index.ts'
import type { Unit, Vec } from '../sim/types.ts'
import { makePiece } from './pieces.ts'
import { shadowTexture } from './surface.ts'
import { Waves } from './waves.ts'
import { Wardrobe } from './wardrobe.ts'
import { Mirages } from './mirages.ts'

type Puppet = Pick<Unit, 'id' | 'kind' | 'hero' | 'team' | 'skin' | 'accessory' | 'tier'> & {
  group: T.Group
  actor?: Actor
  piece?: ReturnType<typeof makePiece>
  caster?: T.Mesh
  cost: number
  distance: number
  ring: { visible: boolean; radius: number; color: number }
  shade: { visible: boolean; extent: number }
  seen: number
  frame: number
  resumed: boolean
  height: number
  low: boolean
  poseSpeed: number
}

function matches(p: Puppet, u: Unit) {
  return (
    p.kind === u.kind &&
    p.team === u.team &&
    p.hero === u.hero &&
    p.skin === u.skin &&
    p.accessory === u.accessory &&
    (u.kind !== 'tower' || p.tier === u.tier)
  )
}

function drop(p: Puppet) {
  p.actor?.dispose()
  p.piece?.dispose()
  p.group.removeFromParent()
  p.group.clear()
}

const lanes: Partial<Record<Unit['kind'], number>> = {
  melee: 0,
  ranged: 2,
  siege: 4,
  super: 6,
  vanguard: 8,
}
function reserveIndex(p: Pick<Unit, 'kind' | 'team'>) {
  const base = lanes[p.kind]
  return p.team === 2 || base === undefined ? -1 : base + p.team
}

// A wide spectator shot can include both halves of the jungle. Reuse the
// same pose table format for the matching camps. Bosses still cast shadows,
// and buildings can independently fade when they occlude a followed hero.
const camps: Partial<Record<Unit['kind'], number>> = { boar: 5, wisp: 6, sprite: 7, red: 8, blue: 9 }
function batchIndex(p: Pick<Unit, 'kind' | 'team'>) {
  return p.team === 2 ? (camps[p.kind] ?? -1) : reserveIndex(p) >> 1
}

const colors = [0x79eaff, 0xff5753, 0x9fff86, 0xffb545, 0xffed87].map((color) => new T.Color(color))

// Battle already culls by team vision and camera. Rebuild only the visible
// prefix each frame, so a hidden opponent cannot leave a stale ground mark.
class GroundLayer {
  private mesh: T.InstancedMesh
  private matrix = new T.Matrix4()
  constructor(
    private geometry: T.BufferGeometry,
    private material: T.MeshBasicMaterial,
    private order: number,
  ) {
    this.mesh = this.make(32)
  }
  private make(count: number) {
    const mesh = new T.InstancedMesh(this.geometry, this.material, count)
    mesh.renderOrder = this.order
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    return mesh
  }
  begin(max: number) {
    if (max > this.mesh.instanceMatrix.count) {
      this.dispose()
      this.mesh = this.make(T.MathUtils.ceilPowerOfTwo(max))
    }
    this.mesh.count = 0
  }
  add(x: number, y: number, z: number, w: number, h: number, color?: T.Color) {
    const i = this.mesh.count++
    this.mesh.setMatrixAt(i, this.matrix.makeScale(w, 1, h).setPosition(x, y, z))
    if (color) this.mesh.setColorAt(i, color)
  }
  end(scene: T.Scene) {
    const { mesh } = this
    if (!mesh.count) {
      mesh.removeFromParent()
      return
    }
    if (!mesh.parent) scene.add(mesh)
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.dispose()
  }
}

/** Match-owned models. Only this frame's visible units are attached to the scene. */
export class Puppets {
  private active = new Map<number, Puppet>()
  private reserve: Puppet[][] = Array.from({ length: 10 }, () => [])
  private waves: Waves
  private wardrobe?: Wardrobe
  private doubles?: Mirages
  private copies = 0
  private casters: (Puppet | undefined)[] = []
  private frame = 0
  private shade = shadowTexture()
  private shadowMat = new T.MeshBasicMaterial({
    map: this.shade,
    depthWrite: false,
    transparent: true,
    opacity: 0.67,
  })
  private shadowGeo = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  private ringGeo = new T.RingGeometry(0.918, 1, 54).rotateX(-Math.PI / 2)
  private ringMat = new T.MeshBasicMaterial({ transparent: true, opacity: 0.91, depthWrite: false })
  private shades = new GroundLayer(this.shadowGeo, this.shadowMat, 1)
  private rings = new GroundLayer(this.ringGeo, this.ringMat, 2)
  changed = false

  constructor(private scene: T.Scene) {
    this.waves = new Waves(scene)
  }

  begin(low: boolean) {
    this.frame++
    this.copies = 0
    this.changed = false
    this.shadowMat.opacity = low ? 0.66 : 0.49
  }

  private create(u: Unit, low: boolean): Puppet {
    const group = new T.Group()
    const actor = u.hero ? makeActor(u.hero, u, low) : undefined
    const piece = u.kind === 'hero' || u.kind === 'clone' ? undefined : makePiece(u.kind, u.team, u.tier)
    const model = actor ?? piece!
    const scale = actor ? Math.max(0.94, Math.pow(2.33 / Math.max(0.7, actor.height), 0.6)) * 1.12 : 1
    model.root.scale.multiplyScalar(scale)
    const height = model.height * scale
    group.add(model.root)
    let caster: T.Mesh | undefined
    let cost = 0
    model.root.traverse((node) => {
      if (!(node instanceof T.Mesh) || node === actor?.accessory) return
      cost++
      if (node.castShadow) caster = node
    })
    const { kind, hero, team, skin, accessory, tier } = u
    return {
      id: u.id,
      kind,
      hero,
      team,
      skin,
      accessory,
      tier,
      group,
      actor,
      piece,
      caster,
      cost,
      distance: 0,
      ring: { visible: false, radius: 1, color: 0 },
      shade: { visible: true, extent: 1 },
      seen: -Infinity,
      frame: -1,
      resumed: false,
      height,
      low,
      poseSpeed: 0,
    }
  }

  // Team-vision broadcasts omit hidden seats even from the scoreboard.
  // Keep seen heroes by ID, evicting the oldest absent seat on roster changes.
  private makeRoom() {
    let seats = 0
    let oldest: Puppet | undefined
    for (const p of this.active.values()) {
      if (p.kind !== 'hero') continue
      seats++
      if (p.frame !== this.frame && (!oldest || p.frame < oldest.frame)) oldest = p
    }
    if (seats >= 10 && oldest) {
      this.active.delete(oldest.id)
      drop(oldest)
    }
  }

  take(u: Unit, low: boolean) {
    let p = this.active.get(u.id)
    if (p && !matches(p, u)) {
      this.active.delete(u.id)
      drop(p)
      p = undefined
    }
    if (!p) {
      if (u.kind === 'hero') this.makeRoom()
      p = this.reserve[reserveIndex(u)]?.pop() ?? this.create(u, low)
      p.id = u.id
      this.active.set(u.id, p)
    }
    p.resumed = !p.group.parent && p.frame !== -1
    if (!p.group.parent) {
      this.changed = true
      const root = (p.actor ?? p.piece!).root
      p.shade.extent = p.actor ? 1.12 : Math.max(0.66, u.r * 1.46)
      p.group.position.set(u.x, 0, u.z)
      root.rotation.y = Math.atan2(u.dir.x, u.dir.z)
      root.position.y = 0
      p.group.visible = root.visible = p.shade.visible = true
      p.ring.visible = false
      p.poseSpeed = 0
      p.piece?.reset()
      if (batchIndex(p) >= 0) this.waves.rigs.add(p.group)
      else this.scene.add(p.group)
    }
    if (p.actor && p.low !== low) {
      p.actor.detail(low)
      p.low = low
    }
    if (p.kind === 'clone' && p.frame !== this.frame) this.copies++
    p.frame = this.frame
    return p
  }

  end(time: number, remaining = Infinity, focus?: Vec) {
    this.shades.begin(this.active.size)
    this.rings.begin(this.active.size)
    let count = 0
    this.waves.begin()
    this.doubles?.begin()
    this.wardrobe?.begin()
    for (const p of this.active.values()) {
      if (p.frame === this.frame) {
        if (p.actor?.accessory && p.actor.root.visible)
          (this.wardrobe ??= new Wardrobe()).add(p.hero!, p.actor.accessory)
        if (p.group.parent === this.waves.rigs) {
          p.group.updateMatrixWorld(true)
          this.waves.add(batchIndex(p), p.piece!.mesh, p.team)
        } else if (
          this.copies > 1 &&
          p.kind === 'clone' &&
          (p.hero === 'tea' || p.hero === 'little') &&
          p.caster instanceof T.SkinnedMesh
        ) {
          const doubles = (this.doubles ??= new Mirages())
          if (p.group.parent !== doubles.rigs) {
            doubles.rigs.add(p.group)
            this.changed = true
          }
          if (p.actor!.root.visible) {
            p.group.updateMatrixWorld(true)
            doubles.add(p.hero, p.skin, p.caster)
          }
        } else if (!p.actor || p.actor.root.visible) {
          if (p.group.parent !== this.scene) {
            this.scene.add(p.group)
            this.changed = true
          }
          remaining -= p.cost
          if (p.caster) this.casters[count++] = p
        }
        const { x, z } = p.group.position
        const { shade, ring } = p
        if (shade.visible) this.shades.add(x + 0.08, 0.025, z + 0.02, shade.extent, shade.extent * 0.86)
        if (ring.visible) this.rings.add(x, 0.04, z, ring.radius, ring.radius, colors[ring.color])
        continue
      }
      if (p.group.visible) {
        this.changed = true
        p.group.visible = false
        p.group.removeFromParent()
      }
      if (p.kind === 'hero') continue
      const bin = this.reserve[reserveIndex(p)]
      if (!bin && !p.actor && time >= p.seen && time - p.seen <= 2) continue
      this.active.delete(p.id)
      if (bin && bin.length < 6) bin.push(p)
      else drop(p)
    }
    this.shades.end(this.scene)
    this.rings.end(this.scene)
    remaining -= this.waves.end() + (this.wardrobe?.end(this.scene) ?? 0) + 2 // shades and rings
    remaining -= 2 * (this.doubles?.end(this.scene) ?? 0) // colour and depth
    // In a crowded overview, reserve all colour draws and contact shadows.
    // Only rank extra shadow-map draws under pressure. Keep the nearest
    // characters first. A decoy has exactly the same priority as its owner.
    if (count > remaining && focus) {
      for (let i = 0; i < count; i++) {
        const p = this.casters[i]!
        const { x, z } = p.group.position
        p.distance = (x - focus.x) ** 2 + (z - focus.z) ** 2 + (p.actor ? 0 : 1e5)
        let j = i
        while (j && this.casters[j - 1]!.distance > p.distance) {
          this.casters[j] = this.casters[j - 1]
          j--
        }
        this.casters[j] = p
      }
    }
    for (let i = 0; i < count; i++) {
      const mesh = this.casters[i]!.caster!
      const enabled = i < remaining
      if (mesh.castShadow !== enabled) {
        mesh.castShadow = enabled
        this.changed = true
      }
      this.casters[i] = undefined
    }
  }

  dispose() {
    for (const p of this.active.values()) drop(p)
    this.active.clear()
    for (const bin of this.reserve) {
      for (const p of bin) drop(p)
      bin.length = 0
    }
    this.shades.dispose()
    this.rings.dispose()
    this.waves.dispose()
    this.doubles?.dispose()
    this.wardrobe?.dispose()
    this.shade.dispose()
    this.shadowGeo.dispose()
    this.shadowMat.dispose()
    this.ringGeo.dispose()
    this.ringMat.dispose()
  }
}
