import { moveSpeed } from '../sim/motion.ts'
import { arenas, constrain } from '../sim/maps.ts'
import { add, clamp, dir, dist, norm, pos } from '../sim/math.ts'
import type { Arena, Frame, Input, Session, Unit, Vec } from '../sim/types.ts'
import { expand, type Delta } from './protocol.ts'

// Keep the wire baseline separate from the predicted hero. Only position
// and facing are speculative. All clocks, damage and abilities come from
// the server, including during a stall.
export class OnlineSession implements Session {
  readonly id: number
  readonly arena: Arena
  frame: Frame
  private baseline: Frame
  private me!: Unit
  private origin!: Vec
  private error: Vec = { x: 0, z: 0 }
  private elapsed = 0
  private stick?: Vec
  private destination?: Vec
  private send: (cmd: Input) => void
  private release?: () => void
  private pending?: ReturnType<typeof setTimeout>
  private sent = -Infinity

  constructor(id: number, frame: Frame, send: (cmd: Input) => void, release: () => void) {
    this.id = id
    this.arena = arenas[frame.mode]
    this.frame = this.baseline = frame
    this.send = send
    this.release = release
    this.receive(frame)
  }

  receive(frame: Frame) {
    const hero = frame.units.find((u) => u.id === this.id)
    if (!hero || frame.mode !== this.arena.mode) throw new Error('Invalid hero')
    const smooth =
      this.elapsed > 0 &&
      this.me &&
      this.me.hp > 0 &&
      hero.hp > 0 &&
      frame.winner === null &&
      dist(this.me, hero) < 1.8
    this.error = smooth ? { x: this.me.x - hero.x, z: this.me.z - hero.z } : { x: 0, z: 0 }
    this.elapsed = 0
    this.baseline = frame
    if (hero.hp <= 0 || (this.destination && dist(hero, this.destination) < 0.25))
      this.destination = undefined
    this.origin = pos(hero)
    this.me = { ...hero }
    if (smooth) Object.assign(this.me, add(hero, this.error))
    const show = (u: Unit) => (u.id === this.id ? this.me : u)
    this.frame = { ...frame, units: frame.units.map(show), roster: frame.roster.map(show) }
  }

  patch(delta: Delta) {
    this.receive(expand(this.baseline, delta))
  }

  advance(dt: number) {
    if (!this.release || this.frame.winner !== null || this.me.hp <= 0) return
    const me = this.me
    const remaining = Math.max(0, 0.16 - this.elapsed)
    const step = clamp(dt, 0, 0.1)
    const predict = Math.min(remaining, step)
    this.elapsed += step
    const blocked =
      me.recallUntil > this.frame.time ||
      (['stun', 'airborne', 'root', 'stasis', 'taunt'] as const).some(
        (k) => (me.buffs[k]?.until ?? 0) > this.frame.time,
      )
    const move = this.stick ?? (this.destination && dir(this.origin, this.destination))
    if (!blocked && move && (move.x || move.z) && predict > 0) {
      const distance = Math.min(
        moveSpeed(me, this.frame.time + this.elapsed) * predict,
        this.destination ? dist(this.origin, this.destination) : Infinity,
      )
      this.origin = constrain(
        this.arena,
        this.origin,
        add(this.origin, move, distance),
        me.r,
        this.frame.walls,
      )
      me.dir = move
      me.moving = true
    }
    const falloff = Math.exp(-step * 18)
    this.error = { x: this.error.x * falloff, z: this.error.z * falloff }
    const display = add(this.origin, this.error)
    me.x = display.x
    me.z = display.z
  }

  // Coalesce high-frequency pointer events without delaying action edges.
  private flush = () => {
    this.pending = undefined
    if (!this.release || !this.stick) return
    this.sent = performance.now()
    this.send({ move: this.stick })
  }

  input(cmd: Input) {
    if (!this.release || this.frame.winner !== null) return
    if (cmd.move || cmd.go || cmd.action?.type === 'stop' || cmd.action?.type === 'recall') {
      this.stick = cmd.move && norm(cmd.move)
      this.destination = cmd.go && pos(cmd.go)
      clearTimeout(this.pending)
      this.pending = undefined
      if (this.stick && !cmd.action) {
        const wait = this.sent + 34 - performance.now()
        if (wait <= 0) this.flush()
        else this.pending = setTimeout(this.flush, wait)
        return
      }
    }
    this.send(cmd)
  }

  resume() {
    clearTimeout(this.pending)
    this.destination = undefined
    this.flush()
  }

  get disconnected() {
    return !this.release
  }

  detach() {
    clearTimeout(this.pending)
    this.release = undefined
  }

  dispose() {
    const release = this.release
    this.detach()
    release?.()
  }
}
