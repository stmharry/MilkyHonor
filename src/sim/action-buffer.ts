import { actionLocked, CAST_LOCK } from './combat.ts'
import { heroes } from './heroes.ts'
import { items } from './items/catalog.ts'
import type { Action, Unit } from './types.ts'

export const BUFFER_TICKS = 4
export const COOLDOWN_WINDOW = 0.18

/** Shared with prediction. Dash progress and practice overrides are local to the simulation. */
export function bufferable(u: Unit, a: Action, time: number, dashing = false, free = false): boolean {
  if (u.bot || u.dummy || u.kind !== 'hero' || !u.hero || u.team === 2 || u.hp <= 0) return false
  if (a.aim && (!Number.isFinite(a.aim.x) || !Number.isFinite(a.aim.z))) return false
  let cd: number
  let blockedByRoot = false
  switch (a.type) {
    case 'skill': {
      if (a.slot === undefined) return false
      const skill = heroes[u.hero].skills[a.slot]
      if (!skill || (!free && u.mp < skill.cost)) return false
      cd = u.cd[a.slot]
      blockedByRoot = skill.aim === 'dash'
      break
    }
    case 'spell':
      cd = u.spellCd
      blockedByRoot = u.spell === 'flash'
      break
    case 'active':
      if (!u.items.some((id) => items[id]?.active)) return false
      cd = u.activeCd
      break
    case 'heal':
      cd = u.healCd
      break
    default:
      return false
  }
  // Even a simultaneous stun must never bank a long cooldown for a later refund.
  if (cd > COOLDOWN_WINDOW) return false
  if (cd > 0 || u.buffs.stasis) return true
  if (a.type === 'spell' && u.spell === 'cleanse') return false
  if (actionLocked(u, time) || u.buffs.taunt || (blockedByRoot && u.buffs.root)) return true
  if (a.type === 'skill' && (dashing || u.buffs.silence)) return true
  // A basic resolves on its attack tick. Hold only its short windup, independent
  // of attack speed. Flash can still interrupt a skill on the input frame.
  return time - u.lastAttackAt < CAST_LOCK ||
    (time - u.lastCastAt < CAST_LOCK && !(a.type === 'spell' && u.spell === 'flash'))
}
