import { stature } from '../sim/augments.ts'
import { rallyRune } from '../sim/rules.ts'
import type { Scene } from 'three'
import type { Feedback } from '../net/feedback.ts'
import { arenas } from '../sim/maps.ts'
import type { Arena, Frame, Unit, Vec } from '../sim/types.ts'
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
import { drawEvent } from './effects/bursts.ts'

export class Effects {
  private readonly g: Ink
  private readonly visible = new Map<number, Unit>()
  private readonly clock = new EffectsClock()
  private heads = new Map<number, Vec>()
  private nextHeads = new Map<number, Vec>()

  private readonly air?: ReturnType<typeof ambience>
  private readonly tail = { x: 0, z: 0 }

  constructor(scene: Scene, arena?: Arena) {
    this.g = new Ink(scene)
    if (arena) this.air = ambience(scene, arena)
  }

  setAtmosphere(focus: Vec, tier: number): void {
    this.air?.setFocus(focus, tier)
  }

  update(f: Frame, me: Unit, dt: number, low: boolean, feedback?: Feedback): number {
    const now = this.clock.update(f, dt)
    this.air?.update(now)
    const previous = this.clock.previous
    const step = now - (previous ?? now)
    if (previous === undefined) this.heads.clear()
    const g = this.g
    g.begin(low)
    this.visible.clear()
    for (const u of f.units) {
      this.visible.set(u.id, u)
      // Soften the paving just inside the existing team ring. Keep the
      // gradient under telegraphs and skip hidden actors and the finale.
      if (!this.air || !u.hero || u.hp <= 0 || f.winner !== null || (u.x === -1 && u.z === -1)) continue
      if (u.buffs.untargetable || u.buffs.airborne) continue
      const r = 1.01 * stature(u)
      g.arc(u, r, r, ink, 0.03, 0.035, 0, TAU, 8)
    }

    if (f.winner === null && f.roster.length) fountainGates(g, f, now)
    for (let i = 0; i < f.runes.length; i++) {
      const p = arenas[f.mode].runes[i]
      if (!p) continue
      if (f.mode === 'aram') shrine(g, p, now, f.runes[i], f.time)
      else if (f.runes[i] <= f.time) rune(g, p, now, rallyRune(f))
    }
    for (const z of f.zones) {
      // Ink fades inward from the actual radius so the bright timing edge
      // survives over marble and river highlights without enlarging the tell.
      if (now >= z.start && now < z.until && z.tag !== 'trickster-mine' && z.tag !== 'soy-cauldron') {
        const opacity = (z.team === me.team ? 0.46 : 0.72) * Math.min(1, (z.until - now) * 8)
        g.arc(z, z.r, 0.42, ink, opacity, 0.053, 0, TAU, 0)
      }
      zone(g, z, me.team, now)
    }
    for (const w of f.walls) wall(g, w, me.team, now)
    for (const u of f.units) status(g, u, now)
    // Retain only consecutive, visible shots. Fog can redact a target mid-flight.
    for (const shot of f.shots) {
      const prior = shot.target ? this.heads.get(shot.id) : undefined
      const head = projectileHead(shot, prior, now - f.time, step)
      const source = this.visible.get(shot.source)
      // A narrow keyline under the coloured streak. Keep the same height
      // as projectile(), including the descent of a tower bolt.
      const dx = head.x - shot.end.x,
        dz = head.z - shot.end.z
      const distance = Math.hypot(dx, dz) || 0.01
      const tower = source?.kind === 'tower' || source?.kind === 'crystal'
      const y = tower ? 1 + Math.min(1.7, distance * 0.22) : source?.hero ? 1.1 : 0.72
      const width = tower ? 0.48 : source?.hero || shot.tag === 'rabbit-express' ? 0.33 : 0.22
      this.tail.x = head.x + (dx * width * 5) / distance
      this.tail.z = head.z + (dz * width * 5) / distance
      g.ribbon(this.tail, head, y, y, 0.036, width, ink, 0, 0.83)
      g.arc(head, width * 1.12, width * 1.12, ink, 0.72, y, 0, TAU, 1)
      projectile(g, shot, source, head, now)
      if (shot.target) this.nextHeads.set(shot.id, head)
    }
    this.heads.clear()
    const spare = this.heads
    this.heads = this.nextHeads
    this.nextHeads = spare

    // Reconstruct transient geometry from each event's age, so replaying a
    // snapshot neither emits more particles nor accumulates stale positions.
    if (feedback && f.winner === null) {
      for (const { event, age, ranged } of feedback.cues) {
        drawEvent(g, event, age, this.visible, me.team, ranged)
      }
    }
    for (const e of f.events) {
      if (feedback?.hiddenEvents.has(e.id)) continue
      if ((e.type === 'buy' || e.type === 'recall') && e.source !== me.id) continue
      const age = now - e.time
      if (age >= 0 && age < 1.2) drawEvent(g, e, age, this.visible, me.team)
    }
    g.end()
    return now
  }

  dispose(): void {
    this.heads.clear()
    this.nextHeads.clear()
    this.visible.clear()
    this.air?.dispose()
    this.g.dispose()
  }
}
