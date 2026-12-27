import { dist, nearest } from '../math.ts'
import type { Arena, Frame, Road, Team, Unit } from '../types.ts'
import { champion } from '../units.ts'
import type { Plan } from './strategy.ts'
import { roll, type BotStyle } from './style.ts'

type Camp = Arena['camps'][number]
const friendly = (a: Arena, team: Team, c: Camp) => dist(c, a.bases[team]) <= dist(c, a.bases[1 - team])
const ahead = (f: Frame, u: Unit, team: Team) => f.kills[team] > f.kills[1 - team] && u.hp > u.stats.hp * 0.62
const contested = (camp: Camp, foes: Unit[]) => foes.some((v) => dist(camp, v) < 13)

/** A personal route records visits to map coordinates, never a monster
 * reference, its unseen respawn timer or the last position of a victim. */
export class Route {
  private visited = new Map<Camp, number>()
  private camp?: Camp
  private started = 0
  private cleared = 0
  private circuit = 0
  private gankUntil = 0
  private scoutAt: number
  private pool: 'tyrant' | 'overlord' = 'tyrant'
  private scouts = 0
  private invadeAt = 45
  gankLane: Road = 'mid'

  constructor(private readonly style: BotStyle) {
    this.scoutAt = 49 + 21 * roll(style.key, 20) - 6 * style.objectiveBias
  }

  scouted(now: number, kind: Unit['kind']) {
    // Staying on the same visible boss is one visit, even through many decisions.
    if (kind !== this.pool && now < this.scoutAt) return
    this.scoutAt = now + 35 + 20 * roll(this.style.key, 23, this.scouts++) - 7 * this.style.objectiveBias
    this.pool = kind === 'tyrant' ? 'overlord' : 'tyrant'
  }

  private nextCamp(f: Frame, a: Arena, u: Unit, team: Team, foes: Unit[]) {
    const { key, aggression, roamBias } = this.style
    const own = (c: Camp) => friendly(a, team, c)
    const buff = (c: Camp) => c.kind === 'red' || c.kind === 'blue'
    const available = a.camps.filter(
      (c) => c.kind !== 'tyrant' && c.kind !== 'overlord' && (this.visited.get(c) ?? 0) <= f.time,
    )
    if (f.time >= this.invadeAt && ahead(f, u, team)) {
      this.invadeAt = f.time + 32
      if (roll(key, 24, this.circuit) < 0.1 + aggression * 0.38 + roamBias * 0.22) {
        const raid = nearest(
          u,
          available.filter((c) => !own(c) && buff(c) && dist(c, u) < 46 && !contested(c, foes)),
        )
        if (raid) return raid
      }
    }
    const home = available.filter(own)
    if (!this.cleared) {
      const first = roll(key, 22, this.circuit) < 0.5 ? 'red' : 'blue'
      const start = home.find((c) => c.kind === first) ?? nearest(u, home.filter(buff))
      if (start) return start
    }
    return nearest(u, home)
  }

  patrol(f: Frame, a: Arena, u: Unit, alive: Unit[], team: Team): Plan | undefined {
    const style = this.style
    const foes = alive.filter((v) => v.team === 1 - team && champion(v))
    // Reconsider a raid on new information. No reason to mark the
    // unseen camp cleared or stop an ordinary friendly jungle route.
    if (this.camp && !friendly(a, team, this.camp) && (!ahead(f, u, team) || contested(this.camp, foes)))
      this.camp = undefined
    if (this.camp && f.time > this.started + 26) {
      this.visited.set(this.camp, f.time + 8)
      this.camp = undefined
    }
    if (f.time >= this.gankUntil) {
      if (f.time >= this.scoutAt && !this.camp) {
        const pit = a.camps.find((c) => c.kind === this.pool)
        if (pit && dist(u, pit) > 5 && f.time < this.scoutAt + 18) return { goal: pit, travel: true }
        this.scouted(f.time, this.pool)
      }
      if (!this.camp) {
        this.camp = this.nextCamp(f, a, u, team, foes)
        this.started = f.time
      }
      const camp = this.camp
      if (camp) {
        const hunt = alive.find((v) => v.team === 2 && v.kind === camp.kind && dist(v.spawn, camp) < 2)
        if (hunt || dist(u, camp) > 3) return { goal: camp, hunt, travel: true }
        this.visited.set(camp, f.time + (camp.kind === 'sprite' ? 31 : 48))
        this.camp = undefined
        // Reuse one draw for the entire circuit, not one per decision or kill.
        const pace = roll(style.key, 21, this.circuit)
        const camps = pace < 0.1 + 0.22 * style.roamBias ? 1 : pace > 0.85 - 0.2 * style.splitBias ? 3 : 2
        if (++this.cleared < camps) {
          this.camp = this.nextCamp(f, a, u, team, foes)
          this.started = f.time
          if (this.camp) return { goal: this.camp, travel: true }
        }
      }
      this.cleared = 0
      this.circuit++
      const victim =
        nearest(
          u,
          foes.filter((v) => dist(u, v) < 35),
        ) ?? u
      const roads: Road[] = ['clash', 'farm', 'mid']
      const distance = (lane: Road) => dist(victim, nearest(victim, a.roads[lane]!)!)
      this.gankLane = roads.reduce((best, r) => (distance(r) < distance(best) ? r : best))
      this.gankUntil = f.time + 10 + 6 * style.roamBias + 5 * roll(style.key, 25, this.circuit)
    }
    const prey = nearest(
      u,
      foes.filter((v) => dist(u, v) < 21 + 9 * style.roamBias),
    )
    if (prey) return { goal: prey, travel: true }
  }
}
