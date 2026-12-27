import {
  ARAM_SHRINE_COOLDOWN,
  ARAM_SHRINE_RADIUS,
  ARAM_VANGUARD,
  ARAM_WAVE,
  canyonSiege,
  duelWavePeriod,
  openingGate,
  rallyRune,
} from './rules.ts'
import type { Game } from './game.ts'
import type { Kind, Road, Team, Unit, Vec } from './types.ts'
import { add, clamp, dir, dist, nearest, pos } from './math.ts'
import { alive, boss, building, canSiege, champion, enemy, settle, unit, waveUnit } from './units.ts'
import { disabled, targetable } from './combat.ts'
import { clear, visible } from './maps.ts'

// Wave units take priority, then buildings, then heroes. Towers already
// exclude other buildings. A strict comparison keeps the first equal target.
function acquire(from: Unit, units: Unit[], eligible: (candidate: Unit) => boolean) {
  let best: Unit | undefined
  let priority = 3,
    distance = Infinity
  for (const candidate of units) {
    if (!eligible(candidate)) continue
    const rank = waveUnit(candidate) ? 0 : building(candidate) ? 1 : 2
    if (rank > priority) continue
    const d = dist(from, candidate)
    if (rank < priority || d < distance) {
      best = candidate
      priority = rank
      distance = d
    }
  }
  return best
}

export class Field {
  private g: Game
  private wave = 0
  private next: number
  constructor(game: Game) {
    this.g = game
    this.next = openingGate(game.arena.mode) + 1
    const { arena: a, world: w } = game
    for (const p of a.structures) {
      const u = unit(game.uid(), p.kind, p.team, p, p.lane)
      u.tier = p.tier
      u.dir = dir(p, a.bases[enemy(p.team)])
      settle(u, w)
      game.add(u)
    }
    for (const p of a.camps) {
      const u = unit(game.uid(), p.kind, 2, p)
      settle(u, w)
      if (boss(u)) {
        u.hp = 0
        u.deadUntil = u.kind === 'tyrant' ? 45 : 80
      }
      game.add(u)
    }
  }
  opening() {
    const g = this.g,
      { world: w, arena: a } = g
    if (w.time < this.next) return
    this.wave++
    this.next = w.time + (a.mode === 'duel' ? duelWavePeriod : a.mode === 'aram' ? ARAM_WAVE : 19)
    // At full build heroes can outrun a whole escort and wipe each other
    // again before it arrives. Bring new bridge waves up to running pace
    // over the two minutes following the first vanguard.
    const march = a.mode === 'aram' ? 1 + 0.5 * clamp((w.time - ARAM_VANGUARD) / 120, 0, 1) : 1
    for (const side of [0, 1] as const) {
      for (const lane of Object.keys(a.roads) as Road[]) {
        const path = a.roads[lane]!
        const soldiers: Kind[] = ['melee', 'melee', 'ranged']
        if (a.mode === 'aram') soldiers.push('ranged')
        if (this.wave % 3 === 0 || w.time >= (a.mode === 'aram' ? 75 : 120)) soldiers.push('siege')
        if (a.mode === 'aram' && w.time >= 360) soldiers.push('siege')
        const open = !w.units.some(
          (u) => u.team !== side && u.kind === 'tower' && u.lane === lane && alive(u),
        )
        if (open) soldiers.push('super')
        // Late-game cannon reinforcements still need an escort to end a game.
        if (a.mode === 'classic' && w.time >= canyonSiege) soldiers.push('siege')
        // Help escorts reach an exposed crystal after a late team fight.
        if (w.vanguard[side] > w.time || (a.mode === 'aram' && w.time >= ARAM_VANGUARD))
          soldiers.unshift('vanguard')
        const start = side === 0 ? path[0] : path.at(-1)!,
          step = side === 0 ? 1 : -1
        const heading = dir(start, side === 0 ? path[1] : path.at(-2)!)
        soldiers.forEach((kind, i) => {
          const offset = add(start, heading, 4.7 - i * 1.08)
          const at = add(offset, { x: heading.z, z: -heading.x }, i % 2 === 0 ? 0.54 : -0.54)
          const u = unit(g.uid(), kind, side, at, lane)
          u.dir = pos(heading)
          u.state.node = side === 0 ? step : path.length - 1 + step
          settle(u, w)
          u.stats.speed *= march
          g.add(u)
        })
      }
    }
    g.event('wave', w.roster[0], a.bases[0], { amount: this.wave })
  }
  runes() {
    const { arena, world: w } = this.g
    const rally = rallyRune(w)
    for (const [index, p] of arena.runes.entries()) {
      if (w.time < w.runes[index]) continue
      const eligible = w.roster.filter(
        (u) =>
          alive(u) &&
          !u.buffs.stasis &&
          dist(u, p) < 1.48 &&
          (rally || u.hp < u.stats.hp - 0.1 || u.mp < u.stats.mp - 5),
      )
      // Prefer the closest hero. Resolve exact ties with match randomness.
      if (!eligible.length) continue
      const closest = Math.min(...eligible.map((u) => dist(u, p)))
      const tied = eligible.filter((u) => dist(u, p) === closest)
      const u = tied.length === 1 ? tied[0] : tied[Math.floor(this.g.random() * tied.length)]
      if (arena.mode === 'aram') {
        // One claim per charge. Teammates sharing the alcove receive a
        // smaller pulse. Neither out-of-range allies nor enemy heroes share it.
        w.runes[index] = w.time + ARAM_SHRINE_COOLDOWN
        this.g.event('rune', u, p, { target: u.id, tag: 'shrine' })
        for (const ally of w.roster) {
          if (ally.team !== u.team || !alive(ally) || ally.buffs.stasis || dist(ally, p) > ARAM_SHRINE_RADIUS)
            continue
          this.g.combat.heal(u, ally, ally.stats.hp * (ally === u ? 0.24 : 0.12))
          ally.mp = Math.min(ally.stats.mp, ally.mp + ally.stats.mp * (ally === u ? 0.32 : 0.16))
        }
        continue
      }
      this.g.combat.heal(u, u, u.stats.hp * 0.27)
      u.mp = Math.min(u.stats.mp, u.mp + u.stats.mp * 0.4)
      w.runes[index] = w.time + 32
      // A single reinforced wave, including when it is 13 seconds away.
      if (rally) w.vanguard[u.team as Team] = this.next + 0.01
      this.g.event('rune', u, p, { target: u.id, tag: rally ? 'rally' : 'heal' })
    }
  }
  tower(u: Unit) {
    const g = this.g,
      w = g.world,
      team = u.team as Team
    const other = enemy(team)
    const possible = (v: Unit | undefined): v is Unit => {
      if (!v || v.team !== other || building(v) || !targetable(v)) return false
      const limit = u.stats.range + v.r
      return (
        Math.abs(v.x - u.x) <= limit &&
        Math.abs(v.z - u.z) <= limit &&
        dist(v, u) <= limit &&
        visible(g.arena, w, team, v)
      )
    }
    const anger = u.state.angry > w.time ? g.get(u.state.offender) : undefined
    const current = g.get(u.target)
    const v = possible(anger) ? anger : possible(current) ? current : acquire(u, w.units, possible)
    if (v) g.combat.attack(u, v)
    else u.target = 0
  }
  soldier(u: Unit) {
    const g = this.g,
      { world: w, arena: a } = g
    const team = u.team as Team
    const current = g.get(u.target)
    const other = enemy(team)
    const canFight = (v: Unit) => {
      if (v.team !== other || !targetable(v)) return false
      const limit = Math.max(6.4, u.stats.range + v.r + 0.15)
      // Siege eligibility can require a full tower scan. Reject distant
      // opponents first, before any sight or structure queries.
      return (
        Math.abs(v.x - u.x) < limit &&
        Math.abs(v.z - u.z) < limit &&
        dist(u, v) < limit &&
        canSiege(w, v) &&
        (building(v) || visible(a, w, team, v)) &&
        clear(a, u, v, 0, w.walls)
      )
    }
    const target = current && canFight(current) ? current : acquire(u, w.units, canFight)
    u.target = target?.id ?? 0
    if (target) {
      if (dist(u, target) <= u.stats.range + target.r) g.combat.attack(u, target)
      else g.orders.walk(u, target, false)
      return
    }
    const path = a.roads[u.lane as Road]!,
      step = team === 0 ? 1 : -1
    let at = path[u.state.node]
    if (at && dist(u, at) < 0.92) at = path[(u.state.node += step)]
    if (!at) at = path[team === 0 ? path.length - 1 : 0]
    g.orders.walk(u, at, w.walls.length > 0 || !clear(a, u, at, u.r))
  }
  monster(u: Unit) {
    const g = this.g,
      t = g.world.time
    if (u.kind === 'sprite') {
      if (!u.buffs.root) {
        const phase = (u.id % 2 ? -1 : 1) * Math.sin((t + u.id) * 0.37) * 3
        g.orders.walk(u, { x: u.spawn.x + phase, z: u.spawn.z + phase }, false)
      }
      return
    }
    const v = g.get(u.buffs.taunt?.source ?? u.target)
    const leash = boss(u) ? 8.5 : 7
    if (
      v &&
      targetable(v) &&
      u.state.aggro > t &&
      dist(v, u.spawn) < leash + 2 &&
      dist(u, u.spawn) < leash &&
      !v.buffs.stealth
    ) {
      if (dist(u, v) <= u.stats.range + v.r) g.combat.attack(u, v)
      else g.orders.walk(u, v, false)
    } else {
      u.target = 0
      if (dist(u, u.spawn) > 0.13) g.orders.walk(u, u.spawn, false, 6.5)
      if (t - u.lastHitAt > 3.5) u.hp = Math.min(u.stats.hp, u.hp + 0.014 * u.stats.hp)
    }
  }
  clone(u: Unit) {
    const g = this.g
    const v = nearest(
      u,
      g.world.units.filter(
        (v) =>
          v.team !== u.team &&
          v.team !== 2 &&
          !building(v) &&
          targetable(v) &&
          dist(u, v) < 12 &&
          visible(g.arena, g.world, u.team as Team, v),
      ),
    )
    if (v) {
      if (dist(u, v) > u.stats.range + v.r) g.orders.walk(u, v, false)
      else g.combat.attack(u, v)
    } else g.orders.walk(u, add(u, u.dir), false)
  }
  tick(u: Unit) {
    if (u.buffs.fear) return this.g.orders.flee(u)
    if (!alive(u) || disabled(u) || this.g.combat.dashing(u)) return
    if (building(u)) this.tower(u)
    else if (u.team === 2) this.monster(u)
    else if (champion(u)) this.clone(u)
    else this.soldier(u)
  }
  // A soft separation impulse keeps large waves legible without trapping a hero.
  separate() {
    const g = this.g
    const actors = g.world.units.filter(
      (v) => v.team !== 2 && alive(v) && !building(v) && !g.combat.dashing(v) && !v.buffs.untargetable,
    )
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]
      for (let j = i + 1; j < actors.length; j++) {
        const b = actors[j]
        const min = (a.r + b.r) * 0.97
        if (Math.abs(a.x - b.x) > min || Math.abs(a.z - b.z) > min) continue
        const d = dist(a, b)
        if (d >= min) continue
        const axis = d > 0.0001 ? dir(a, b) : { x: 1, z: 0 }
        const overlap = (min - d) * 0.36
        if (!a.recallUntil && !a.buffs.root)
          g.combat.move(a, add(a, axis, champion(a) && !champion(b) ? -0.1 * overlap : -overlap))
        if (!b.recallUntil && !b.buffs.root)
          g.combat.move(b, add(b, axis, champion(b) && !champion(a) ? 0.1 * overlap : overlap))
      }
    }
  }
}
