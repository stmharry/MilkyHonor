import { canonical, readPads, single, type PadDevice, type PadSample } from './pad.ts'
import type { PadOptions } from './pad-face.ts'

export type Direction = 'up' | 'down' | 'left' | 'right'
export interface PadFrame extends PadSample {
  // Physical keys for the menu, canonical (standard layout) for combat.
  pressed: Set<number>
  combat: Set<number>
  triggered: Set<number>
  direction: Direction | null
}

function direction(sample: PadSample, previous: Direction | null): Direction | null {
  const { held, left } = sample
  if (!single(sample.layout)) {
    if (held.has(12)) return 'up'
    if (held.has(13)) return 'down'
    if (held.has(14)) return 'left'
    if (held.has(15)) return 'right'
  }
  if (!left) return null
  const x = Math.abs(left.x),
    y = Math.abs(left.y)
  if (Math.max(x, y) < (previous ? 0.36 : 0.53)) return null
  if (x > y) return left.x < 0 ? 'left' : 'right'
  return left.y < 0 ? 'up' : 'down'
}

export class PadReader {
  private prior?: PadSample
  private bindings = new Map<number, number>()
  private axis: Direction | null = null
  private next = 0
  private sustained = false
  private gated = false
  reset() {
    this.prior = undefined
    this.axis = null
    this.sustained = false
    this.next = 0
    this.bindings.clear()
    this.gated = true
  }
  read(devices: ArrayLike<PadDevice | null>, now: number, options?: PadOptions): PadFrame | null {
    const sample = readPads(devices, this.prior?.identity, options)
    if (!sample) {
      if (this.prior) this.reset()
      return null
    }
    const connected = this.prior?.identity !== sample.identity
    const priorFace = this.prior?.face
    if (connected || (sample.face !== priorFace && sample.face.some((n, i) => n !== priorFace?.[i]))) {
      this.axis = null
      this.bindings.clear()
      // A button waking the browser or changing halves must not buy, cast,
      // or start a match. Keep connection indicators visible during the gate.
      // The first fresh press after a touch calibration is valid, even
      // when it arrives in the same frame. Only gate keys already down.
      if (sample.held.size && (connected || this.prior?.held.size)) this.gated = true
    }
    const pressed = new Set<number>(),
      triggered = new Set<number>()
    if (this.gated) {
      this.gated = sample.held.size > 0 || !!sample.left || !!sample.right
      this.prior = sample
      return {
        ...sample,
        held: new Set(),
        left: null,
        right: null,
        combat: new Set(),
        pressed,
        triggered,
        direction: null,
      }
    }
    for (const key of this.bindings.keys()) if (!sample.held.has(key)) this.bindings.delete(key)
    for (const key of sample.held) {
      if (this.prior?.held.has(key)) continue
      pressed.add(key)
      const action = canonical(sample.layout, key, sample.held.has(7))
      if (action === undefined) continue
      this.bindings.set(key, action)
      triggered.add(action)
    }
    const dir = direction(sample, this.axis)
    const changed = dir !== this.axis
    // A long GPU frame immediately after a tap is not a long press.
    // Observe one stationary sample before allowing auto-repeat.
    const step = dir && (changed || (this.sustained && now >= this.next)) ? dir : null
    this.sustained = !changed && dir !== null
    if (step) this.next = now + (changed ? 320 : 115)
    this.axis = dir
    this.prior = sample
    return {
      ...sample,
      pressed,
      triggered,
      combat: new Set(this.bindings.values()),
      direction: step,
    }
  }
}

export function gamepads() {
  try {
    return navigator.getGamepads?.() ?? []
  } catch {
    // A Permissions Policy or a nonsecure page can disable this API.
    return []
  }
}

export function rumble(devices: readonly PadDevice[], strength: number, duration: number) {
  for (const device of devices) {
    if (!device.connected) continue
    try {
      const motor = device.vibrationActuator
      if (!motor?.playEffect) continue
      const effect = motor.playEffect('dual-rumble', {
        startDelay: 0,
        duration,
        strongMagnitude: strength,
        weakMagnitude: strength * 0.6,
      })
      void effect?.catch(() => {})
    } catch {
      /* Unsupported, disconnected or denied by this browser. */
    }
  }
}
