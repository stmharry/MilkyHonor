import { rallyRune } from '../sim/rules.ts'
import type { Scene } from 'three'
import type { Feedback } from '../net/feedback.ts'
import { arenas } from '../sim/maps.ts'
import type { Frame, Unit, Vec } from '../sim/types.ts'
import { EffectsClock } from './effects/clock.ts'
import { Ink } from './effects/ink.ts'
import { fountainGates, projectile, projectileHead, rune, shrine, status, wall, zone } from './effects/live.ts'
import { drawEvent } from './effects/bursts.ts'

export class Effects {
  private readonly g: Ink
  private readonly visible = new Map<number, Unit>()
  private readonly clock = new EffectsClock()
  private heads = new Map<number, Vec>()
  private nextHeads = new Map<number, Vec>()

  constructor(scene: Scene) {
    this.g = new Ink(scene)
  }

  update(f: Frame, me: Unit, dt: number, low: boolean, feedback?: Feedback): number {
    const now = this.clock.update(f, dt)
    const previous = this.clock.previous
    const step = now - (previous ?? now)
    if (previous === undefined) this.heads.clear()
    const g = this.g
    g.begin(low)
    this.visible.clear()
    for (const u of f.units) this.visible.set(u.id, u)

    if (f.winner === null && f.roster.length) fountainGates(g, f, now)
    for (let i = 0; i < f.runes.length; i++) {
      const p = arenas[f.mode].runes[i]
      if (!p) continue
      if (f.mode === 'aram') shrine(g, p, now, f.runes[i], f.time)
      else if (f.runes[i] <= f.time) rune(g, p, now, rallyRune(f))
    }
    for (const z of f.zones) zone(g, z, me.team, now)
    for (const w of f.walls) wall(g, w, me.team, now)
    for (const u of f.units) status(g, u, now)
    // Retain only consecutive, visible shots. Fog can redact a target mid-flight.
    for (const shot of f.shots) {
      const prior = shot.target ? this.heads.get(shot.id) : undefined
      const head = projectileHead(shot, prior, now - f.time, step)
      projectile(g, shot, this.visible.get(shot.source), head, now)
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
    this.g.dispose()
  }
}
