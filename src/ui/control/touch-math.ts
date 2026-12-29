import type { JoystickMode } from '../../prefs.ts'
import type { Point } from './input.ts'

type Bounds = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

export function centerOf(box: Bounds): Point {
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

/** Keep the floating artwork inside the usable field, while a down at the
 * very edge still starts neutral. A fixed pad steers on the initial press. */
export function stickOrigin(mode: JoystickMode, press: Point, pad: Bounds, safe: Bounds) {
  const radius = pad.width * 0.33
  if (mode === 'fixed') {
    const center = centerOf(pad)
    return { center, visual: center, radius }
  }
  const half = pad.width / 2
  const visual = {
    x: Math.max(safe.left + half, Math.min(press.x, safe.left + safe.width - half)),
    y: Math.min(safe.top + safe.height - half, Math.max(press.y, safe.top + half)),
  }
  return { center: press, visual, radius }
}

export function dragLimit(button: Bounds) {
  // The end of a full throw must fit inside the boundary even when the
  // original touch landed on the outer rim of a large tablet button.
  const radius = Math.min(164, Math.max(96, button.width * 2.2))
  return { center: centerOf(button), radius, reach: Math.min(radius * 0.64, radius - button.width / 2 - 10) }
}

export function outsideLimit(limit: ReturnType<typeof dragLimit>, point: Point) {
  return Math.hypot(point.x - limit.center.x, point.y - limit.center.y) > limit.radius
}
