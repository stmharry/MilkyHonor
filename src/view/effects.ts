import { rallyRune } from '../sim/rules.ts'
import type { Scene } from 'three'
import { arenas } from '../sim/maps.ts'
import type { Frame, Unit } from '../sim/types.ts'
import { Ink } from './effects/ink.ts'
import { projectile, rune, status, wall, zone } from './effects/live.ts'
import { drawEvent } from './effects/bursts.ts'

export class Effects {
  private readonly g: Ink
  private readonly visible = new Map<number, Unit>()
  private tick = -1
  private offset = 0

  constructor(scene: Scene) {
    this.g = new Ink(scene)
  }

  update(f: Frame, me: Unit, dt: number, low: boolean): void {
    // Interpolate within a single simulation tick, never advance during a stall.
    this.offset = this.tick === f.tick ? Math.min(0.049, this.offset + Math.max(0, dt)) : 0
    this.tick = f.tick
    const now = f.time + this.offset
    const g = this.g
    g.begin(low)
    this.visible.clear()
    for (const u of f.units) this.visible.set(u.id, u)

    for (let i = 0; i < f.runes.length; i++) {
      const p = arenas[f.mode].runes[i]
      if (p && f.runes[i] <= f.time) rune(g, p, now, rallyRune(f))
    }
    for (const z of f.zones) zone(g, z, me.team, now)
    for (const w of f.walls) wall(g, w, me.team, now)
    for (const u of f.units) status(g, u, now)
    for (const shot of f.shots) projectile(g, shot, this.visible.get(shot.source), this.offset, now)

    // Reconstruct transient geometry from each event's age, so replaying a
    // snapshot neither emits more particles nor accumulates stale positions.
    for (const e of f.events) {
      const age = now - e.time
      if (age >= 0 && age < 1.2) drawEvent(g, e, age, this.visible, me.team)
    }
    g.end()
  }

  dispose(): void {
    this.visible.clear()
    this.g.dispose()
  }
}
