import { add, clamp, dist, dot, nearest, sub, toward } from '../math.ts'
import { boss, champion, waveUnit } from '../units.ts'
import { heroes } from '../heroes.ts'
import { DefenseOrders, type Defense } from './defense.ts'
import type { Route } from './jungle.ts'
import { pulse, roll, type BotStyle } from './style.ts'
import type { Arena, Frame, Road, Team, Unit, Vec } from '../types.ts'

export const health = (u: Unit) => u.hp / u.stats.hp
export interface Plan {
  goal: Vec
  fort?: Unit
  hunt?: Unit
  travel?: boolean
  defend?: Defense
  trade?: boolean
}

// Project onto the road before looking ahead. Going straight to the next
// tower would take side laners through the jungle around the river bend.
function advance(path: Vec[], from: Vec, end: Vec, team: Team) {
  // When rotating from another lane we can arrive behind the front tower.
  // Only project onto the part of the road our side is allowed to push.
  const last = path.findIndex((p) => dist(p, end) < 0.1)
  if (last >= 0) path = team ? path.slice(last) : path.slice(0, last + 1)
  let distance = Infinity,
    next = 0,
    point = from
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      v = sub(path[i], a)
    const p = add(a, v, clamp(dot(sub(from, a), v) / (dot(v, v) || 1), 0, 1))
    if (dist(p, from) < distance) {
      distance = dist(p, from)
      point = p
      next = team ? i - 1 : i
    }
  }
  if (dist(from, end) < 18) return end
  if (distance > 12) return point
  let left = 10
  while (path[next]) {
    const to = path[next]
    if (dist(to, point) >= left) return toward(point, to, left)
    left -= dist(to, point)
    point = to
    next += team ? -1 : 1
  }
  return end
}

const roads: Road[] = ['mid', 'clash', 'farm']
type Fronts = Partial<Record<Road, Unit>>
type Styles = Map<number, BotStyle>

// A rotation is a commitment to a part of the map. Within it a threatened
// carry or a nearby river fight can still pull a teammate off their route.
function rotateToFight(f: Frame, u: Unit, style: BotStyle, allies: Unit[], foes: Unit[]) {
  const guard = u.lane === 'roam' || heroes[u.hero!].role === 'support'
  const radius = (guard ? 25 : 12) + style.roamBias * 15 + pulse(style, f.time, 9, 32) * 4
  const patient = nearest(
    u,
    allies.filter(
      (v) => v.id !== u.id && dist(u, v) < radius && foes.some((e) => champion(e) && dist(v, e) < 8),
    ),
  )
  if (!patient || dist(u, patient) < 6) return
  const foe = nearest(patient, foes.filter(champion))!
  const role = heroes[u.hero!].role
  if (role === 'support') return toward(patient, u, 2)
  if (role === 'tank' || role === 'fighter') return toward(patient, foe, 3)
  if (role === 'assassin')
    return add(foe, { x: foe.z - patient.z, z: patient.x - foe.x }, 0.52 * style.strafePreference)
  return toward(foe, patient, u.stats.range * 0.85)
}

function escort(f: Frame, u: Unit, style: BotStyle, allies: Unit[], base: Vec): Plan | Road {
  const window = Math.floor(f.time / (16 + 7 * roll(style.key, 33)) + roll(style.key, 34))
  const visit = roll(style.key, 35, window)
  const patrol =
    visit < 0.18 + style.roamBias * 0.2 ? 'mid' : visit > 0.88 - style.objectiveBias * 0.3 ? 'jungle' : 'farm'
  const ally = allies.find((v) => v.lane === patrol && dist(base, v) > 8)
  if (ally && dist(u, ally) > 5) return { goal: ally, travel: dist(u, ally) > 15 }
  if (patrol === 'jungle' && ally) return { goal: toward(ally, base, 2.5) }
  return patrol === 'farm' ? 'farm' : 'mid'
}

// One captain per side coordinates visible bosses and a main push. The
// participants, departure time and side waves are personal decisions.
export class Strategy {
  private defense = new DefenseOrders()
  private call?: { id: number; until: number }
  private nextCall = 0
  private push?: { lane: Road; until: number; wings: Map<number, Road> }
  private readonly groupAt: number

  constructor(
    private readonly seed: number,
    private readonly team: Team,
  ) {
    this.groupAt = 107 + 57 * roll(seed, 30, team)
  }

  private regroup(f: Frame, fronts: Fronts, friends: Unit[], allies: Unit[], styles: Styles) {
    const open = roads.find((r) => !fronts[r])
    if (this.push && this.push.until > f.time && (!open || !fronts[this.push.lane])) return this.push
    const window = Math.floor(f.time / 30)
    const pressure = (r: Road) => {
      const tower = fronts[r]
      if (!tower) return 100
      const escorts = friends.filter((v) => waveUnit(v) && v.lane === r && dist(v, tower) < 26)
      return (
        tower.tier * 4 -
        health(tower) * 2 +
        Math.min(4, escorts.length) +
        roll(this.seed, 36 + roads.indexOf(r), window * 2 + this.team)
      )
    }
    const [lane, ...sides] = [...roads].sort((x, y) => pressure(y) - pressure(x))
    const wings = new Map<number, Road>()
    if (allies.length >= 4 && f.vanguard[this.team] <= f.time) {
      const score = (v: Unit) =>
        styles.get(v.id)!.splitBias + (v.lane === 'clash' ? 0.22 : v.lane === 'roam' ? -0.45 : 0)
      const candidates = allies
        .filter((v) => v.bot && heroes[v.hero!].role !== 'support')
        .sort((x, y) => score(y) - score(x) || x.id - y.id)
      const count = !open && allies.length === 5 && roll(this.seed, 39, window * 2 + this.team) < 0.4 ? 2 : 1
      for (const bot of candidates.slice(0, count)) {
        const own = sides.findIndex((r) => r === bot.lane)
        const side = sides.splice(own < 0 ? 0 : own, 1)[0]
        wings.set(bot.id, side)
      }
    }
    return (this.push = {
      lane,
      wings,
      until: f.time + 25 + roll(this.seed, 40, window * 2 + this.team) * 13,
    })
  }

  plan(f: Frame, a: Arena, u: Unit, route: Route, alive: Unit[], styles: Styles): Plan {
    const { team } = this
    const foes = alive.filter((v) => v.team === 1 - team)
    const fronts: Fronts = {}
    for (const v of foes)
      if (v.kind === 'tower') {
        const road = v.lane as Road
        if (!fronts[road] || fronts[road]!.tier > v.tier) fronts[road] = v
      }
    const core = foes.find((v) => v.kind === 'crystal')
    let lane: Road = 'mid'
    if (a.mode === 'classic') {
      const style = styles.get(u.id)!
      const friends = alive.filter((v) => v.team === team)
      const response = this.defense.respond(f, u, a.bases[team], friends, foes, styles)
      if (response) return response
      lane = u.lane === 'roam' ? 'farm' : u.lane === 'jungle' ? route.gankLane : u.lane
      const open = roads.find((r) => !fronts[r])
      if (core && open && friends.some((v) => waveUnit(v) && dist(v, core) < 15))
        return { goal: core, fort: core }

      const group = friends.filter((v) => v.kind === 'hero' && v.hero && health(v) > 0.45)
      if (this.call && (f.time >= this.call.until || !alive.some((v) => v.id === this.call!.id))) {
        this.call = undefined
        this.nextCall = f.time + 29 + 14 * roll(this.seed, 26 + team, Math.floor(f.time / 15))
      }
      if (!this.call && f.time >= this.nextCall) {
        const target = alive.find((v) => boss(v) && group.filter((w) => dist(v, w) < 35).length >= 2)
        if (target) this.call = { id: target.id, until: f.time + 22 }
      }
      const hunt = alive.find((v) => v.id === this.call?.id)
      if (hunt && health(u) > 0.4 && (u.lane === 'jungle' || dist(u, hunt) < 30 + style.objectiveBias * 16)) {
        route.scouted(f.time, hunt.kind)
        return { goal: hunt, hunt, travel: true }
      }

      const joinAt = this.groupAt + 30 * (0.5 - style.objectiveBias) + 18 * (roll(style.key, 31) - 0.5)
      if (open || f.time >= joinAt || f.vanguard[team] > f.time) {
        const push = this.regroup(f, fronts, friends, group, styles)
        lane = push.wings.get(u.id) ?? push.lane
        if (!open && lane === push.lane && f.vanguard[team] <= f.time) {
          const help = rotateToFight(f, u, style, group, foes)
          if (help) return { goal: help, travel: true }
        }
      } else {
        const help = rotateToFight(f, u, style, group, foes)
        if (help) return { goal: help, travel: true }
        if (u.lane === 'jungle') {
          const patrol = route.patrol(f, a, u, alive, team)
          if (patrol) return patrol
          lane = route.gankLane
        } else if (u.lane === 'roam') {
          const post = escort(f, u, style, group, a.bases[team])
          if (typeof post !== 'string') return post
          lane = post
        }
      }
    }
    const fort = fronts[lane] ?? core
    return { goal: advance(a.roads[lane]!, u, fort ?? a.bases[1 - team], team), fort }
  }
}
