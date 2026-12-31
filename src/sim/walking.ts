import { constrain, waypoint } from './maps.ts'
import { add, clamp, dist, toward } from './math.ts'
import { gatePosition } from './rules.ts'
import type { Arena, Frame, Input, Unit, Vec } from './types.ts'
import { STEP } from './units.ts'

export type Path = { next?: Vec; pathAt?: number }
type Terrain = Pick<Frame, 'time' | 'walls'>

export function walkGoal(a: Arena, goal: Vec, r: number): Vec {
  return { x: clamp(goal.x, r, a.width - r), z: clamp(goal.z, r, a.height - r) }
}

function segment(arena: Arena, frame: Terrain, unit: Unit, from: Vec, to: Vec) {
  return gatePosition(arena, frame.time, unit, constrain(arena, from, to, unit.r, frame.walls))
}

// A stick is a unit direction, never a destination one metre ahead. Pursuit
// can approach a target directly, while a routed order may round a corner.
// Keep the gate on the last *observed* clock even during speculative steps.
export function walkStride(
  arena: Arena,
  frame: Terrain,
  unit: Unit,
  from: Vec,
  order: Pick<Input, 'move' | 'go'>,
  path: Path | undefined,
  pace: number,
  now = frame.time,
  dt = STEP,
): Vec {
  let left = pace * dt
  if (order.move) return segment(arena, frame, unit, from, add(from, order.move, left))
  const goal = order.go
  if (!goal) return from
  if (!path) return segment(arena, frame, unit, from, toward(from, goal, left))

  const tolerance = Math.max(0.23, pace * STEP * 0.65)
  let at = from
  while (left > 1e-7) {
    if (!path.next || dist(at, path.next) < tolerance || now >= (path.pathAt ?? 0)) {
      path.next = waypoint(arena, at, goal, unit.r, frame.walls)
      path.pathAt = now + 0.33
    }
    const distance = dist(at, path.next)
    if (distance < 1e-7) break // No route, or the closest legal point to an obstructed click.
    const to = distance <= left ? path.next : toward(at, path.next, left)
    at = segment(arena, frame, unit, at, to)
    // Only a reached corner can spend the rest. A collision, the gate or
    // arrival at the final destination ends the stride.
    if (distance >= left || dist(at, path.next) > 1e-7 || dist(at, goal) < 1e-7) break
    left -= distance
    path.next = undefined
  }
  if (dist(from, at) < 0.001) path.next = undefined
  return at
}
