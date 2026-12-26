import type { Frame, Unit, Vec } from '../sim/types.ts'
import { resetFlashes } from '../sim/motion-events.ts'

type Point = Vec & { time: number }
type Track = Pick<Unit, 'kind' | 'team' | 'hero'> & { points: Point[] }

const HISTORY = 8
const MAX_GAP = 0.75
const LOOKAHEAD = 0.08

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

  reset(): void {
    this.tracks.clear()
    this.lastMotionEvent = 0
    this.latest = -Infinity
    this.clock = this.idle = 0
    this.rate = 1
  }

  capture(f: Frame, localId: number): void {
    const time = f.time
    if (time < this.latest || time - this.latest > MAX_GAP || this.idle > MAX_GAP || f.winner !== null)
      this.reset()

    // About two snapshots of headroom at 20 Hz (10 Hz for broadcasts). Slew toward
    // the newest packet in a batch, never seek backward on late arrivals.
    const target = time - (localId === 0 ? 0.18 : 0.1)
    if (this.latest === -Infinity || target - this.clock > MAX_GAP) this.clock = target
    this.rate = 1 + Math.max(-0.08, Math.min(0.08, (target - this.clock) * 2))
    this.latest = time
    this.idle = 0

    // Rebuild membership on every snapshot, including fog changes between draws.
    const visible = new Map<number, Track>()
    this.lastMotionEvent = resetFlashes(this.tracks, f.events, this.lastMotionEvent)
    for (const u of f.units) {
      if (u.id === localId || u.hp <= 0) continue
      let track = this.tracks.get(u.id)
      if (!track || !matches(track, u)) {
        track = { kind: u.kind, team: u.team, hero: u.hero, points: [] }
      }
      const points = track.points
      const last = points.at(-1)
      if (last && Math.hypot(last.x - u.x, last.z - u.z) > 4) points.length = 0
      else if (last?.time === time) points.pop()
      // Reuse the oldest point once the history fills.
      const point = points.length === HISTORY ? points.shift()! : { time, x: 0, z: 0 }
      point.time = time
      point.x = u.x
      point.z = u.z
      points.push(point)
      visible.set(u.id, track)
    }
    this.tracks = visible
  }

  advance(dt: number): void {
    if (this.latest === -Infinity || dt <= 0) return
    this.idle += dt
    this.clock = Math.min(this.latest + LOOKAHEAD, this.clock + dt * this.rate)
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
    if (this.clock > b.time && (!unit.moving || dx * dx + dz * dz > (10 * dt) ** 2)) return true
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
