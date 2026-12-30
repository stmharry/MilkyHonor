import { arenas, lit, visible } from '../sim/maps.ts'
import { clamp, dist, pos } from '../sim/math.ts'
import type { Arena, Frame, Unit, Vec } from '../sim/types.ts'
import { boss, building } from '../sim/units.ts'
import { shrineContest } from './aram.ts'
import type { Vision } from './types.ts'

// Both directing and rendering must work from the same view. Keep the original
// frame intact for the HUD, report and keyboard order.
export function fieldView(arena: Arena, frame: Frame, vision: Vision): Frame {
  if (vision === 'full') return frame
  const seen = (p: Vec) => lit(arena, frame, vision, p)
  const units = frame.units.filter((u) => visible(arena, frame, vision, u))
  const ids = new Set(units.map((u) => u.id))
  return {
    ...frame,
    units,
    roster: frame.roster.filter((u) => ids.has(u.id)),
    runes: frame.runes.map((ready, i) => (seen(arena.runes[i]) ? ready : Infinity)),
    walls: frame.walls.filter((w) => w.side === vision || seen(w)),
    zones: frame.zones.filter((z) => z.team === vision || (!z.hidden && seen(z))),
    shots: frame.shots
      .filter((s) => s.team === vision || seen(s))
      .map((s) => (ids.has(s.target) ? s : { ...s, end: pos(s), target: 0 })),
    events: frame.events
      .filter((e) => {
        if (e.type === 'end') return true
        if (e.type === 'signal') return e.team === vision
        if (e.type === 'sticker') return ids.has(e.source)
        if (e.team !== vision && e.type === 'cast' && e.tag === 'trickster' && e.slot === 0) return false
        return seen(e) && (!e.source || ids.has(e.source)) && (!e.target || ids.has(e.target))
      })
      .map((e) => (e.to && !seen(e.to) ? { ...e, to: undefined } : e)),
  }
}

export interface Shot extends Vec {
  span: number // orthographic height, before portrait adjustment
}

interface Candidate extends Shot {
  score: number
}

function frameGroup(center: Vec, group: Unit[], weight: number, score: number): Candidate {
  let x = center.x * weight
  let z = center.z * weight
  for (const u of group) {
    x += u.x
    z += u.z
  }
  return {
    x: x / (group.length + weight),
    z: z / (group.length + weight),
    span: clamp(16 + group.length * 1.25, 18, 26),
    score,
  }
}

// Above the maximum score of even a ten-hero fight.
const crystalPriority = 250

// A duel needs two sides, a contested pit beats routine farming, and
// a siege can continue on minions alone.
function candidates(frame: Frame, heroes: Unit[]) {
  const recent = (u: Unit) => frame.time - u.lastHitAt < 1.7
  const options = heroes.map((hero) => {
    const group = heroes.filter((u) => dist(hero, u) < 12)
    const enemies = group.filter((u) => u.team !== hero.team)
    let score = hero.moving ? 2 : 1
    if (!enemies.length && recent(hero)) score += 4
    if (enemies.length) {
      score += group.length * 4 + 12 - Math.min(...enemies.map((u) => dist(hero, u)))
      for (const u of group) {
        if (recent(u)) score += 3
        if (u.hp < 0.33 * u.stats.hp) score += 7
        if (u.lastSlot === 2 && frame.time - u.lastCastAt < 1.3) score += 4
      }
    }
    if (frame.mode === 'aram' && !enemies.length) {
      // Follow the advancing formation instead of a lone hero at spawn.
      const progress = hero.team === 0 ? hero.x : arenas.aram.width - hero.x
      return frameGroup(hero, group, 1, score + group.length + progress / 20)
    }
    return frameGroup(hero, enemies.length ? group : [hero], 0, score)
  })
  if (frame.mode === 'aram') {
    const contest = shrineContest(frame, heroes)
    if (contest) {
      const { shrine, group } = contest
      options.push(frameGroup(shrine, group, 3, 24 + group.length * 6))
    }
  }
  for (const u of frame.units) {
    if (u.hp <= 0 || (!building(u) && !boss(u))) continue
    const group = heroes.filter((hero) => dist(hero, u) < 11)
    const contested = group.some((hero) => hero.team !== group[0].team)
    if (boss(u)) {
      if (!recent(u) && !contested) continue
    } else if (!recent(u)) continue
    const base = u.kind === 'crystal' ? crystalPriority : boss(u) ? (contested ? 42 : 17) : 15
    options.push(frameGroup(u, group, 3, base + group.length * 6 + 12 * (1 - u.hp / u.stats.hp)))
  }
  return options.sort((a, b) => b.score - a.score)
}

export class AutoDirector {
  private current?: Shot
  private holdUntil = 0

  select(frame: Frame): Shot | undefined {
    const heroes = frame.units.filter((u) => u.kind === 'hero' && u.hp > 0)
    const options = candidates(frame, heroes)
    const best = options[0]
    const last = this.current
    let next: Shot | undefined = best
    if (!best || best.score < crystalPriority) {
      // The event window overlaps many packets. Use event time, so a replayed
      // kill can never prolong the shot. Let the victor move out of the fight.
      let kill
      for (const e of frame.events) if (e.type === 'kill' && frame.time - e.time < 1.45) kill = e
      if (kill) {
        // A takedown on the bridge often comes halfway through a ten-player fight.
        const follow = heroes.filter((u) => (frame.mode === 'aram' || u.id === kill.source) && dist(u, kill) < 12)
        next = frameGroup(kill, follow, 1, 0)
      } else if (last && best && dist(best, last) > 10) {
        const local = options.find((c) => dist(c, last) <= 10)
        if (frame.time < this.holdUntil || (local && best.score < local.score * 1.28 + 2))
          next = local ?? last
      }
    }
    if (next && (!last || dist(next, last) > 10)) this.holdUntil = frame.time + 2.2
    this.current = next ?? last
    return this.current
  }
}
