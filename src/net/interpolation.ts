import type { Frame, Unit, Vec } from '../sim/types.ts'
import { moveSpeed } from '../sim/motion.ts'
import { resetTeleports } from '../sim/motion-events.ts'

type Point = Vec & { time: number }
type Track = Pick<Unit, 'kind' | 'team' | 'hero'> & { points: Point[] }

const HISTORY = 8
const MAX_GAP = 0.75
const LOOKAHEAD = 0.08
const MAX_SLEW = 0.08
const PLAYER_MS = 100
const TV_MS = 180
const STABLE_MS = 78
const STEADY_TICKS = 20

function matches(track: Track, unit: Unit) {
  return track.kind === unit.kind && track.team === unit.team && track.hero === unit.hero
}

/** A delayed server clock shared by all remote actors. Never retain a wire frame. */
export class RemoteMotion {
  private tracks = new Map<number, Track>()
  private latest = -Infinity
  private lastMotionEvent = 0
  private clock = 0
  private rate = 1
  private idle = 0
  private targetMs = PLAYER_MS
  private receivedMs?: number
  private lastTick = -1
  private jitterMs = 0
  private steady = 0

  get delayMs() {
    return this.targetMs
  }

  get stable() {
    return this.steady >= STEADY_TICKS
  }

  private protect(extraMs: number) {
    this.steady = 0
    this.targetMs = Math.max(this.targetMs, PLAYER_MS + Math.min(50, extraMs))
  }

  // Compare intervals, never the origins of the browser and match clocks.
  // Compare the most recent interval with a smoothed jitter estimate. A
  // single late packet gets an immediate response, while the 8–10 ms band
  // prevents toggling on every packet near the stability threshold.
  private observe(f: Frame, atMs: number) {
    const previous = this.receivedMs
    if (previous !== undefined && f.time === this.latest) return
    if (previous !== undefined) {
      const stepMs = (f.time - this.latest) * 1000
      const errorMs = Math.abs(atMs - previous - stepMs)
      this.jitterMs += (Math.min(errorMs, 100) - this.jitterMs) / 8
      if (f.tick > this.lastTick + 1 || stepMs > 75) this.protect(25)
      else if (errorMs > 18 || this.jitterMs > 10) this.protect(Math.max(0, errorMs - 12))
      else if (this.jitterMs <= 8) {
        // Wait for a second of regular delivery, then trim 1 ms per update.
        if (!this.stable) this.steady++
        if (this.stable) this.targetMs = Math.max(STABLE_MS, this.targetMs - 1)
      }
    }
    this.receivedMs = atMs
    this.lastTick = f.tick
  }

  reset(): void {
    this.tracks.clear()
    this.lastMotionEvent = 0
    this.latest = -Infinity
    this.clock = this.idle = 0
    this.rate = 1
    this.receivedMs = undefined
    this.lastTick = -1
    this.jitterMs = this.steady = 0
    this.targetMs = PLAYER_MS
  }

  capture(f: Frame, localId: number, receivedAtMs?: number) {
    const time = f.time
    const at = localId !== 0 && Number.isFinite(receivedAtMs) ? receivedAtMs : undefined
    const elapsed = at !== undefined && this.receivedMs !== undefined ? at - this.receivedMs : 0
    if (
      time < this.latest ||
      time - this.latest > MAX_GAP ||
      this.idle > MAX_GAP ||
      elapsed < 0 ||
      elapsed > MAX_GAP * 1000 ||
      f.winner !== null
    )
      this.reset()

    if (at !== undefined) this.observe(f, at)
    else {
      // Spectator feeds are 10 Hz. Untimed sources have no delivery evidence.
      this.receivedMs = undefined
      this.steady = this.jitterMs = 0
      this.targetMs = localId === 0 ? TV_MS : PLAYER_MS
    }
    // A larger buffer must never seek backwards. Only change the clock rate.
    const target = time - this.targetMs / 1000
    if (this.latest === -Infinity || target - this.clock > MAX_GAP) this.clock = target
    this.rate = 1 + Math.max(-MAX_SLEW, Math.min(MAX_SLEW, (target - this.clock) * 2))
    this.latest = time
    this.idle = 0

    // Rebuild membership on every snapshot, including fog changes between draws.
    const visible = new Map<number, Track>()
    const resets = resetTeleports(this.tracks, f.events, this.lastMotionEvent, localId)
    this.lastMotionEvent = resets.through
    for (const u of f.units) {
      if (u.id === localId || u.hp <= 0) continue
      let track = this.tracks.get(u.id)
      if (!track || !matches(track, u)) {
        track = { kind: u.kind, team: u.team, hero: u.hero, points: [] }
      }
      const points = track.points
      const last = points.at(-1)
      if (last) {
        const dt = time - last.time
        // Ordinary steps cannot reach the 4 m floor. Only look up buffs
        // and equipment when a long segment needs the speed allowance.
        const gap = Math.hypot(last.x - u.x, last.z - u.z)
        if (gap > 4 && gap > moveSpeed(u, time) * dt * 2.5 + 1.5) points.length = 0
        else if (dt === 0) points.pop()
      }
      // Reuse the oldest point once the history fills.
      const point = points.length === HISTORY ? points.shift()! : { time, x: 0, z: 0 }
      point.time = time
      point.x = u.x
      point.z = u.z
      points.push(point)
      visible.set(u.id, track)
    }
    this.tracks = visible
    return resets.local
  }

  advance(dt: number): void {
    if (this.latest === -Infinity || !Number.isFinite(dt) || dt <= 0) return
    this.idle += dt
    this.clock = Math.min(this.latest + LOOKAHEAD, this.clock + dt * this.rate)
    // React while waiting for the delayed packet. Count droughts on the
    // shared playback clock, independently of the number of actors drawn.
    if (this.receivedMs !== undefined && this.clock > this.latest + 0.004) {
      this.protect((this.clock - this.latest) * 1000)
      this.rate = 1 - MAX_SLEW
    }
  }

  sample(unit: Unit, out: Vec): boolean {
    const track = this.tracks.get(unit.id)
    if (!track || !matches(track, unit) || unit.hp <= 0) return false
    const points = track.points
    let i = points.length - 1
    while (i > 0 && points[i - 1].time >= this.clock) i--
    const b = points[i]
    out.x = b.x
    out.z = b.z
    if (i === 0) return true

    const a = points[i - 1]
    const dt = b.time - a.time
    const dx = b.x - a.x
    const dz = b.z - a.z
    // During a brief underrun only extend ordinary movement, never a dash.
    if (this.clock > b.time) {
      const ceiling = Math.max(10, moveSpeed(unit, b.time) * 1.35)
      if (!unit.moving || dx * dx + dz * dz > (ceiling * dt) ** 2) return true
    }
    // Average two consistent strides when coasting through a packet gap.
    // Otherwise a 1 cm quantization step can become a visible speed change
    // on the first paint after the next batch.
    let vx = dx / dt,
      vz = dz / dt
    if (this.clock > b.time && i > 1) {
      const before = points[i - 2]
      const scale = b.time - before.time
      const x = (b.x - before.x) / scale,
        z = (b.z - before.z) / scale
      if (Math.abs(x - vx) + Math.abs(z - vz) < 0.45) {
        vx = x
        vz = z
      }
    }
    out.x += vx * (this.clock - b.time)
    out.z += vz * (this.clock - b.time)
    return true
  }
}
