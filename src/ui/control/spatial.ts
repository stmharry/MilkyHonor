import type { Direction } from './pad-driver.ts'

/** Centres and sizes in the same screen coordinate space. */
export type FocusBox = { x: number; y: number; w: number; h: number; adjust?: boolean }
export const arrows = ['up', 'down', 'left', 'right'] as const
type Links = Record<Direction, number>
const horizontal = (d: Direction) => d === 'left' || d === 'right'
const directions = (box: FocusBox) => (box.adjust ? arrows.slice(0, 2) : arrows)

// Prefer a neighbour in the same row/column. Measure the gap between edges
// as well as centres so a wide Play button is easy to reach from either side.
function distance(a: FocusBox, b: FocusBox, d: Direction, span: number) {
  const across = horizontal(d)
  const dx = b.x - a.x,
    dy = b.y - a.y
  const along = (across ? dx : dy) * (d === 'up' || d === 'left' ? -1 : 1)
  const side = Math.abs(across ? dy : dx)
  const width = (a.w + b.w) / 2,
    height = (a.h + b.h) / 2
  const gap = Math.max(0, side - (across ? height : width))
  // At an edge, aim at the other end of the same band.
  const wrap = along <= 0.5 || gap > along * 1.45
  const step = wrap ? span + along : along
  return (
    (wrap ? span * 2 : 0) +
    Math.max(0, step - (across ? width : height)) +
    step * 0.24 +
    side * 0.66 +
    gap * 3.2 +
    (gap > 1 ? 12 : 0)
  )
}

/**
 * Irregular columns, wide buttons and rows of selects can produce traps
 * with nearest-neighbour search alone. Keep an outward tree from one
 * control, bridging only disconnected groups. Then ensure every group
 * can also get back, without disturbing any protected outward links.
 */
export function spatialLinks(boxes: readonly FocusBox[]): Links[] {
  const n = boxes.length
  let extent = 1
  for (const b of boxes) extent = Math.max(extent, Math.abs(b.x) + b.w, Math.abs(b.y) + b.h)
  const span = 2 * extent + 1
  const available = boxes.map(directions)
  const costs: Links[] = []
  const links = boxes.map((box, i) => {
    const row: Links = { up: i, down: i, left: i, right: i }
    const best = { up: Infinity, down: Infinity, left: Infinity, right: Infinity }
    for (const d of available[i]) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue
        const target = boxes[j]
        // A button in the same header isn't an Up or Down destination.
        // Keep unused directions free to scroll an information panel.
        const sameBand = horizontal(d)
          ? Math.abs(target.x - box.x) < 0.1 * Math.min(target.w, box.w)
          : Math.abs(target.y - box.y) < 0.1 * Math.min(target.h, box.h)
        if (sameBand) continue
        const score = distance(box, target, d, span)
        if (score < best[d]) {
          row[d] = j
          best[d] = score
        }
      }
      if (row[d] === i) best[d] = 4 * span
    }
    costs.push(best)
    return row
  })
  if (n < 2) return links

  const used = boxes.map(() => new Set<Direction>())
  function connect(inward: boolean) {
    const seen = new Set([0])
    const queue = [0]
    function add(i: number, d: Direction, j: number) {
      used[i].add(d)
      const to = inward ? i : j
      seen.add(to)
      queue.push(to)
    }
    while (seen.size < n) {
      while (queue.length) {
        const at = queue.pop()!
        if (!inward) {
          for (const d of available[at]) {
            const j = links[at][d]
            if (!seen.has(j)) add(at, d, j)
          }
        } else {
          for (let i = 0; i < n; i++) {
            if (seen.has(i)) continue
            const d = available[i].find((d) => links[i][d] === at)
            if (d) add(i, d, at)
          }
        }
      }
      if (seen.size === n) break
      // Spend a duplicate or wrap-around link before a direct neighbour.
      // There is always a free link because every control has at least
      // Up and Down, and the outward tree needs just n - 1 links.
      let from = -1,
        to = -1,
        dir: Direction = 'down',
        least = Infinity
      for (let i = 0; i < n; i++) {
        if (seen.has(i) === inward) continue
        for (const d of available[i]) {
          if (used[i].has(d)) continue
          for (let j = 0; j < n; j++) {
            if (seen.has(j) !== inward) continue
            const extra = distance(boxes[i], boxes[j], d, span) - costs[i][d]
            if (extra < least) {
              from = i
              to = j
              dir = d
              least = extra
            }
          }
        }
      }
      links[from][dir] = to
      add(from, dir, to)
    }
  }
  connect(false)
  connect(true)
  return links
}

// Native menus can capture controller input until the user touches the
// screen. Cycle only available options and keep the user's saved order.
export function nextOption(enabled: readonly boolean[], index: number, delta: number) {
  const n = enabled.length
  const start = index < 0 && delta < 0 ? 0 : index
  for (let step = 1; step <= n; ++step) {
    const j = (start + delta * step + n) % n
    if (enabled[j]) return j
  }
  return index
}

export function rangeStep(min: number, max: number, step: number, current: number, delta: number) {
  if (!(max > min)) return min
  // About twenty taps end-to-end, always on a legal step.
  const unit = step > 0 ? step : (max - min) / 20
  const count = Math.max(1, Math.round((max - min) / (20 * unit)))
  const index = Math.round((current - min) / unit) + delta * count
  return Number(
    (min + unit * Math.max(0, Math.min(index, Math.floor((max - min) / unit + 1e-9)))).toPrecision(12),
  )
}
