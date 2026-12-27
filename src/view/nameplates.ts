/** A plate's y is the top of the health bar. The name sits just above it.
 * Keep this anchor for both damage numbers and team signals. */
export type Plate = { x: number; y: number; w: number; h: number }

// Extend only the right edge. Keep the original bar anchor and put the
// hat count and coin in one column beside it, even on a narrow screen.
export const bountyWidth = 48
export function reserveBounty(
  plate: Plate,
  barWidth: number,
  size: number,
  screen: { width: number; height: number },
) {
  plate.w = plate.w / 2 + barWidth / 2 + (4 + bountyWidth + 2) * size
  plate.h = 36 * size
  plate.x = Math.max(0, Math.min(plate.x, screen.width - plate.w))
  plate.y = Math.max(21 * size, Math.min(plate.y, screen.height - 15 * size))
}

// Search the nearest gap on the current row, then the rows above it. In
// particular, the hat counter extends well past the end of a hero's HP bar.
// Moving slightly sideways is preferable to jumping over two entire rows.
export function fitPlate(
  plate: Plate,
  reserved: readonly Plate[],
  count: number,
  width: number,
  travel: number,
  minY: number,
  faces?: readonly Plate[],
  faceCount = 0,
): boolean {
  const { x, y, w, h } = plate
  const step = Math.ceil(h + 1)
  let best = Infinity
  const minX = Math.max(x - travel, Math.min(0, x))
  const maxX = Math.min(x + travel, Math.max(x, width - w))
  for (let row = 0; row <= (travel ? (faceCount > 10 ? 5 : 3) : 0); row++) {
    const rise = row * step
    const top = y - rise
    if (rise >= best || top < minY) break
    for (let side = -1; side <= 1; side += 2) {
      let left = x
      // Each move clears at least one blocker permanently in this direction.
      for (let hop = 0; hop <= count + faceCount; hop++) {
        const cost = rise + Math.abs(left - x) * 1.2
        if (cost >= best || left < minX || left > maxX) break
        let next = left
        for (let i = 0; i < count; i++) {
          const r = reserved[i]
          // The lower padding is common. A short bar above a hero needs
          // to clear the other plate's title, not just its own height.
          if (top <= r.y - r.h || top >= r.y + h || left + w <= r.x || left >= r.x + r.w) continue
          next = side < 0 ? Math.min(next, r.x - w - 1) : Math.max(next, r.x + r.w + 1)
        }
        if (next === left) {
          // Avoid masking a nearby face when a small nudge will clear it.
          // Keep a valid fallback even in a packed cluster of doubles.
          if (faces)
            for (let i = 0; i < faceCount; i++) {
              const r = faces[i]
              if (top <= r.y - r.h || top >= r.y + h || left + w <= r.x || left >= r.x + r.w) continue
              next = side < 0 ? Math.min(next, r.x - w - 1) : Math.max(next, r.x + r.w + 1)
            }
          const score = cost + (next === left ? 0 : step * 1.7)
          if (score < best) {
            best = score
            plate.x = left
            plate.y = top
          }
          if (next === left) break
        }
        left = next
      }
      if (!best || !travel) break
    }
  }
  return best < Infinity
}
