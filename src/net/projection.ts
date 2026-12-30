import { arenas } from '../sim/maps.ts'
import { healingReceived } from '../sim/items/modifiers.ts'
import { moveSpeed } from '../sim/motion.ts'
import { STICKER_DURATION } from '../sim/stickers.ts'
import type { Frame, GameEvent, Shot, Unit, Vec } from '../sim/types.ts'

// Only display values participate. Every starting value must also survive a
// keyframe, so a spectator or rejoining seat can enter on any captured tick.
export const millis = (n: number) => Math.round(n * 1000) / 1000 || 0
export const cm = (n: number) => Math.round(n * 100) / 100 || 0
const sectors = 252 // four exact cardinal directions and a sentinel for no facing
const headings = Array.from({ length: sectors }, (_, i) => {
  const a = (2 * Math.PI * i) / sectors
  return { x: Math.round(Math.cos(a) * 1e6) / 1e6 || 0, z: Math.round(Math.sin(a) * 1e6) / 1e6 || 0 }
})
headings.push({ x: 0, z: 0 })

export function angle(v: Vec) {
  if (v.x === 0 && v.z === 0) return sectors
  return (Math.round(Math.atan2(v.z, v.x) * (sectors / (2 * Math.PI))) + sectors) % sectors
}
export function facing(index: number) {
  if (!headings[index]) throw Error('Invalid direction')
  return headings[index]
}

export type Clock = Pick<Frame, 'mode' | 'time' | 'tick'>
export const activeEvent = (e: GameEvent, time: number) =>
  e.time > time - (e.type === 'sticker' ? STICKER_DURATION : 2.4)

export function advanceShot(s: Shot, target: Unit | undefined, elapsed: number): Shot {
  if (!s.target || elapsed <= 0) return s
  const end = target ? { x: target.x, z: target.z } : s.end
  const dx = end.x - s.x,
    dz = end.z - s.z
  const distance = Math.sqrt(dx * dx + dz * dz)
  const f = distance ? Math.min(1, (s.speed * elapsed) / distance) : 0
  return { ...s, x: cm(s.x + f * dx), z: cm(s.z + f * dz), end }
}

// Project up to one captured interval. A long interruption is repaired with
// absolute values, never a client-side replay of missed simulation steps.
export function advanceUnit(u: Unit, from: Clock, to: Clock, hidden = false): Unit {
  const dt = millis(to.time - from.time)
  if (dt <= 0 || dt > 0.1) return u
  const hero = u.kind === 'hero'
  const active = !hidden && u.hp > 0
  const payout = hero && Math.floor(to.tick / 20) > Math.floor(from.tick / 20)
  if (
    !payout &&
    !u.attackCd &&
    !(active && u.moving) &&
    (!hero ||
      hidden ||
      (!u.spellCd &&
        !u.healCd &&
        !u.activeCd &&
        !u.cd[0] &&
        !u.cd[1] &&
        !u.cd[2] &&
        (!active || (u.hp >= u.stats.hp && u.mp >= u.stats.mp))))
  )
    return u
  const next = { ...u }
  if (u.attackCd) next.attackCd = Math.max(0, millis(u.attackCd - dt))
  if (active && u.moving) {
    // Difference of rounded distances keeps a constant velocity within a
    // centimeter of its unrounded path, without a hidden fractional carry.
    // A fresh keyframe can join it at any phase.
    const pace = moveSpeed(u, to.time, false) * 100
    const dx = pace * u.dir.x,
      dz = pace * u.dir.z
    next.x = (Math.round(u.x * 100) + Math.round(dx * to.time) - Math.round(dx * from.time)) / 100
    next.z = (Math.round(u.z * 100) + Math.round(dz * to.time) - Math.round(dz * from.time)) / 100
  }
  if (!hero) return next
  if (payout) {
    const coins = to.mode === 'aram' ? (u.augments?.includes('goose') ? 23 : 16) : to.mode === 'duel' ? 9 : 7
    next.score = { ...u.score, earned: u.score.earned + coins }
    // Rival wallets are redacted even in vision. The tape has public gold
    // but no build. Exceptional rewards and level rollover come from the host.
    if (u.build.length || u.gold || u.xp) {
      next.gold += coins
      next.xp += to.mode === 'aram' ? 13 : 6
    }
  }
  if (hidden) return next
  if (u.spellCd) next.spellCd = Math.max(0, millis(u.spellCd - dt))
  if (u.healCd) next.healCd = Math.max(0, millis(u.healCd - dt))
  if (u.activeCd) next.activeCd = Math.max(0, millis(u.activeCd - dt))
  if (u.cd[0] || u.cd[1] || u.cd[2]) {
    next.cd = [Math.max(0, millis(u.cd[0] - dt)), Math.max(0, millis(u.cd[1] - dt)), Math.max(0, millis(u.cd[2] - dt))]
  }
  if (!active || (u.hp >= u.stats.hp && u.mp >= u.stats.mp)) return next
  const base = arenas[to.mode].bases[u.team as 0 | 1]
  const home = to.mode !== 'aram' && (base.x - u.x) ** 2 + (base.z - u.z) ** 2 < 4.3 ** 2
  if (u.hp < u.stats.hp) {
    const regen = (to.time - u.lastHitAt > 4 ? u.stats.regen : 0) + (home ? 0.28 * u.stats.hp : 0)
    next.hp = Math.min(u.stats.hp, millis(u.hp + dt * regen * healingReceived(u, to.time)))
  }
  if (u.mp < u.stats.mp) {
    const mana = 5.5 + (u.augments?.includes('fountain') ? 0.05 * u.stats.mp : 0) + (u.buffs.blue ? 18 : 0)
    next.mp = Math.min(
      u.stats.mp,
      millis(u.mp + dt * (mana * (1 + 0.005 * u.stats.haste) + (home ? 0.32 * u.stats.mp : 0))),
    )
  }
  return next
}
