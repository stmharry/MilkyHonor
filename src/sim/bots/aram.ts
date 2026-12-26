import { heroes } from '../heroes.ts'
import { add, clamp, dir, dist, dot, nearest, sub, toward } from '../math.ts'
import type { Arena, Difficulty, Frame, SignalOrder, Team, Unit, Vec } from '../types.ts'
import { building, champion, waveUnit } from '../units.ts'
import { health } from './strategy.ts'

type Memory = { focus: number; recover: boolean; withdrawUntil: number }
type Intent = {
  goal: Vec
  escape: Vec
  target?: Unit
  safe: (p: Vec) => boolean
  retreat: boolean
  underFire: boolean
}

const ranged = (v: Unit) => v.stats.range > 4
const role = (v: Unit) => heroes[v.hero!].role
const inRange = (u: Unit, v: Unit) => dist(u, v) <= u.stats.range + v.r

// Reserve each pickup for the teammate most in need within a short walk.
// Recompute from current vision so a dead ally or a newly contested route
// releases it immediately, regardless of bot input order.
function shrine(f: Frame, a: Arena, u: Unit, friends: Unit[], foes: Unit[], safe: Intent['safe']) {
  const radius = (v: Unit) => (health(v) < 0.32 ? 21 : health(v) < 0.58 ? 12 : v.mp < 60 ? 7 : 0)
  if (!radius(u)) return
  const open: Vec[] = [],
    shared: Vec[] = []
  for (const [i, p] of a.runes.entries()) {
    if (!(f.runes[i] <= f.time) || !safe(p) || dist(u, p) > radius(u)) continue
    const way = dir(u, p)
    if (
      foes.some((v) => dist(v, p) < 5 || (dot(sub(v, u), way) > 0 && dist(v, toward(u, p, dist(u, v))) < 3))
    )
      continue
    const priority = (v: Unit) => health(v) * 18 + dist(v, p)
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
function formation(f: Frame, u: Unit, team: Team) {
  const rank = f.units.filter((v) => v.team === team && v.kind === 'hero' && ranged(v) === ranged(u))
  const index = rank.filter((v) => v.id < u.id).length
  return (team ? -1 : 1) * (index - (rank.length - 1) / 2) * 1.65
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
        (v.buffs.stun || v.buffs.root || v.buffs.airborne ? 1.5 : 0) -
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
}

export function aramPlan({ f, a, u, team, friends, enemies, foes, mem, difficulty, order }: Context): Intent {
  const simple = difficulty === 'novice' || difficulty === 'easy'
  const base = a.bases[team],
    sign = team ? -1 : 1,
    offset = formation(f, u, team)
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
  const safe = (p: Vec) => exposed.every((t) => dist(p, t) > t.stats.range + u.r + 0.25)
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
    const pickup = shrine(f, a, u, friends, foes, safe)
    if (pickup) return result(pickup, foe && inRange(u, foe) ? foe : undefined, true)
  }

  // No fountain healing. Buy a brief window for restore, a shield or an
  // ally to arrive, then rejoin even if all four pickups are on cooldown.
  const outnumbered = !simple && threats.length >= allies.length + 2
  if (health(u) > 0.45 && !outnumbered && f.time > mem.withdrawUntil + 5) mem.recover = false
  if (!mem.recover && health(u) < (simple ? 0.15 : 0.27) && foe && dist(u, foe) < 8) {
    mem.recover = true
    mem.withdrawUntil = f.time + 1.5
  }
  if (outnumbered && (health(u) < 0.7 || allies.length === 1) && !mem.recover) {
    mem.recover = true
    mem.withdrawUntil = f.time + 1.2
  }
  if (!defend && !finish && mem.withdrawUntil > f.time && foe) return result(escape, foe, true)
  if (
    call?.id === 'gather' &&
    safe(call.at) &&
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

  let goal: Vec = behind(fort ?? a.bases[1 - team], fort && exposed.includes(fort) ? fort.stats.range + 1 : 0)
  if (target) {
    const reach = u.stats.range + target.r
    goal = inRange(u, target) ? u : target
    if (!simple && champion(target)) {
      if (ranged(u)) {
        // Attack on the move, keeping a firing arc behind the brawlers.
        const back = role(u) === 'support' || health(u) < 0.35
        const spacing = reach * (back ? 0.94 : difficulty === 'hard' ? 0.86 : 0.78)
        const lateral = clamp(base.z + offset - target.z, -3.5, 3.5)
        goal = { x: target.x - sign * Math.sqrt(spacing ** 2 - lateral ** 2), z: target.z + lateral }
        if (foe && dist(u, foe) < spacing - 0.5 && health(foe) > 0.12) goal = add(u, dir(foe, u), 2)
      } else if (!inRange(u, target) && (offset || role(u) === 'assassin')) {
        // Cut off one shoulder without walking past basic attack range.
        const side = Math.sign(offset) || sign
        goal = {
          x: target.x + sign * (role(u) === 'assassin' ? 0.6 : -0.7),
          z: target.z + side * (reach - 0.55),
        }
      }
    }
  } else if (foe && ranged(u)) {
    const front = allies.filter((v) => !ranged(v) && health(v) > 0.35).sort((x, y) => sign * (y.x - x.x))[0]
    if (front && sign * (goal.x - front.x) > 0 && sign * (u.x - front.x) > -3) goal = behind(front, 3)
  }
  // Orders.walk uses the shared wall-aware pathfinder for every go order.
  // Keep a margin for the full interval before the next bot decision.
  if (!safe(toward(u, goal, 1.6))) goal = u
  return result(goal, target)
}
