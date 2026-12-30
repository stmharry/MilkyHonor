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
  const width = half + right
  plate.w = width
  plate.h = (gold ? 36 : 34) * size
  plate.x = Math.max(0, Math.min(screen.width - width, center - half))
  plate.y = Math.max((gold ? 21 : 19) * size, Math.min(screen.height - 15 * size, base))
}

/** Packed Float64Array variant writing [x, y, w, h] at `offset` with zero HeapNumber boxing. */
export function placeChampionRect(
  out: Float64Array,
  offset: number,
  center: number,
  base: number,
  barWidth: number,
  size: number,
  gold: number,
  screen: { width: number; height: number },
) {
  const half = 62 * size
  const right = gold ? barWidth / 2 + (4 + bountyWidth + 2) * size : half
  const width = half + right
  out[offset] = Math.max(0, Math.min(screen.width - width, center - half))
  out[offset + 1] = Math.max((gold ? 21 : 19) * size, Math.min(screen.height - 15 * size, base))
  out[offset + 2] = width
  out[offset + 3] = (gold ? 36 : 34) * size
}
