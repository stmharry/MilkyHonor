import { clamp } from '../sim/math.ts'

/** A plate's y is the top of the health bar. The name sits just above it.
 * Keep this anchor for both damage numbers and team signals. */
export type Plate = { x: number; y: number; w: number; h: number }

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
