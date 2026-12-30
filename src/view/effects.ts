import { stature } from '../sim/augments.ts'
import { rallyRune } from '../sim/rules.ts'
import type { Scene } from 'three'
import type { Feedback } from '../net/feedback.ts'
import { arenas } from '../sim/maps.ts'
import type { Arena, Frame, HeroId, Unit, Vec } from '../sim/types.ts'
import { EffectsClock } from './effects/clock.ts'
import { ambience } from './ambience.ts'
import { Ink, ink, TAU } from './effects/ink.ts'
import {
  fountainGates,
  projectile,
  projectileHead,
  rune,
  shrine,
  status,
  wall,
  zone,
} from './effects/live.ts'
import type { UploadStage } from './upload.ts'
import { Flourishes } from './effects/flourishes.ts'
import { primeAbilities } from './effects/prepare.ts'
import { drawEvent } from './effects/bursts.ts'

export class Effects {
  private readonly g: Ink
  private readonly flourishes = new Flourishes()
  private readonly visible = new Map<number, Unit>()
  private readonly visibleIds: number[] = []
  private readonly clock = new EffectsClock()
  private readonly heads = new Map<number, Vec & { frame: number }>()
  private readonly spare: (Vec & { frame: number })[] = []
  private frame = 0

  private readonly air?: ReturnType<typeof ambience>

  constructor(scene: Scene, arena?: Arena) {
    this.g = new Ink(scene)
    if (arena) this.air = ambience(scene, arena)
  }

  *prime(stage: UploadStage, heroes: ReadonlySet<HeroId>) {
    for (let i = 0; i < 24; i++) this.spare.push({ frame: 0, x: 0, z: 0 })
    this.air?.warm(stage)
    yield* primeAbilities(this.g, heroes)
    this.g.warm(stage)
  }

  setAtmosphere(focus: Vec, tier: number): void {
    this.air?.setFocus(focus, tier)
  }

  update(f: Frame, me: Unit, dt: number, low: boolean, feedback?: Feedback, broadcast = false): number {
    const now = this.clock.update(f, dt)
    this.air?.update(now, f)
    const previous = this.clock.previous
    const step = now - (previous ?? now)
    if (previous === undefined) {
      for (const head of this.heads.values()) this.spare.push(head)
      this.heads.clear()
    }
    const g = this.g
    g.begin(low)
    // Keep the map's backing storage across repeated render frames. Drop
    // displaced IDs before repopulating so a swap or fog change cannot leave
    // a hidden source in the projectile or hit-effect lookup.
    const ids = this.visibleIds
    for (let i = 0; i < ids.length; i++) if (ids[i] !== f.units[i]?.id) this.visible.delete(ids[i])
    ids.length = f.units.length
    for (let i = 0; i < f.units.length; i++) {
      const u = f.units[i]
      ids[i] = u.id
      if (u.x === -1 && u.z === -1) {
        this.visible.delete(u.id)
        continue
      }
      this.visible.set(u.id, u)
      // Soften the paving just inside the existing team ring. Keep the
      // gradient under telegraphs and skip hidden actors and the finale.
      if (!this.air || !u.hero || u.hp <= 0 || f.winner !== null) continue
      if (u.buffs.untargetable || u.buffs.airborne) continue
      const r = 1.01 * stature(u)
      g.arc(g.at(u.x, u.z), r, r, ink, 0.03, 0.035, 0, TAU, 8)
    }

    if (f.winner === null && f.roster.length) fountainGates(g, f, now)
    for (let i = 0; i < f.runes.length; i++) {
      const spot = arenas[f.mode].runes[i]
      if (!spot) continue
      const p = g.at(spot.x, spot.z)
      if (f.mode === 'aram') shrine(g, p, now, f.runes[i], f.time)
      else if (f.runes[i] <= f.time) rune(g, p, now, rallyRune(f))
    }
    for (let i = 0; i < f.zones.length; i++) {
      const z = f.zones[i]
      // Ink fades inward from the actual radius so the bright timing edge
      // survives over marble and river highlights without enlarging the tell.
      if (now >= z.start && now < z.until && z.tag !== 'trickster-mine' && z.tag !== 'soy-cauldron') {
        const opacity = (z.team === me.team ? 0.46 : 0.72) * Math.min(1, (z.until - now) * 8)
        g.arc(g.at(z.x, z.z), z.r, 0.42, ink, opacity, 0.053, 0, TAU, 0)
      }
      // A broadcast already receives only the mines visible to its chosen
      // vision. Draw both sides in this batch without a second Ink mesh.
      zone(g, z, broadcast && z.tag === 'trickster-mine' ? z.team : me.team, now, this.visible.get(z.source))
    }
    for (let i = 0; i < f.walls.length; i++) wall(g, f.walls[i], me.team, now)
    for (let i = 0; i < f.units.length; i++) status(g, f.units[i], now, this.visible)
    // Retain only consecutive, visible shots. Fog can redact a target mid-flight.
    this.frame++
    let homing = 0
    for (let i = 0; i < f.shots.length; i++) {
      const shot = f.shots[i]
      const prior = shot.target ? this.heads.get(shot.id) : undefined
      const head = g.at(0, 0)
      if (shot.target) {
        const position = prior ?? this.spare.pop() ?? { frame: 0, x: 0, z: 0 }
        if (position.frame !== this.frame) homing++
        position.frame = this.frame
        if (!prior) this.heads.set(shot.id, position)
        projectileHead(shot, prior, now - f.time, step, position)
        head.x = position.x
        head.z = position.z
      } else projectileHead(shot, undefined, now - f.time, step, head)
      const source = this.visible.get(shot.source)
      // A narrow keyline under the coloured streak. Keep the same height
      // as projectile(), including the descent of a tower bolt.
      const dx = head.x - shot.end.x,
        dz = head.z - shot.end.z
      const distance = Math.hypot(dx, dz) || 0.01
      const tower = source?.kind === 'tower' || source?.kind === 'crystal'
      const y = tower ? 1 + Math.min(1.7, distance * 0.22) : source?.hero ? 1.1 : 0.72
      const width = tower ? 0.48 : source?.hero || shot.tag === 'rabbit-express' ? 0.33 : 0.22
      const tail = g.at(head.x + (dx * width * 5) / distance, head.z + (dz * width * 5) / distance)
      g.ribbon(tail, head, y, y, 0.036, width, ink, 0, 0.83)
      g.arc(head, width * 1.12, width * 1.12, ink, 0.72, y, 0, TAU, 1)
      projectile(g, shot, source, head, now)
    }
    if (this.heads.size !== homing) {
      for (const id of this.heads.keys()) {
        const head = this.heads.get(id)!
        if (head.frame === this.frame) continue
        this.heads.delete(id)
        this.spare.push(head)
      }
    }

    // Reconstruct transient geometry from each event's age, so replaying a
    // snapshot neither emits more particles nor accumulates stale positions.
    if (feedback && f.winner === null) {
      for (const { event, age, ranged } of feedback.cues) {
        drawEvent(g, event, age, this.visible, me.team, ranged)
      }
    }
    for (let i = 0; i < f.events.length; i++) {
      const e = f.events[i]
      if (feedback?.hiddenEvents.has(e.id)) continue
      if ((e.type === 'buy' || e.type === 'recall') && e.source !== me.id) continue
      const age = now - e.time
      if (age >= 0 && age < 1.2) drawEvent(g, e, age, this.visible, me.team)
    }
    this.flourishes.draw(g, f, me, now, low)
    g.end()
    return now
  }

  dispose(): void {
    this.heads.clear()
    this.spare.length = 0
    this.visible.clear()
    this.visibleIds.length = 0
    this.air?.dispose()
    this.g.dispose()
  }
}
