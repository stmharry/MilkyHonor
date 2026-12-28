import { heroes } from '../heroes.ts'
import { add, clamp, dir, dist, dot, nearest, sub, toward } from '../math.ts'
import type { Arena, Difficulty, Frame, SignalOrder, Team, Unit, Vec } from '../types.ts'
import { attackReach, building, champion, rangedAttack, waveUnit } from '../units.ts'
import { health } from './strategy.ts'
import { pulse, roll, type BotStyle } from './style.ts'

type Memory = { focus: number; recover: boolean; withdrawUntil: number }
type Intent = {
  goal: Vec
  escape: Vec
  target?: Unit
  safe: (p: Vec) => boolean
  retreat: boolean
  underFire: boolean
}

const ranged = (v: Unit) => v.stats.range > 4 && rangedAttack(v)
const role = (v: Unit) => heroes[v.hero!].role
const inRange = (u: Unit, v: Unit) => dist(u, v) <= attackReach(u, v)

// Reserve each pickup for the teammate most in need within a short walk.
// Recompute from current vision so a dead ally or a newly contested route
// releases it immediately, regardless of bot input order.
function shrine(
  f: Frame,
  a: Arena,
  u: Unit,
  friends: Unit[],
  foes: Unit[],
  safe: Intent['safe'],
  style: BotStyle,
) {
  const radius = (v: Unit) => (health(v) < 0.32 ? 21 : health(v) < 0.58 ? 12 : v.mp < 60 ? 7 : 0)
  if (!radius(u)) return
  // Only shorten optional detours. Every seat still reserves the full
  // radius for teammates, even if they would make a different choice.
  const greed = (style.caution + roll(style.key, 60)) / 2
  const detour = radius(u) - (health(u) < 0.32 ? 0 : 4 * (1 - greed))
  const open: Vec[] = [],
    shared: Vec[] = []
  for (const [i, p] of a.runes.entries()) {
    if (!(f.runes[i] <= f.time) || dist(u, p) > detour || !safe(p)) continue
    const way = dir(u, p)
    if (
      foes.some((v) => dist(v, p) < 5 || (dot(sub(v, u), way) > 0 && dist(v, toward(u, p, dist(u, v))) < 3))
    )
      continue
    const priority = (v: Unit) => health(v) * 18 + Math.max(0, dist(v, p) - 8)
    const owner = friends
      .filter((v) => dist(v, p) <= radius(v))
      .sort((x, y) => priority(x) - priority(y) || x.id - y.id)[0]
    if (!owner || owner.id === u.id) open.push(p)
    // The shared heal reaches 4.6m. Get inside the pulse without stealing
    // the 1.48m pickup, but don't wait for a player who may never come.
    else if (dist(u, p) < 8 && dist(u, p) > 3.6 && dist(owner, p) < 8) shared.push(toward(p, u, 3.4))
  }
  return nearest(u, open) ?? nearest(u, shared)
}

// The bridge is straight. Spread both ranks across it and rotate the
// formation for red. Lane names are seats and play no part in positioning.
function formation(f: Frame, u: Unit, team: Team, style: BotStyle) {
  const rank = f.units.filter((v) => v.team === team && v.kind === 'hero' && ranged(v) === ranged(u))
  const seat = rank.filter((v) => v.id < u.id).length - (rank.length - 1) / 2
  const sign = team ? -1 : 1
  const side = sign * style.strafePreference
  const drift = pulse(style, f.time, 8 + 4 * style.cadenceJitter, 61)
  const offset = sign * seat * 1.5 + side * (seat ? 0.25 : 0.8) + 0.55 * drift
  return { offset, side, drift }
}

function prey(u: Unit, foes: Unit[], friends: Unit[], focus: number, simple: boolean, safe: Intent['safe']) {
  let best: Unit | undefined,
    cost = Infinity
  for (const v of foes) {
    const d = dist(u, v)
    const gap = Math.max(0, d - u.stats.range - v.r)
    if (d > 13 || (gap > 0 && !safe(toward(u, v, gap + 0.25)))) continue
    let score = d
    if (!simple) {
      // Prefer a shared, exposed victim. A diver menacing a nearby carry
      // gets special attention from the frontline.
      const peel = role(u) === 'tank' && friends.some((w) => ranged(w) && dist(w, v) < 3.5)
      const isolated = !foes.some((w) => w !== v && dist(w, v) < 5)
      const engaged = friends.some((w) => w.id !== u.id && w.target === v.id && dist(w, v) < 10)
      score =
        0.35 * d +
        gap +
        (health(v) + v.shield / v.stats.hp) * 8 +
        (v.kind === 'clone' ? 5 : 0) -
        (focus === v.id ? 1.2 : 0) -
        (engaged ? 2 : 0) -
        (isolated ? 1.4 : 0) -
        (peel ? 4 : 0) -
        (v.buffs.stun || v.buffs.root || v.buffs.airborne || v.buffs.fear ? 1.5 : 0) -
        (role(u) === 'assassin' && ranged(v) ? 2 : 0)
    }
    if (score < cost || (score === cost && best && v.id < best.id)) {
      best = v
      cost = score
    }
  }
  return best
}

interface Context {
  f: Frame
  a: Arena
  u: Unit
  team: Team
  friends: Unit[]
  enemies: Unit[]
  foes: Unit[]
  mem: Memory
  difficulty: Difficulty
  order?: SignalOrder
  style: BotStyle
}

export function aramPlan({
  f,
  a,
  u,
  team,
  friends,
  enemies,
  foes,
  mem,
  difficulty,
  order,
  style,
}: Context): Intent {
  const simple = difficulty === 'novice' || difficulty === 'easy'
  const base = a.bases[team],
    sign = team ? -1 : 1
  const { offset, side, drift } = formation(f, u, team, style)
  const courage = clamp(
    0.5 + (style.aggression - style.caution) / 2 + 0.15 * pulse(style, f.time, 11, 62),
    0,
    1,
  )
  const behind = (p: Vec, d: number) => ({
    x: base.x + sign * Math.max(0, sign * (p.x - base.x) - d),
    z: base.z + offset,
  })
  const forts = f.units
    .filter((v) => v.hp > 0 && v.team === 1 - team && building(v))
    .sort((a, b) => a.tier - b.tier)
  const fort = forts[0]
  const wave = f.units.filter((v) => v.hp > 0 && v.team === team && waveUnit(v))
  const exposed = forts.filter(
    (t) => t.target === u.id || !wave.some((v) => dist(t, v) < Math.min(10, t.stats.range + v.r)),
  )
  const clearOf = (p: Vec, t: Unit) => dist(p, t) > t.stats.range + u.r + 0.25
  const safe = (p: Vec) => exposed.every((t) => clearOf(p, t))
  const safeRoute = (p: Vec) => {
    const way = sub(p, u)
    const length2 = dot(way, way) || 1
    return exposed.every((t) => {
      const closest = add(u, way, clamp(dot(sub(t, u), way) / length2, 0, 1))
      return clearOf(closest, t)
    })
  }
  const underFire = !safe(u)
  const escape = behind(u, 8)
  const result = (goal: Vec, target?: Unit, retreat = false): Intent => ({
    goal,
    target,
    retreat,
    underFire,
    safe,
    escape: retreat ? goal : escape,
  })
  const core = f.units.find((v) => v.team === team && v.kind === 'crystal') ?? base
  const intruder = nearest(core, enemies)
  const defend = intruder && dist(intruder, core) < 10
  const rival = prey(u, foes, friends, mem.focus, simple, safe)
  const foe = nearest(u, foes)
  const allies = friends.filter((v) => dist(u, v) < 11)
  const threats = foes.filter((v) => dist(u, v) < 10 && v.kind === 'hero')
  const siege = fort && !exposed.includes(fort) && dist(u, fort) < 16
  const finish =
    siege &&
    (fort.kind === 'crystal' || health(fort) < 0.28 || !threats.length || allies.length > threats.length + 1)
  const call =
    order && order.until > f.time && !defend && dist(u, order.at) < (order.id === 'retreat' ? 22 : 36)
      ? order
      : undefined

  // Drop aggro even with escort. Attacking a defending hero refreshes the
  // tower's anger, so only fire at the building on the way out.
  if (underFire) {
    const t = nearest(u, exposed)!
    return result(behind(t, t.stats.range + 2), t === fort && inRange(u, t) ? t : undefined, true)
  }
  if (call?.id === 'retreat') {
    const rally = behind(call.at, 10)
    return result((rally.x - u.x) * sign < 0 ? rally : u, undefined, true)
  }
  if (defend && dist(u, intruder) > 12 && !finish) return result(intruder)
  if (!defend && !finish && (!siege || health(u) < 0.25)) {
    const pickup = shrine(f, a, u, friends, foes, safeRoute, style)
    if (pickup) return result(pickup, foe && inRange(u, foe) ? foe : undefined, true)
  }

  // No fountain healing. Buy a brief window for restore, a shield or an
  // ally to arrive, then rejoin even if all four pickups are on cooldown.
  const outnumbered = !simple && threats.length >= allies.length + 2
  if (health(u) > 0.45 && !outnumbered && f.time > mem.withdrawUntil + 5) mem.recover = false
  if (!mem.recover && health(u) < (simple ? 0.15 : 0.36 - 0.18 * courage) && foe && dist(u, foe) < 8) {
    mem.recover = true
    mem.withdrawUntil = f.time + (simple ? 1.5 : 1.9 - 0.8 * courage)
  }
  if (outnumbered && (health(u) < 0.8 - 0.2 * courage || allies.length === 1) && !mem.recover) {
    mem.recover = true
    mem.withdrawUntil = f.time + 1.2
  }
  if (!defend && !finish && mem.withdrawUntil > f.time && foe) return result(escape, foe, true)
  if (
    call?.id === 'gather' &&
    safeRoute(call.at) &&
    !finish &&
    (!rival || dist(u, call.at) > 8 || dist(rival, call.at) > 7)
  )
    return result(call.at)

  const minion = nearest(
    u,
    enemies.filter((v) => waveUnit(v) && dist(u, v) < 12),
  )
  let target = rival ?? minion
  if (siege && (finish || !rival || dist(u, rival) > 7)) target = fort
  // Clear the wave from outside enemy protection instead of chasing a
  // defender through it. Do the same when defending our own crystal.
  if (minion && inRange(u, minion) && (!rival || !inRange(u, rival)) && !siege) target = minion
  if (defend && !finish && dist(intruder, core) < 6) target = intruder

  const job = role(u)
  const carry =
    !simple && (job === 'tank' || job === 'support')
      ? nearest(
          u,
          allies.filter((v) => role(v) === 'marksman' || role(v) === 'mage'),
        )
      : undefined
  let hold = false
  let goal: Vec = behind(fort ?? a.bases[1 - team], fort && exposed.includes(fort) ? fort.stats.range + 1 : 0)
  if (target) {
    const reach = attackReach(u, target)
    goal = inRange(u, target) ? u : target
    if (!simple && champion(target)) {
      if (ranged(u)) {
        // Keep one firing arc while closing and kiting so crossing into
        // attack range doesn't immediately reverse the movement order.
        const back = job === 'support' || health(u) < 0.35
        const arc = back ? 0.97 - 0.06 * courage : (difficulty === 'hard' ? 0.95 : 0.9) - 0.16 * courage
        const spacing = reach * arc
        const line = carry ? carry.z + side * 1.5 + drift : base.z + offset
        const lateral = clamp(line - target.z, -3.5, 3.5)
        goal = {
          x: target.x - sign * Math.sqrt(Math.max(0, spacing ** 2 - lateral ** 2)),
          z: target.z + lateral,
        }
        if (carry && sign * (goal.x - carry.x) > -1) goal.x = carry.x - sign
        // A nearer diver can force us off the ideal angle to a wounded target.
        if (foe && foe !== target && health(foe) > 0.12 && dist(foe, goal) < spacing - 0.6) {
          goal.x = foe.x - sign * Math.sqrt(Math.max(0, (spacing - 0.6) ** 2 - (goal.z - foe.z) ** 2))
        }
      } else if (!inRange(u, target)) {
        const gap = dist(u, target) - reach
        const flank = job === 'assassin'
        const width = flank ? 0.72 + 0.12 * style.roamBias : job === 'tank' ? 0.35 : 0.6
        // Approach wide, then curve into reach. Stay on the chosen shoulder
        // through the entire approach, even as the formation drifts.
        goal = {
          x: target.x + sign * (flank ? 0.25 + 0.6 * courage : courage - 1.6),
          z: target.z + side * (reach * width + 0.18 * drift + (flank ? Math.min(2, gap * 0.4) : 0)),
        }
        // Screen a carry until the enemy commits or a wounded foe is
        // catchable. Withhold the gap closer while holding the line.
        if (!defend && health(target) > 0.5) {
          if (carry && gap > 1 && dist(carry, target) > 6 + 3 * courage) {
            goal = toward(carry, target, 2.5 + 2 * courage)
            goal.z += side * 0.65 + 0.3 * drift
            hold = true
          } else if (flank && gap > 1.5 + 3 * courage) hold = true
        }
      }
    }
  } else if (carry && job === 'support' && sign * (carry.x - base.x) > 4) {
    goal = { x: carry.x - sign, z: carry.z + side * 1.5 + drift }
  } else if (foe && ranged(u)) {
    const front = allies.filter((v) => !ranged(v) && health(v) > 0.35).sort((x, y) => sign * (y.x - x.x))[0]
    if (front && sign * (goal.x - front.x) > 0 && sign * (u.x - front.x) > -3) goal = behind(front, 3)
  }
  // A safe direct attack can still have an unsafe flank or firing angle.
  // Fall back to the edge of basic range, never through an uncovered tower.
  if (!safeRoute(goal)) {
    const gap = target ? dist(u, target) - attackReach(u, target) : 0
    const edge = target && gap > 0 ? toward(u, target, gap + 0.25) : u
    goal = safeRoute(edge) ? edge : u
  }
  return result(goal, hold ? undefined : target)
}
