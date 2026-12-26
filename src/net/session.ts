import { moveSpeed } from '../sim/motion.ts'
import { arenas, constrain, waypoint } from '../sim/maps.ts'
import { add, clamp, dir, dist, len, norm, pos } from '../sim/math.ts'
import type { Arena, Frame, Input, Session, Unit, Vec } from '../sim/types.ts'
import { expand, type Delta } from './protocol.ts'
import { RemoteMotion } from './interpolation.ts'

type Motion = { seq: number; at: number; move?: Vec; go?: Vec }
const horizon = 0.24
const historyLimit = 96
const noMotion = (): Motion => ({ seq: 0, at: 0 })
const immobilized = ['stun', 'airborne', 'root', 'stasis', 'taunt'] as const

// A movement order persists until superseded. Only motion gets replayed.
// Combat, purchases, cooldowns and health always come from the server.
export class OnlineSession implements Session {
  readonly id: number
  readonly arena: Arena
  frame: Frame
  private baseline: Frame
  private me!: Unit
  private predicted!: Vec
  private remote = new RemoteMotion()
  private clock = 0
  private epoch = Infinity
  private sampleAt = 0
  private seq = 0
  private ack = 0
  private confirmed = noMotion()
  private pending: Motion[] = []
  private route?: { go: Vec; next: Vec; until: number }
  private send: (cmd: Input, seq: number) => void
  private release?: () => void

  constructor(
    id: number,
    frame: Frame,
    send: (cmd: Input, seq: number) => void,
    release: () => void,
    ack = 0,
  ) {
    this.id = id
    this.arena = arenas[frame.mode]
    this.frame = this.baseline = frame
    this.send = send
    this.release = release
    this.receive(frame, ack)
  }

  readonly sampleRemote = (unit: Unit, out: Vec) => this.remote.sample(unit, out)

  private get order() {
    return this.pending.at(-1) ?? this.confirmed
  }

  receive(frame: Frame, ack: number) {
    const hero = frame.units.find((u) => u.id === this.id)
    if (!hero || frame.mode !== this.arena.mode || !Number.isSafeInteger(ack) || ack < this.ack)
      throw new Error('Invalid player snapshot')
    this.remote.capture(frame, this.id)
    this.ack = ack
    this.seq = Math.max(this.seq, ack)
    while (this.pending.length && this.pending[0].seq <= ack) this.confirmed = this.pending.shift()!
    if (hero.hp <= 0 || frame.winner !== null) {
      this.pending.length = 0
      this.confirmed = noMotion()
    } else if (this.confirmed.go && dist(hero, this.confirmed.go) < 0.16) {
      this.confirmed = noMotion()
    }

    // Align the server clock to the earliest receipt, not to each packet.
    // A 125 ms Wi-Fi hiccup ages this sample instead of rewinding the runner.
    const offset = this.clock - frame.time
    const reset =
      !this.me || !Number.isFinite(this.epoch) || frame.tick < this.baseline.tick || offset > this.epoch + 0.5
    const discontinuity = reset || this.me.hp <= 0 || dist(this.me, hero) >= 2.25
    this.epoch = reset ? offset : Math.min(this.epoch, offset)
    this.sampleAt = discontinuity ? this.clock : Math.max(this.clock - horizon, frame.time + this.epoch)
    this.baseline = frame
    const last = this.me
    this.me = { ...hero }
    const show = (u: Unit) => (u.id === this.id ? this.me : u)
    this.frame = { ...frame, units: frame.units.map(show), roster: frame.roster.map(show) }
    this.predicted = pos(hero)

    // The acknowledged order was already simulated up to sampleAt. Integrate
    // only the elapsed portion since then and subsequent unacknowledged turns.
    // Several packets can land between two paints. Keep the same displayed
    // point throughout that batch, including when no render dt has elapsed.
    // Never integrate the walk leading up to a blink a second time on the
    // far side. Keep the held order for the *next* animation frame.
    let cursor = discontinuity
      ? this.clock
      : Math.max(this.clock - horizon, Math.min(this.sampleAt, this.pending[0]?.at ?? Infinity))
    let order = this.confirmed
    for (const input of this.pending) {
      if (input.at > cursor) this.walk(order, cursor, input.at)
      cursor = Math.max(cursor, input.at)
      order = input
    }
    this.walk(order, cursor, this.clock)
    const smooth = !discontinuity && hero.hp > 0 && frame.winner === null && dist(last, this.predicted) < 2.25
    this.me.x = smooth ? last.x : this.predicted.x
    this.me.z = smooth ? last.z : this.predicted.z
  }

  patch(delta: Delta, ack: number) {
    this.receive(expand(this.baseline, delta), ack)
  }

  private walk(order: Motion, from: number, until: number) {
    const me = this.me
    if ((!order.move && !order.go) || me.hp <= 0 || this.frame.winner !== null || from >= until) return
    if (
      me.recallUntil > this.frame.time ||
      immobilized.some((k) => (me.buffs[k]?.until ?? 0) > this.frame.time)
    )
      return
    // Follow the server's 50ms maximum stride even after several missed frames.
    while (from < until) {
      const dt = Math.min(0.05, until - from)
      from += dt
      const now = this.frame.time + Math.max(0, from - this.sampleAt)
      const origin = this.predicted
      let goal: Vec | undefined
      if (order.go) {
        if (dist(origin, order.go) < 0.16) break
        if (
          !this.route ||
          this.route.go !== order.go ||
          this.route.until < now ||
          dist(origin, this.route.next) < 0.23
        ) {
          this.route = {
            go: order.go,
            next: waypoint(this.arena, origin, order.go, me.r, this.frame.walls),
            until: now + 0.33,
          }
        }
        goal = this.route.next
      }
      const heading = order.move ?? dir(origin, goal!)
      const stride = Math.min(moveSpeed(me, now) * dt, goal ? dist(origin, goal) : Infinity)
      this.predicted = constrain(this.arena, origin, add(origin, heading, stride), me.r, this.frame.walls)
      if (dist(origin, this.predicted) < 0.00001) break
      me.moving = true
      if (now - Math.max(me.lastAttackAt, me.lastCastAt) > 0.17) me.dir = heading
    }
  }

  advance(dt: number) {
    if (!this.release || this.frame.winner !== null || !Number.isFinite(dt) || dt <= 0) return
    this.remote.advance(dt)
    const before = this.clock
    this.clock += dt
    if (this.me.hp <= 0) return
    const me = this.me
    const origin = this.predicted
    const until = Math.min(this.clock, this.sampleAt + horizon)
    this.walk(this.order, before, until)
    if (until <= before) me.moving = false
    const dx = this.predicted.x - origin.x,
      dz = this.predicted.z - origin.z
    const stride = Math.hypot(dx, dz)
    const error = dist(me, origin)
    // Correct real mismatches without ever spending a whole forward stride
    // on a backwards correction. At rest converge fully to a stop or stun.
    const gain =
      stride > 0 ? Math.min(1 - Math.exp(-9 * dt), (0.35 * stride) / (error || 1e-9)) : 1 - Math.exp(-18 * dt)
    const next = {
      x: me.x + dx + (origin.x - me.x) * gain,
      z: me.z + dz + (origin.z - me.z) * gain,
    }
    const display =
      error > 0.001 && stride > 0 ? constrain(this.arena, me, next, me.r, this.frame.walls) : next
    me.x = display.x
    me.z = display.z
  }

  input(cmd: Input) {
    if (!this.release || this.frame.winner !== null) return
    const seq = ++this.seq
    const stop = cmd.action?.type === 'stop' || cmd.action?.type === 'recall'
    if (cmd.move || cmd.go || stop) {
      const move = !stop && cmd.move && len(cmd.move) > 0.02 ? norm(cmd.move) : undefined
      const go = !stop && cmd.go ? pos(cmd.go) : undefined
      this.pending.push({ seq, at: this.clock, move, go })
      if (this.pending.length > historyLimit) this.pending.shift()
      if (!move && !go) this.me.moving = false
    }
    // Control already throttles intermediate turns. Edges and actions leave
    // synchronously, including a zero stick immediately after a direction.
    this.send(cmd, seq)
  }

  resume() {
    const move = this.order.move ?? { x: 0, z: 0 }
    this.pending.length = 0
    this.confirmed = noMotion()
    this.route = undefined
    this.remote.reset()
    this.epoch = Infinity
    this.receive(this.baseline, this.ack)
    // The bot owned the seat during disconnection. Send only the current
    // stick state, never an old click destination, cast or purchase.
    this.input({ move })
  }

  get disconnected() {
    return !this.release
  }

  detach() {
    this.release = undefined
    this.pending.length = 0
    this.remote.reset()
  }

  dispose() {
    const release = this.release
    this.detach()
    release?.()
  }
}
