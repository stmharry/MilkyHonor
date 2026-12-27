import { heroes } from '../heroes.ts'
import { RECALL_SECONDS } from '../rules.ts'
import { add, dir, dist, nearest, rotate, toward } from '../math.ts'
import type { Frame, Unit, Vec } from '../types.ts'
import { building, canSiege, champion, waveUnit } from '../units.ts'
import { roll, type BotStyle } from './style.ts'

interface Siege {
  fort: Unit
  attackers: Unit[]
  needed: number
  priority: number
}

export interface Defense {
  fort: Unit
  target?: Unit
  goal: Vec
  recall: boolean
}

const hp = (v: Unit) => v.hp / v.stats.hp
const heavy = (v: Unit) => v.kind === 'siege' || v.kind === 'vanguard' || v.kind === 'super'

// Count each visible attacker once, even where a gateway and the crystal
// share sight. A low fort with a cannon wave needs help before it takes a hit.
function threats(friends: Unit[], foes: Unit[]) {
  const forts = friends.filter(building)
  const byFort = new Map<Unit, Unit[]>()
  for (const v of foes) {
    if (building(v) || v.buffs.stasis) continue
    let closest: Unit | undefined,
      best = Infinity
    for (const fort of forts) {
      const radius = fort.kind === 'crystal' ? 16 : 11.5
      if (Math.abs(fort.x - v.x) > radius || Math.abs(fort.z - v.z) > radius) continue
      const d = dist(v, fort)
      if (d > radius) continue
      if (v.target === fort.id) {
        closest = fort
        break
      }
      if (d < best) {
        best = d
        closest = fort
      }
    }
    if (!closest) continue
    const attackers = byFort.get(closest)
    if (attackers) attackers.push(v)
    else byFort.set(closest, [v])
  }
  const danger: Siege[] = []
  for (const [fort, attackers] of byFort) {
    const heroes = attackers.filter(champion).length
    const pressure = heroes * 2 + attackers.filter(heavy).length + (attackers.length - heroes) * 0.45
    const hurt = hp(fort) < 0.45
    const extra = Number(pressure >= 4 || (hurt && pressure >= 2))
    const needed =
      fort.kind === 'crystal'
        ? 3 + extra + Number(hurt || heroes >= 3)
        : fort.tier === 3
          ? 2 + extra
          : 1 + extra
    const priority =
      (fort.kind === 'crystal' ? 30 : fort.tier * 6) + Math.min(pressure, 6) + (1 - hp(fort)) * 5
    danger.push({ fort, attackers, needed, priority })
  }
  return danger.sort((a, b) => b.priority - a.priority || a.fort.id - b.fort.id)
}

// Estimate two escorted basics conservatively, ignoring any bonus from
// penetration or temporary buffs. A tank may still need several seconds
// to finish the same nearly empty bar a mage can take in one hit.
export function canFinish(u: Unit, v: Unit) {
  if (v.kind !== 'crystal') return false
  const basic = ((u.stats.ad + 0.38 * u.stats.ap) * 100) / (100 + v.stats.armor)
  return v.hp + v.shield <= basic * 2
}

// A trade needs a real escort and a vulnerable structure. At the crystal,
// only stay for a finish that is already in basic attack range.
function trade(f: Frame, u: Unit, style: BotStyle, targets: Unit[], friends: Unit[], emergency: boolean) {
  if (!emergency && style.splitBias < 0.7) return
  return targets.find((v) => {
    if (v.tier < 2 || dist(u, v) > u.stats.range + v.r + (emergency ? 0 : 3)) return false
    if (emergency && (hp(v) > 0.1 || !canFinish(u, v))) return false
    return canSiege(f, v) && v.target !== u.id && friends.some((w) => waveUnit(w) && dist(w, v) < 9.4)
  })
}

function position(
  u: Unit,
  style: BotStyle,
  siege: Siege,
  allies: Unit[],
  base: Vec,
  recall: boolean,
): Defense {
  const { fort, attackers } = siege
  const role = heroes[u.hero!].role
  const rivals = attackers.filter((v) => champion(v) && !v.buffs.invulnerable && !v.buffs.untargetable)
  const wave = attackers.filter(waveUnit)
  const cannon = nearest(fort, wave.filter(heavy)) ?? nearest(fort, wave)
  const carry = nearest(
    fort,
    allies.filter((v) => v.id !== u.id && v.stats.range > 4 && dist(v, fort) < 15),
  )
  const diver = nearest(carry ?? fort, rivals)
  const target =
    role === 'mage' || role === 'marksman'
      ? (cannon ?? diver)
      : role === 'assassin'
        ? (nearest(
            u,
            rivals.filter((v) => v.stats.range > 4 || hp(v) < 0.5),
          ) ??
          diver ??
          cannon)
        : (diver ?? cannon)
  if (!target) return { fort, goal: fort, recall }
  const reach = u.stats.range + target.r
  const back = dir(target, dist(target, fort) > 1 ? fort : base)
  let goal: Vec
  if (role === 'support' && carry) goal = toward(carry, base, 2)
  else if (role === 'assassin' && champion(target))
    goal = add(target, rotate(back, style.strafePreference * 1.35), reach * 0.76)
  else if (u.stats.range > 4) goal = add(target, back, reach * (0.77 + style.caution * 0.16))
  else goal = toward(target, carry ?? fort, reach * (role === 'tank' ? 0.7 : 0.45))
  return { fort, target, goal, recall }
}

// Only friendly structure IDs and dispatch times survive the current frame.
// Re-select immediately on loss of sight, death or a more urgent siege.
export class DefenseOrders {
  private posts = new Map<number, { fort: number; recallAt: number }>()
  private lastReview = -Infinity

  respond(f: Frame, u: Unit, base: Vec, friends: Unit[], foes: Unit[], styles: Map<number, BotStyle>) {
    // A wipe or a full team channel can leave the captain idle for seconds.
    // A later assault must receive its own departure times.
    if (f.time - this.lastReview > RECALL_SECONDS) this.posts.clear()
    this.lastReview = f.time
    const sieges = threats(friends, foes)
    if (!sieges.length) {
      this.posts.clear()
      return
    }
    const allies = friends.filter((v) => v.kind === 'hero' && v.hero)
    const available = allies.filter((v) => v.bot)
    const targets = foes.filter(building)
    const next = new Map<number, { fort: number; recallAt: number }>()
    const trades = new Map<number, Unit>()
    const urgent = sieges.some((s) => s.fort.kind === 'crystal')
    for (const bot of available) {
      const target = trade(f, bot, styles.get(bot.id)!, targets, friends, urgent)
      if (target) trades.set(bot.id, target)
    }
    let defense: Defense | undefined
    let channels = 0
    for (const siege of sieges) {
      const { fort } = siege
      const humans = allies.filter((v) => !v.bot && hp(v) > 0.3 && dist(v, fort) < 11).length
      const slots = Math.max(0, siege.needed - humans)
      const candidates = available
        .filter((v) => !next.has(v.id) && !trades.has(v.id))
        .map((v) => {
          const style = styles.get(v.id)!
          const d = dist(v, fort)
          const walkFromBase = dist(base, fort) + v.stats.speed * (RECALL_SECONDS + style.caution)
          const recall = d > walkFromBase + 3 && dist(v, base) > 29 + 10 * roll(style.key, 11)
          const cost =
            Math.min(d, walkFromBase) -
            (v.lane === fort.lane ? 12 : v.lane === 'roam' ? 8 : v.lane === 'jungle' ? 5 : 0) -
            style.defenseDuty * 16 +
            style.splitBias * 6 +
            (hp(v) < 0.32 ? 22 : 0) -
            (this.posts.get(v.id)?.fort === fort.id ? 9 : 0) -
            (d < 13 ? 12 : 0)
          return { v, cost, style, recall }
        })
        .sort((x, y) => x.cost - y.cost || x.v.id - y.v.id)
      for (const { v, style, recall } of candidates.slice(0, slots)) {
        const old = this.posts.get(v.id)
        const rank = recall ? channels++ : 0
        const delay = rank ? rank * (urgent ? 0.38 : 0.58) + roll(style.key, 12) * 0.18 : 0
        const recallAt = old?.fort === fort.id ? old.recallAt : f.time + delay
        next.set(v.id, { fort: fort.id, recallAt })
        if (v.id === u.id) defense = position(u, style, siege, allies, base, recall && f.time >= recallAt)
      }
    }
    this.posts = next
    const counter = trades.get(u.id)
    if (counter) return { goal: counter, fort: counter, trade: true }
    if (defense) return { goal: defense.goal, defend: defense, travel: dist(u, defense.fort) > 17 }
  }
}
