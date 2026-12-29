import { BOOST_HASTE, boosted } from './boost.ts'
import { extraHasteSpeed } from './bridge-stats.ts'
import type { Unit } from './types.ts'

/** A short follow-through gives melee heroes a window to close the gap.
 * Dashes and jumps are independent. Use the same rule for prediction. */
export function moveSpeed(u: Unit, now: number, enabled = boosted(u)) {
  const haste = u.buffs.haste,
    slow = u.buffs.slow
  const active = (key: 'sunbow'|'shadow'|'fiery'|'sprint'|'fang') =>
    (u.buffs[key]?.until ?? 0) > now
  const gear = (active('sunbow') ? .25 : 0) + (active('shadow') ? .10 : 0) +
    (active('fiery') ? .25 : 0) + (active('fang') ? .10 : 0) +
    (active('sprint') && u.items.includes('sprint') ? .18 : 0)
  const speed = u.stats.speed + (enabled ? extraHasteSpeed(u, BOOST_HASTE) : 0)
  const normal =
    speed * (1 + gear) *
    (1 + (haste && haste.until > now ? haste.value : 0)) *
    Math.max(0.2, 1 - (slow && slow.until > now ? slow.value : 0))
  const firing =
    u.kind === 'hero' && u.stats.range > 4 && now - u.lastAttackAt < Math.min(0.21, u.stats.interval * 0.33)
  // A channel's gait survives cleansing. Its cost is independent of enemy slows.
  const channel = u.state.maiShakeUntil > now + 1e-7 ? .75 : 1
  return (firing ? normal * 0.52 : normal) * channel * (enabled ? 1.08 : 1)
}
