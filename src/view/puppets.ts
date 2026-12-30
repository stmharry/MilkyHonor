import * as T from 'three'
import { makeActor, type Actor } from '../art/index.ts'
import { SLOTS, type Unit, type Arena, type Look } from '../sim/types.ts'
import { copyLook } from '../sim/looks.ts'
import { enamelBody, type Coat } from './sunlight.ts'
import type { UploadStage } from './upload.ts'
import { makePiece } from './pieces.ts'
import { makePracticeDummy } from './practice-dummy.ts'
import { shadowTexture } from './surface.ts'
import { Waves } from './waves.ts'
import { Wardrobe } from './wardrobe.ts'
import { Mirages } from './mirages.ts'

type Model = Pick<Unit, 'id' | 'kind' | 'hero' | 'dummy' | 'team' | 'tier'> & Look & { owner?: number }
type Puppet = Model & {
  cover?: Coat
  group: T.Group
  actor?: Actor
  piece?: ReturnType<typeof makePiece>
  caster?: T.Mesh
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
    p.dummy === u.dummy &&
    // Recall belongs to the effects pass and never changes a rig lease.
    (p.skin ?? 'classic') === (u.skin ?? 'classic') &&
    p.signature === u.signature &&
    p.head === u.head &&
    p.face === u.face &&
    p.back === u.back &&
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
// Prime a complete wave even when TV can see all three lanes. Siege and
// vanguard reinforcements also appear on the bridge, well after the first wave.
const stock = [
  // kind, Classic, Duel, ARAM
  ['melee', 6, 2, 2],
  ['ranged', 3, 1, 2],
  ['siege', 6, 1, 2],
  ['super', 3, 1, 1],
  ['vanguard', 3, 0, 1],
] as const
function reserveIndex(p: Pick<Unit, 'kind' | 'team' | 'tier'>) {
  if (p.team === 2) {
    if (p.kind === 'tyrant') return 15
    if (p.kind === 'overlord') return 16
    return camps[p.kind] === undefined ? -1 : 5 + camps[p.kind]!
  }
  if (p.kind === 'crystal') return 17 + p.team
  if (p.kind === 'tower') return 19 + 2 * Math.max(0, Math.min(2, p.tier - 1)) + p.team
  const base = lanes[p.kind]
  return base === undefined ? -1 : base + p.team
}

// A wide spectator shot can include both halves of the jungle. Reuse the
// same pose table format for the matching camps. Bosses still cast shadows,
// and buildings can independently fade when they occlude a followed hero.
const camps: Partial<Record<Unit['kind'], number>> = { boar: 5, wisp: 6, sprite: 7, red: 8, blue: 9 }
function batchIndex(p: Pick<Unit, 'kind' | 'team'>) {
  return p.team === 2 ? (camps[p.kind] ?? -1) : (lanes[p.kind] ?? -1) >> 1
}

const colors = [0x79eaff, 0xff5753, 0x9fff86, 0xffb545, 0xffed87].map((color) => new T.Color(color))

// Battle already culls by team vision and camera. Rebuild only the visible
// prefix each frame, so a hidden opponent cannot leave a stale ground mark.
class GroundLayer {
  private mesh: T.InstancedMesh
  constructor(
    private geometry: T.BufferGeometry,
    private material: T.MeshBasicMaterial,
    private layer: 'shade' | 'ring',
  ) {
    this.mesh = this.make(96)
  }
  private make(count: number) {
    const mesh = new T.InstancedMesh(this.geometry, this.material, count)
    mesh.renderOrder = this.layer === 'shade' ? 1 : 2
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    return mesh
  }
  warm(stage: UploadStage) {
    const { mesh } = this
    if (mesh.parent) return
    // Instancing and per-instance colour select distinct programs. Submit
    // one identity transform to the private stage, never a world position.
    if (this.layer === 'ring') mesh.setColorAt(0, colors[0])
    mesh.count = 1
    try {
      stage.draw(mesh)
    } finally {
      mesh.count = 0
    }
  }
  begin(max: number) {
    if (max > this.mesh.instanceMatrix.count) {
      this.dispose()
      this.mesh = this.make(T.MathUtils.ceilPowerOfTwo(max))
    }
    this.mesh.count = 0
  }
  add(p: Puppet) {
    // InstancedMesh initializes each slot to identity. Pack the current
    // visible prefix in place, including when a unit changes slots.
    const v = p.group.position
    const index = this.mesh.count++
    const matrix = this.mesh.instanceMatrix.array
    const offset = index * 16
    if (this.layer === 'ring') {
      matrix[offset] = matrix[offset + 5] = p.ring.radius
      matrix[offset + 12] = v.x
      matrix[offset + 13] = 0.04
      matrix[offset + 14] = v.z
      this.mesh.setColorAt(index, colors[p.ring.color])
    } else {
      matrix[offset] = p.shade.extent
      matrix[offset + 5] = p.shade.extent * 0.86
      matrix[offset + 12] = v.x + 0.08
      matrix[offset + 13] = 0.025
      matrix[offset + 14] = v.z + 0.02
    }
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
  private reserve: Puppet[][] = Array.from({ length: 25 }, () => [])
  private waves: Waves
  private wardrobe?: Wardrobe
  private doubles?: Mirages
  private echoes = new Map<number, Puppet[]>()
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
  private shades = new GroundLayer(this.shadowGeo, this.shadowMat, 'shade')
  private rings = new GroundLayer(this.ringGeo, this.ringMat, 'ring')

  constructor(private scene: T.Scene) {
    this.waves = new Waves(scene)
  }

  warmGround(stage: UploadStage) {
    this.shades.warm(stage)
    this.rings.warm(stage)
  }

  begin(low: boolean) {
    this.frame++
    this.shadowMat.opacity = low ? 0.66 : 0.49
  }

  private create(u: Model, low: boolean): Puppet {
    const group = new T.Group()
    const actor = u.dummy ? makePracticeDummy(u.team) : u.hero ? makeActor(u.hero, u, 'battle') : undefined
    const piece = u.kind === 'hero' || u.kind === 'clone' ? undefined : makePiece(u.kind, u.team, u.tier)
    const model = actor ?? piece!
    const scale =
      actor && !u.dummy ? Math.max(0.94, Math.pow(2.33 / Math.max(0.7, actor.height), 0.6)) * 1.12 : 1
    model.root.scale.multiplyScalar(scale)
    const height = model.height * scale
    group.add(model.root)
    let caster: T.Mesh | undefined
    model.root.traverse((node) => {
      if (!(node instanceof T.Mesh) || (actor && !(node instanceof T.SkinnedMesh))) return
      if (node.castShadow) caster = node
    })
    const { kind, hero, team, tier } = u
    return {
      id: u.id,
      kind,
      hero,
      dummy: u.dummy,
      team,
      ...copyLook(u),
      tier,
      group,
      actor,
      piece,
      caster,
      cover: actor ? enamelBody(actor.root) : undefined,
      owner: u.owner,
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

  // From a public seat take identity and clothing only. Even the warm-up
  // camera has no reason to know positions, orders or cooldowns.
  *prime(
    stage: UploadStage,
    arena: Arena,
    roster: readonly Unit[],
    low: boolean,
    progress: { heroesDone: number; heroesTotal: number; batches: number },
  ) {
    const hasTea = roster.some((u) => u.hero === 'tea')
    const seats = roster.map((u) => ({
      id: u.id,
      hero: u.hero,
      dummy: u.dummy,
      ...copyLook(u),
      team: u.team,
      tier: 0,
      kind: 'hero' as const,
      copies: u.hero === 'tea' ? 4 : u.hero === 'little' && hasTea ? 9 : 0,
    }))
    const index = arena.mode === 'classic' ? 1 : arena.mode === 'duel' ? 2 : 3
    const waves = stock.filter((row) => row[index])
    // Count complete batches, including the optional wardrobe pass. Clones
    // yield in groups of three and never count as roster heroes.
    progress.batches += progress.heroesTotal + waves.length + arena.camps.length + arena.structures.length
    for (const seat of seats) progress.batches += Math.floor(seat.copies / 3)
    if (seats.some((seat) => seat.hero && (seat.signature || SLOTS.some((slot) => seat[slot]))))
      progress.batches++
    const fittings: Puppet[] = []
    for (const look of seats) {
      if (!look.hero) continue
      let p = this.active.get(look.id)
      if (!p) {
        this.makeRoom()
        p = this.create(look, low)
        p.group.visible = false
        this.active.set(look.id, p)
      }
      if (p.actor?.accessories.length) fittings.push(p)
      if (!p.group.parent && p.frame === -1) {
        p.group.visible = true
        if (p.actor) for (const piece of p.actor.accessories) piece.visible = false
        try {
          stage.draw(p.group)
        } finally {
          p.group.visible = false
        }
      } else if (p.caster instanceof T.SkinnedMesh) {
        // A first paint in Battery can attach the entire roster without
        // drawing any skinned depth. Exercise that program in the private
        // sun pass without moving the live rig or copying its world pose.
        const skin = new T.SkinnedMesh(p.caster.geometry, p.caster.material)
        skin.bind(p.caster.skeleton, p.caster.bindMatrix)
        skin.frustumCulled = false
        skin.castShadow = true
        stage.draw(skin)
      }
      progress.heroesDone++
      yield
    }

    // A clone borrows its owner's model and palette, never its skeleton.
    // Reserve all concurrent bodies, including Little copying Tea.
    for (const look of seats) {
      if (!look.copies || !look.hero) continue
      const bin: Puppet[] = []
      this.echoes.set(look.id, bin)
      for (let j = 0; j < look.copies; j++) {
        const copy = this.create({ ...look, id: 0, kind: 'clone', owner: look.id }, low)
        copy.group.visible = false
        bin.push(copy)
        if (copy.actor?.accessories.length) fittings.push(copy)
        if (j === 0 && copy.caster instanceof T.SkinnedMesh) {
          copy.group.updateMatrixWorld(true)
          ;(this.doubles ??= new Mirages()).warm(stage, look.hero, copy.caster, look.copies)
        }
        if (j % 3 === 2) yield
      }
    }
    if (fittings.length) {
      const gear = (this.wardrobe ??= new Wardrobe())
      gear.begin()
      for (const fit of fittings) for (const piece of fit.actor!.accessories) gear.add(fit.hero!, piece)
      gear.warm(stage)
      yield
    }

    for (const row of waves) {
      const kind = row[0],
        count = row[index]
      for (const team of [0, 1] as const) {
        this.preparePieces(stage, { id: 0, kind, team, tier: 0 }, count)
      }
      yield
    }
    // Camp and tower shapes come from the public map. They are independent
    // of spawn timers and are only associated with a visible unit by take().
    for (const { kind } of arena.camps) {
      this.preparePieces(stage, { id: 0, kind, team: 2, tier: 0 }, 1)
      yield
    }
    for (const { kind, team, tier } of arena.structures) {
      this.preparePieces(stage, { id: 0, kind, team, tier }, 1)
      yield
    }
  }

  private preparePieces(stage: UploadStage, look: Model, count: number) {
    const bin = this.reserve[reserveIndex(look)]
    if (!bin) return
    for (let i = 0; i < count; i++) {
      const p = this.create(look, false)
      bin.push(p)
      if (i !== 0) continue
      const slot = batchIndex(p)
      if (slot >= 0) this.waves.warm(stage, slot, p.piece!.mesh, p.team)
      else {
        stage.draw(p.group)
        if (look.kind === 'tower' || look.kind === 'crystal') {
          p.piece!.fade(true)
          stage.draw(p.group)
          p.piece!.reset()
        }
      }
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
      const spare = u.kind === 'clone' && u.owner ? this.echoes.get(u.owner) : this.reserve[reserveIndex(u)]
      const recycled = spare?.pop()
      if (recycled && matches(recycled, u)) p = recycled
      else {
        if (recycled) drop(recycled)
        p = this.create(u, low)
      }
      p.id = u.id
      this.active.set(u.id, p)
    }
    p.resumed = !p.group.parent && p.frame !== -1
    if (!p.group.parent) {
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
    p.frame = this.frame
    return p
  }

  // Map.forEach preserves insertion order and supports eviction in place.
  // Reuse the visitor to avoid one iterator result per visible unit.
  private time = 0
  private readonly present = (p: Puppet) => {
    if (p.frame === this.frame) {
      // A phased-out body must also lose its fittings, shadow and ring.
      if (p.actor && !p.actor.root.visible) return
      if (p.actor?.accessories.length) {
        const gear = (this.wardrobe ??= new Wardrobe())
        for (const piece of p.actor.accessories) gear.add(p.hero!, piece)
      }
      if (p.group.parent === this.waves.rigs) {
        p.group.updateMatrixWorld(true)
        this.waves.add(batchIndex(p), p.piece!.mesh, p.team)
      } else if (
        p.kind === 'clone' &&
        (p.hero === 'tea' || p.hero === 'little') &&
        p.caster instanceof T.SkinnedMesh
      ) {
        const doubles = (this.doubles ??= new Mirages())
        if (p.group.parent !== doubles.rigs) doubles.rigs.add(p.group)
        p.group.updateMatrixWorld(true)
        doubles.add(p.hero, p.caster, p.cover?.value)
      } else if (p.group.parent !== this.scene) this.scene.add(p.group)
      if (p.shade.visible) this.shades.add(p)
      if (p.ring.visible) this.rings.add(p)
      return
    }
    if (p.group.visible) {
      p.group.visible = false
      p.group.removeFromParent()
    }
    if (p.kind === 'hero') return
    const bin = p.kind === 'clone' && p.owner ? this.echoes.get(p.owner) : this.reserve[reserveIndex(p)]
    if (!bin && !p.actor && this.time >= p.seen && this.time - p.seen <= 2) return
    this.active.delete(p.id)
    if (bin && bin.length < (p.kind === 'clone' ? 9 : 6)) bin.push(p)
    else drop(p)
  }

  end(time: number) {
    this.shades.begin(this.active.size)
    this.rings.begin(this.active.size)
    this.waves.begin()
    this.doubles?.begin()
    this.wardrobe?.begin()
    this.time = time
    this.active.forEach(this.present)
    this.shades.end(this.scene)
    this.rings.end(this.scene)
    this.waves.end()
    this.wardrobe?.end(this.scene)
    this.doubles?.end(this.scene)
  }

  dispose() {
    for (const p of this.active.values()) drop(p)
    this.active.clear()
    for (const bin of this.echoes.values()) for (const p of bin) drop(p)
    this.echoes.clear()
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
