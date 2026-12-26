import * as T from 'three'
import { makeActor, type Actor } from '../art/index.ts'
import type { Unit } from '../sim/types.ts'
import { makePiece } from './pieces.ts'
import { shadowTexture } from './surface.ts'

type Puppet = Pick<Unit, 'id' | 'kind' | 'hero' | 'team' | 'skin' | 'accessory' | 'tier'> & {
  group: T.Group
  actor?: Actor
  piece?: ReturnType<typeof makePiece>
  ring: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>
  shade: T.Mesh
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

const lanes: Partial<Record<Unit['kind'], number>> = { melee: 0, ranged: 2, siege: 4, super: 6 }
function reserveIndex(p: Pick<Unit, 'kind' | 'team'>) {
  const base = lanes[p.kind]
  return p.team === 2 || base === undefined ? -1 : base + p.team
}

/** Match-owned models. Only this frame's visible units are attached to the scene. */
export class Puppets {
  private active = new Map<number, Puppet>()
  private reserve: Puppet[][] = Array.from({ length: 8 }, () => [])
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
  readonly rings = [0x79eaff, 0xff5753, 0x9fff86, 0xffb545, 0xffed87].map(
    (color) => new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.91, depthWrite: false }),
  )
  changed = false

  constructor(private scene: T.Scene) {}

  begin(low: boolean) {
    this.frame++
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
    const shade = new T.Mesh(this.shadowGeo, this.shadowMat)
    shade.position.set(0.08, 0.025, 0.02)
    shade.renderOrder = 1
    const ring = new T.Mesh(this.ringGeo, this.rings[0])
    ring.position.y = 0.04
    ring.renderOrder = 2
    group.add(shade, ring, model.root)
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
      ring,
      shade,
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
      const extent = p.actor ? 1.12 : Math.max(0.66, u.r * 1.46)
      p.shade.scale.set(extent, 1, extent * 0.86)
      p.group.position.set(u.x, 0, u.z)
      root.rotation.y = Math.atan2(u.dir.x, u.dir.z)
      root.position.y = 0
      p.group.visible = root.visible = p.shade.visible = true
      p.ring.visible = false
      p.ring.material = this.rings[0]
      p.poseSpeed = 0
      p.piece?.reset()
      this.scene.add(p.group)
    }
    if (p.actor && p.low !== low) {
      p.actor.detail(low)
      p.low = low
    }
    p.frame = this.frame
    return p
  }

  end(time: number) {
    for (const p of this.active.values()) {
      if (p.frame === this.frame) continue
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
  }

  dispose() {
    for (const p of this.active.values()) drop(p)
    this.active.clear()
    for (const bin of this.reserve) {
      for (const p of bin) drop(p)
      bin.length = 0
    }
    this.shade.dispose()
    this.shadowGeo.dispose()
    this.shadowMat.dispose()
    this.ringGeo.dispose()
    for (const m of this.rings) m.dispose()
  }
}
