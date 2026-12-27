import type { Context } from '../kit.ts'
import { dist } from '../math.ts'
import type { Unit } from '../types.ts'

function needsSpring(u: Unit) {
  return u.hp < u.stats.hp || u.mp < u.stats.mp
}

export function useNewActive(c: Context, id: string): boolean {
  const u = c.self
  let radius = u.r
  switch (id) {
    case 'sunbow':
      u.activeCd = 55
      c.buff(u, 'sunbow', 5, 1.8)
      break
    case 'bloodrage':
      u.activeCd = 55
      // Preserve fractional HP. Paying the cost bypasses shields and damage procs.
      u.hp *= .75
      c.shield(u, u.stats.hp * .35, 4)
      c.buff(u, 'bloodrage', 4, 45)
      break
    case 'spring': {
      radius = 8
      let lowest: Unit | undefined
      for (const ally of c.allies(u, radius)) {
        if (ally === u || ally.kind !== 'hero' || !needsSpring(ally)) continue
        if (!lowest || ally.hp / ally.stats.hp < lowest.hp / lowest.stats.hp) lowest = ally
      }
      if (!lowest && !needsSpring(u)) return false
      u.activeCd = 45
      for (const target of lowest ? [u, lowest] : [u]) {
        c.heal(target, target.stats.hp * .15)
        target.mp = Math.min(target.stats.mp, target.mp + target.stats.mp * .15)
      }
      break
    }
    case 'mirror_eye':
      u.activeCd = 45
      radius = 10
      for (const target of c.enemies(u, radius)) {
        // Area queries include overlapping hitboxes. Limit this reveal to centers in range.
        if (dist(u, target) > radius) continue
        c.buff(target, 'reveal', 4)
        c.buff(target, 'slow', 2, .3)
        c.damage(target, 110 + .4 * u.stats.ap, { type: 'magic', tag: 'item-mirror_eye', secondary: true })
      }
      break
    default: return false
  }
  c.fx('item-' + id, u, radius)
  return true
}

// The state object changes on death. Aggregate hits per simulation tick so even
// at 20 Hz with both endpoints included a life retains at most 61 entries.
type Loss = { at: number; fraction: number }
// A symbol keeps the rolling history out of the string-keyed counters and wire data.
const losses = Symbol('longnight')
type SurvivalState = Unit['state'] & { [losses]?: Loss[] }

export function syncSurvivalGear(u: Unit): void {
  const state: SurvivalState = u.state
  if (state[losses] && !u.items.includes('longnight')) delete state[losses]
  if (state.chaliceAt !== undefined && !u.items.includes('chalice')) delete state.chaliceAt
}

export function survivalTick(c: Context): void {
  const { self: u, now } = c
  syncSurvivalGear(u)
  if (!u.items.includes('chalice')) return
  // Start a fresh interval on purchase. Never bank pulses while unequipped.
  u.state.chaliceAt ??= now + 1
  if (now + 1e-7 < u.state.chaliceAt) return
  u.state.chaliceAt = now + 1
  if (u.mp < u.stats.mp) u.mp = Math.min(u.stats.mp, u.mp + u.stats.mp * .03)
  else if (u.hp < u.stats.hp) {
    c.heal(u, u.stats.hp * .015)
    c.fx('item-chalice', u, u.r)
  }
}

export function survivalHurt(c: Context, lost: number): void {
  const { self: u, now } = c
  if (u.hp <= 0 || lost <= 0) return
  const threshold = u.stats.hp * .3
  if (u.items.includes('fiery') && u.hp < threshold && u.hp + lost >= threshold &&
      (u.state.fieryAt ?? 0) <= now + 1e-7) {
    u.state.fieryAt = now + 75
    c.cleanse(u)
    c.shield(u, 230 + .65 * u.stats.ap, 3)
    c.buff(u, 'fiery', 3, .25)
    c.fx('item-fiery', u, u.r)
  }

  const state: SurvivalState = u.state
  if (!u.items.includes('longnight')) {
    delete state[losses]
    return
  }
  const recent = state[losses] ??= []
  while (recent.length && now - recent[0].at > 3 + 1e-7) recent.shift()
  // Refresh preserves HP percentage across equipment changes. Track losses
  // on the same basis so selling max HP cannot inflate earlier damage.
  const fraction = lost / u.stats.hp
  const last = recent.at(-1)
  if (last?.at === now) last.fraction += fraction
  else recent.push({ at: now, fraction })
  if (u.state.longnightAt > now + 1e-7) return
  if (recent.reduce((sum, hit) => sum + hit.fraction, 0) <= .25 + 1e-12) return
  u.state.longnightAt = now + 7
  c.fx('item-longnight', u, u.r)
  for (let second = 1; second <= 3; second++) {
    c.after(second, () => {
      if (u.state === state && state[losses] === recent && u.items.includes('longnight'))
        c.heal(u, u.stats.hp * .04)
    })
  }
}
