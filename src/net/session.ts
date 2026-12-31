import { moveSpeed } from '../sim/motion.ts'
import { walkGoal, walkStride, type Path } from '../sim/walking.ts'
import { STEP } from '../sim/units.ts'
import { arenas, constrain } from '../sim/maps.ts'
import { clamp, dir, dist, len, norm, pos } from '../sim/math.ts'
import { gatePosition } from '../sim/rules.ts'
import { isSocial } from '../sim/stickers.ts'
import type { Action, Arena, Frame, Input, Session, Unit, Vec } from '../sim/types.ts'
import { expand, type Delta } from './protocol.ts'
import { RemoteMotion } from './interpolation.ts'
import { Anticipation, type Attempt } from './anticipation.ts'
import { ArrivalClock } from './arrival.ts'
import { TurnStream } from './turns.ts'
import { InputLatency } from './input-latency.ts'

type Motion = {
  seq: number
  at: number
  move?: Vec
  stick?: Vec // Original axes for a resume. Prediction uses the normalized direction.
  go?: Vec
  interrupt?: Attempt
  aim?: number
}
const horizon = 0.32
const historyLimit = 96
const routeLimit = Math.ceil(horizon / STEP) + 1
const ticksPerSecond = 1 / STEP
const noMotion = (): Motion => ({ seq: 0, at: 0 })
const immobilized = ['stun', 'airborne', 'root', 'stasis', 'taunt', 'fear'] as const

// A movement order persists until superseded. Only motion gets replayed.
// Combat, purchases, cooldowns and health always come from the server.
export class OnlineSession implements Session {
  readonly id: number
  readonly arena: Arena
  externalRoom = false
  resultKey?: string
  teamPlay?: Session['teamPlay']
  honors?: Session['honors']
  mastery?: Session['mastery']
  rttMs?: number
  reconnecting = false
  takeParty?: Session['takeParty']
  loaded?: Session['loaded']
  private opening?: () => void
  frame: Frame
  onSnapshot?: (frame: Frame, self: Unit) => void
  private baseline: Frame
  private me!: Unit
  private predicted!: Vec
  private remote = new RemoteMotion()
  private clock = 0
  readonly feedback = new Anticipation()
  private arrival = new ArrivalClock()
  private readonly inputLatency = new InputLatency()
  private turns: TurnStream
  private drive?: Attempt
  private correctingUntil = 0
  private cancelRecall = 0
  private portrait?: { seq: number; id: number }
  private sampleAt = 0
  private seq = 0
  private ack = 0
  private confirmed = noMotion()
  private pending: Motion[] = []
  // Save only the handful of speculative click waypoints that can still
  // be rewound. Reusing a later corner on an earlier tick cuts through rock.
  private routes: (Path & { go: Vec; time: number })[] = []
  private partial?: { order: Motion; from: number; origin: Vec }
  private boosted?: boolean
  private release?: () => void

  constructor(
    id: number,
    frame: Frame,
    send: (cmd: Input, seq: number) => void,
    release: () => void,
    ack = 0,
    private sendBoost?: (enabled: boolean) => void,
    receivedAtMs = performance.now(),
  ) {
    this.id = id
    this.arena = arenas[frame.mode]
    this.frame = this.baseline = frame
    this.turns = new TurnStream(send, {
      apply: (cmd, seq) => this.predict(cmd, seq),
      discard: (seq) => {
        // Only a trailing stick can be withdrawn. The previous heading may
        // already have moved from pending to confirmed during the hold.
        if (this.pending.at(-1)?.seq !== seq) return
        this.pending.pop()
        this.cancelRecall = this.order.seq
        this.face()
      },
    })
    this.release = release
    this.receive(frame, ack, receivedAtMs)
  }

  inputSent(seq: number, atMs: number) {
    this.inputLatency.sent(seq, atMs)
  }

  diagnostics() {
    return {
      inputAckMs: this.inputLatency.snapshot(),
      interpolationMs: this.remote.delayMs,
      stable: this.remote.stable,
    }
  }

  syncOpening(send: () => void) {
    this.loaded = async () => {
      this.loaded = undefined
      if (this.disconnected || this.frame.tick !== 0) return
      send()
      // A disconnect or a host that stops responding must release the cover
      // so the ordinary reconnect and exit controls remain reachable.
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer)
          this.opening = undefined
          resolve()
        }
        const timer = setTimeout(finish, 38_000)
        this.opening = finish
      })
    }
  }

  readonly sampleRemote = (unit: Unit, out: Vec) => {
    if (!this.remote.sample(unit, out)) return false
    const gated = gatePosition(this.arena, this.frame.time, unit, out)
    out.x = gated.x
    out.z = gated.z
    return true
  }

  // Neither extrapolation nor a correction may open the gate before a snapshot does.
  private display(to: Vec) {
    const at = gatePosition(this.arena, this.frame.time, this.me, to)
    this.me.x = at.x
    this.me.z = at.z
    return at
  }

  private get order() {
    return this.pending.at(-1) ?? this.confirmed
  }

  get queued(): Action | undefined {
    return this.reconnecting ? undefined : this.feedback.queued
  }

  receive(frame: Frame, ack: number, receivedAtMs = performance.now()) {
    const hero = frame.units.find((u) => u.id === this.id)
    // A disconnected player can receive the final snapshot after another
    // player has reopened the lobby and reset the seat sequence.
    if (ack === 0 && (frame.winner === 0 || frame.winner === 1)) ack = this.ack
    if (!hero || frame.mode !== this.arena.mode || !Number.isSafeInteger(ack) || ack < this.ack)
      throw new Error('Invalid player snapshot')
    const last = this.me
    const timing = this.arrival.sample(this.clock, frame.time, frame.time - this.baseline.time)
    const jump = this.remote.capture(frame, this.id, receivedAtMs)
    this.inputLatency.acknowledge(ack, receivedAtMs)
    const speed = moveSpeed(hero, frame.time, this.boosted)
    this.ack = ack
    this.seq = Math.max(this.seq, ack)
    const over = hero.hp <= 0 || frame.winner !== null
    this.baseline = frame
    this.me = { ...hero }
    if (!over) {
      // Keep a tap followed immediately by an attack on the chosen portrait,
      // including when an older snapshot arrives between the two inputs.
      if (this.portrait && this.portrait.seq > ack) this.me.state = { ...hero.state, lock: this.portrait.id }
      else this.portrait = undefined
      this.feedback.reconcile(frame, this.me, ack)
      // An earlier snapshot must not restart a recall canceled by a newer turn.
      if (this.cancelRecall > ack) this.me.recallUntil = 0
      while (this.pending.length && this.pending[0].seq <= ack) {
        const command = this.pending.shift()!
        // A rejected recall never cleared the previous stick. A valid attack
        // cancels a click destination, even if the hero must chase first.
        if (!command.interrupt && !command.aim) this.confirmed = command
        else if (command.interrupt?.accepted || (command.aim && hero.target === command.aim))
          this.confirmed = noMotion()
      }
    }
    if (over) {
      this.pending.length = 0
      this.confirmed = noMotion()
      this.clearTransient()
    } else if (jump?.type === 'respawn' && jump.tag !== 'egg-revive' && !hero.moving) {
      // We can miss the entire death or recall during a network stall.
      // The host cleared its order. A fresh press in the same direction
      // must reach it, but keep any inputs still awaiting acknowledgement.
      this.confirmed = noMotion()
      if (!this.pending.length) this.turns.reset()
    } else if (this.confirmed.go && dist(hero, this.confirmed.go) < 0.16) {
      this.confirmed = noMotion()
    }
    this.turns.setStable(this.remote.stable)
    this.turns.setSpeed(speed)
    const show = (u: Unit) => (u.id === this.id ? this.me : u)
    this.frame = {
      ...frame,
      units: frame.units.map(show),
      roster: frame.roster.map(show),
    }
    if (frame.tick > 0) this.opening?.()
    this.onSnapshot?.(frame, hero)
    this.sampleAt = Math.max(this.clock - horizon, timing.at)

    this.partial = undefined
    const d = this.drive
    // An acknowledged blink was already displayed at input time. A different
    // jump (including a revive during a dash) takes priority over that cue.
    const shown =
      d?.accepted &&
      !d.motion!.duration &&
      (d.accepted.id === jump?.id ||
        (d.accepted.type === 'cast' && jump?.type === 'effect' && d.accepted.time === jump.time))
    const discontinuity = !last || last.hp <= 0 || over || timing.reset || (jump && !shown)
    if (d && !discontinuity) {
      const running = d.accepted && frame.time - d.accepted.time + 1e-6 < d.motion!.duration
      if ((d.seq > ack || running) && d.age < 1.2) {
        this.display(last)
        this.me.moving = last.moving
        this.face()
        return
      }
    }
    this.drive = undefined
    if (d || discontinuity) this.routes.length = 0
    while (this.routes.length && this.routes.at(-1)!.time > frame.time + 1e-7) this.routes.pop()
    const start = gatePosition(this.arena, frame.time, hero, pos(hero))
    this.predicted = start

    // The snapshot includes all time up to sampleAt. Earlier unacknowledged
    // orders select the heading at this boundary, never extra walking time.
    let cursor = this.sampleAt
    let order = this.confirmed
    for (const input of this.pending) {
      if (input.at > cursor) this.walk(order, cursor, input.at)
      cursor = Math.max(cursor, input.at)
      order = input
    }
    this.walk(order, cursor, this.clock)

    // Compare positions at the same instant. The unapplied part of a fast
    // stride can be several metres even when replay is exactly correct.
    const mismatch = last && dist(last, this.predicted) >= Math.max(2.75, speed * 0.45 + 1.5)
    if (d && (!d.accepted || mismatch)) this.correctingUntil = this.clock + 0.28
    if (discontinuity || (mismatch && this.clock >= this.correctingUntil)) {
      this.sampleAt = this.clock
      this.partial = undefined
      this.routes.length = 0
      this.correctingUntil = 0
      this.predicted = start
      this.display(start)
    } else this.display(last)
    this.face()
  }

  private blocked() {
    const u = this.me
    return (
      u.hp <= 0 ||
      u.recallUntil > this.frame.time ||
      immobilized.some((k) => (u.buffs[k]?.until ?? 0) > this.frame.time)
    )
  }

  private face() {
    const order = this.order,
      me = this.me
    if (me.hp <= 0 || this.frame.winner !== null) return
    const cue = this.feedback.facing(order.seq)
    if (cue) me.dir = cue
    if (this.blocked() || this.drive?.motion?.duration) return
    if (order.seq > this.ack) {
      if (order.move || order.go) {
        me.moving = true
        if (!cue) me.dir = order.move ?? dir(me, order.go!)
      } else me.moving = false
    } else if (!cue && order.move && this.frame.time - Math.max(me.lastAttackAt, me.lastCastAt) > 0.17) {
      me.dir = order.move
    }
  }

  private dash(d: Attempt) {
    const m = d.motion!,
      me = this.me
    const fraction = clamp(d.age / m.duration, 0, 1)
    const target = {
      x: d.event.x + (m.to.x - d.event.x) * fraction,
      z: d.event.z + (m.to.z - d.event.z) * fraction,
    }
    const landing =
      m.through && fraction < 1
        ? {
            x: clamp(target.x, me.r, this.arena.width - me.r),
            z: clamp(target.z, me.r, this.arena.height - me.r),
          }
        : constrain(this.arena, me, target, me.r, this.frame.walls, m.through)
    me.moving = fraction < 1
    this.predicted = this.display(landing)
    this.face()
  }

  patch(delta: Delta, ack: number, receivedAtMs = performance.now()) {
    this.receive(expand(this.baseline, delta), ack, receivedAtMs)
  }

  private walk(order: Motion, from: number, until: number) {
    const me = this.me
    if ((!order.move && !order.go) || this.frame.winner !== null || from >= until || this.blocked()) return

    // Paint fractions of a host tick from its original pose. Chaining
    // 16 ms sweeps would pick different wall contacts than a 50 ms sweep.
    if (this.partial?.order === order) {
      from = this.partial.from
      this.predicted = this.partial.origin
    }
    this.partial = undefined
    while (until - from > 1e-9) {
      const origin = this.predicted
      // Derive each deadline the same way as Game.step. Adding 0.05 to
      // floating-point seconds can keep haste active for an extra tick.
      const elapsed = from - this.sampleAt
      const tick = Math.floor((elapsed + 1e-9) / STEP)
      const phase = elapsed - tick * STEP
      const remaining = phase > 1e-9 ? STEP - phase : STEP
      const full = until - from >= remaining - 1e-9
      const dt = full ? remaining : until - from
      const now = (this.frame.tick + tick + 1) / ticksPerSecond
      let path: Path | undefined
      if (order.go) {
        if (dist(origin, order.go) < 0.16) break
        const previous = this.routes.at(-1)
        const route = { ...(previous?.go === order.go ? previous : undefined), go: order.go, time: now }
        // A partial preview must not consume a corner ahead of the tick.
        if (full) {
          this.routes.push(route)
          if (this.routes.length > routeLimit) this.routes.shift()
        }
        path = route
      }
      if (!full) this.partial = { order, from, origin }
      const pace = moveSpeed(me, now, this.boosted)
      this.predicted = walkStride(this.arena, this.frame, me, origin, order, path, pace, now, dt)
      if (dist(origin, this.predicted) < 0.00001) break
      me.moving = true
      if (now - Math.max(me.lastAttackAt, me.lastCastAt) > 0.17)
        me.dir = order.move ?? dir(origin, this.predicted)
      from += dt
    }
  }

  advance(dt: number) {
    if (!this.release || this.frame.winner !== null || !Number.isFinite(dt) || dt <= 0) return
    this.remote.advance(dt)
    const before = this.clock
    this.clock += dt
    this.turns.setStable(this.remote.stable)
    this.turns.setSpeed(
      moveSpeed(this.me, this.frame.time + Math.min(horizon, this.clock - this.sampleAt), this.boosted),
    )
    this.turns.flush(this.clock)
    this.feedback.advance(dt)
    if (this.me.hp <= 0) return
    const me = this.me
    if (this.drive?.motion?.duration && this.drive.age < 1.2) {
      this.dash(this.drive)
      return
    }
    const origin = this.predicted
    const until = Math.min(this.clock, this.sampleAt + horizon)
    this.walk(this.order, before, until)
    // Hold the last pose during an outage. Easing toward an old snapshot
    // here would pull a held stick backwards just as prediction runs out.
    if (
      until <= before &&
      (this.order.move || this.order.go) &&
      !this.blocked() &&
      this.clock >= this.correctingUntil
    ) {
      this.face()
      if (this.clock - this.sampleAt > horizon + STEP) me.moving = false
      return
    }
    this.display(this.blend(origin, dt))
    this.face()
    if (until <= before) me.moving = false
  }

  private blend(origin: Vec, dt: number) {
    const me = this.me
    if (me.x === origin.x && me.z === origin.z) return this.predicted
    const dx = this.predicted.x - origin.x,
      dz = this.predicted.z - origin.z
    const stride = Math.hypot(dx, dz)
    const error = dist(me, origin)
    // Correct real mismatches without ever spending a whole forward stride
    // on a backwards correction. At rest converge fully to a stop or stun.
    const rejecting = this.clock < this.correctingUntil
    const gain = rejecting
      ? 1 - Math.exp(-24 * dt)
      : stride > 0
        ? Math.min(1 - Math.exp(-9 * dt), (0.35 * stride) / error)
        : 1 - Math.exp(-18 * dt)
    const next = {
      x: me.x + dx + (origin.x - me.x) * gain,
      z: me.z + dz + (origin.z - me.z) * gain,
    }
    return !rejecting && error > 0.001 && stride > 0
      ? constrain(this.arena, me, next, me.r, this.frame.walls)
      : next
  }

  setBoost(enabled: boolean) {
    if (!this.release || this.frame.winner !== null || !this.sendBoost) return
    this.boosted = enabled
    this.partial = undefined
    this.turns.setSpeed(moveSpeed(this.me, this.frame.time, enabled))
    this.sendBoost(enabled)
  }

  input(cmd: Input) {
    if (!this.release || this.frame.winner !== null) return
    this.turns.input(cmd, this.seq + 1, this.clock)
  }

  private predict(cmd: Input, seq: number) {
    this.seq = seq
    if (isSocial(cmd)) return
    const action = cmd.action
    if (action?.type === 'lock' || action?.type === 'stop') {
      const id = action.type === 'lock' ? (action.target ?? 0) : 0
      this.portrait = { seq, id }
      this.me.state = { ...this.me.state, lock: id }
    }
    const cue = action ? this.feedback.start(this.frame, this.me, action, seq) : undefined
    const recall = action?.type === 'recall' ? cue : undefined
    const aim = this.order.go && action?.type === 'attack' ? action.target : undefined
    const interrupt = recall ?? (this.order.go && cue?.event.type === 'attack' ? cue : undefined)
    const stop = action?.type === 'stop' || !!interrupt || !!aim
    if (cmd.move || cmd.go || stop) {
      const move = !stop && cmd.move && len(cmd.move) > 0.02 ? norm(cmd.move) : undefined
      const go = !stop && cmd.go ? walkGoal(this.arena, cmd.go, this.me.r) : undefined
      this.pending.push({ seq, at: this.clock, move, stick: move && cmd.move, go, interrupt, aim })
      if (this.pending.length > historyLimit) this.pending.shift()
      if (!move && !go) this.me.moving = false
      if (recall) this.cancelRecall = 0
      else if (move || go || action?.type === 'stop') {
        this.cancelRecall = seq
        this.me.recallUntil = 0
      }
    }
    if (cue?.motion) {
      this.partial = undefined
      this.routes.length = 0
      this.drive = cue
      this.correctingUntil = 0
      if (!cue.motion.duration) {
        this.predicted = this.display(pos(cue.motion.to))
      } else {
        this.predicted = pos(this.me)
        this.me.moving = true
      }
    }
    this.face()
  }

  private clearTransient() {
    this.portrait = undefined
    this.partial = undefined
    this.routes.length = 0
    this.drive = undefined
    this.correctingUntil = 0
    this.cancelRecall = 0
    this.feedback.reset()
    this.turns.reset()
  }

  beginReconnect() {
    this.reconnecting = true
    this.feedback.cancelBuffer()
    this.inputLatency.reset()
    this.remote.reset()
    this.turns.reset()
  }

  resume(receivedAtMs = performance.now()) {
    const move = this.order.stick ?? { x: 0, z: 0 }
    this.pending.length = 0
    this.confirmed = noMotion()
    this.clearTransient()
    this.remote.reset()
    this.arrival.reset()
    this.inputLatency.reset()
    this.receive(this.baseline, this.ack, receivedAtMs)
    if (this.boosted !== undefined) this.sendBoost?.(this.boosted)
    // The bot owned the seat during disconnection. Send only the current
    // stick state, never an old click destination, cast or purchase.
    this.input({ move })
  }

  get disconnected() {
    return !this.release
  }

  detach() {
    this.loaded = undefined
    this.opening?.()
    this.reconnecting = false
    this.onSnapshot = undefined
    this.release = undefined
    this.takeParty = undefined
    this.rttMs = undefined
    this.clearTransient()
    this.pending.length = 0
    this.remote.reset()
    this.inputLatency.reset()
  }

  dispose() {
    const release = this.release
    this.detach()
    release?.()
  }
}
