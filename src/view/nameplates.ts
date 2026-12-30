import { clamp } from '../sim/math.ts'
import type { Unit } from '../sim/types.ts'

/** A plate's y is the top of the health bar. The name sits just above it. */
export type Plate = { x: number; y: number; w: number; h: number }

// Both types of emote need a living, visible body. A roster entry, a
// decoy, a submerged Fish or Veil during her vanish cannot carry one.
export function canShowEmote(u: Unit) {
  return (
    u.kind === 'hero' &&
    u.hp > 0 &&
    !(u.x === -1 && u.z === -1) &&
    !(u.buffs.untargetable && (u.hero === 'fish' || (u.hero === 'veil' && u.lastSlot === 2)))
  )
}

export const bountyWidth = 48

// Only the viewport can displace a champion's bar. The coin and hat count
// extend the right edge without shifting the center of the health bar.
export function placeChampion(
  plate: Plate,
  center: number,
  base: number,
  barWidth: number,
  size: number,
  gold: number,
  screen: { width: number; height: number },
) {
  const half = 62 * size
  const right = gold ? barWidth / 2 + (4 + bountyWidth + 2) * size : half
  plate.w = half + right
  plate.h = (gold ? 36 : 34) * size
  plate.x = clamp(center - half, 0, screen.width - plate.w)
  plate.y = clamp(base, (gold ? 21 : 19) * size, screen.height - 15 * size)
}
