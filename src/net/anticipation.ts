import type { Action, Frame, GameEvent, Unit } from '../sim/types.ts'
import { bufferable, BUFFER_TICKS } from '../sim/action-buffer.ts'
import { items } from '../sim/items.ts'
import { RECALL_SECONDS } from '../sim/rules.ts'
import { STEP } from '../sim/units.ts'
import type { ActionCue, Feedback } from './feedback.ts'
import { planOrder } from './plan-action.ts'

export interface Attempt extends ActionCue {
  // Events and projectiles already on the wire when the finger went down
  // cannot confirm a subsequent input, even if their hero and tag match.
  after: number
  afterShot: number
  accepted?: GameEvent
  action?: Action
}

type Buffered = {
  action: Action
  seq: number
  after: number
  item?: string
  until: number
  acknowledged: boolean
  remaining: number
}

function clearsBuffer(e: GameEvent, me: Unit, a: Action) {
  // Both instant revivals skip a snapshot at zero health.
  if (e.type === 'respawn' && e.tag === 'egg-revive' && e.target === me.id) return true
  if (e.source !== me.id) return false
  if (e.type === 'effect' && e.tag === 'item-shell') return true
  switch (a.type) {
    case 'skill':
      return e.type === 'cast' && e.tag === me.hero && e.slot === a.slot
    case 'spell':
      return e.type === 'spell' && e.tag === me.spell
    case 'heal':
      return e.type === 'spell' && e.tag === 'restore'
    case 'active':
      return e.type === 'effect' && e.tag?.startsWith('item-') && items[e.tag.slice(5)]?.active
  }
}

function sameAction(a: GameEvent, b: GameEvent) {
  if (a.source !== b.source || a.type !== b.type) return false
  switch (a.type) {
    case 'cast':
      return a.slot === b.slot && a.tag === b.tag
    case 'buy':
      return a.tag === b.tag && a.amount === b.amount
    case 'spell':
    case 'effect':
      return a.tag === b.tag
    case 'attack':
      return true // targets can change just before the actual swing
    case 'recall':
      return true
    default:
      return false
  }
}

// Private to one player's render session. Commands remain edge-triggered.
// A cue can survive its acknowledgement without adding an event to the world.
export class Anticipation implements Feedback {
  readonly cues: Attempt[] = []
  readonly hiddenEvents = new Set<number>()
  readonly quietShots = new Set<number>()
  private attack?: Attempt
  private cast?: Attempt
  private lastAttackAt = -Infinity
  private lastBufferInput = 0
  private buffer?: Buffered
  private delayed?: { cue: Attempt; until: number }

  get queued() {
    return this.buffer?.action
  }

  cancelBuffer(seq = 0) {
    this.buffer = undefined
    this.lastBufferInput = seq
    if (!seq) this.delayed = undefined
  }

  private queue(frame: Frame, me: Unit, action: Action, seq: number, acknowledged = false) {
    const ticks = acknowledged ? BUFFER_TICKS - 1 : BUFFER_TICKS
    this.buffer = {
      action,
      seq,
      acknowledged,
      item: action.type === 'active' ? me.items.find((id) => items[id]?.active) : undefined,
      after: frame.events.at(-1)?.id ?? 0,
      until: frame.tick + ticks,
      remaining: BUFFER_TICKS * STEP,
    }
  }

  get attackAge() {
    return this.attack?.age
  }
  get castAge() {
    return this.cast?.age
  }

  // The local dash can finish before the host's landing reaches us.
  private dashing(time: number) {
    const dash = this.cast
    return (
      !!dash?.motion?.duration &&
      (dash.accepted ? time - dash.accepted.time + 1e-6 : dash.age) < dash.motion.duration
    )
  }

  start(frame: Frame, me: Unit, action: Action, seq: number) {
    if (me.hp <= 0) return
    const cast = ['skill', 'spell', 'active', 'heal'].includes(action.type)
    if (cast || action.type === 'stop') this.cancelBuffer(seq)
    if (this.cues.length >= 32) return
    // A basic and a cast can reach the same host tick. An unconfirmed
    // swing is only a pose until Orders.tick actually starts the attack.
    const actor =
      cast && this.attack && !this.attack.accepted ? { ...me, lastAttackAt: this.lastAttackAt } : me
    const plan = planOrder(frame, actor, action, seq, this.dashing(frame.time))
    if (!plan) return
    if ('queued' in plan) {
      // The ring is the only predicted feedback. The eventual server event
      // supplies the cast, sound and displacement, with no second input.
      this.queue(frame, me, plan.queued, seq)
      return
    }
    const e = plan.event
    // Never replay an auto repeat or an accidental double tap while its
    // readiness is unknown. Independent edges still reach the server.
    if (this.cues.some((c) => !c.accepted && sameAction(c.event, e))) return
    const cue: Attempt = {
      ...plan,
      seq,
      age: 0,
      after: frame.events.at(-1)?.id ?? 0,
      afterShot: plan.ranged ? frame.shots.reduce((n, s) => Math.max(n, s.id), 0) : 0,
    }
    this.cues.push(cue)
    if (cast) cue.action = action
    if (e.type === 'recall') this.cancelBuffer(seq)
    if (e.type === 'attack') this.attack = cue
    if (e.type === 'cast') this.cast = cue
    this.apply(me, cue)
    return cue
  }

  private apply(me: Unit, c: Attempt) {
    const e = c.event
    if (e.type === 'attack') {
      me.lastAttackAt = e.time
      me.target = e.target
    } else if (e.type === 'cast') {
      me.lastCastAt = e.time
      me.lastSlot = e.slot!
    }
    if (e.type !== 'buy') me.recallUntil = e.type === 'recall' ? e.time + RECALL_SECONDS : 0
  }

  facing(afterSeq: number) {
    for (let i = this.cues.length - 1; i >= 0; i--) {
      const c = this.cues[i]
      if (c.seq < afterSeq) break
      if (c.facing && (c.age < 0.17 || !c.accepted)) return c.facing
    }
  }

  private drop(i: number) {
    const c = this.cues[i]
    if (this.attack === c) this.attack = undefined
    if (this.cast === c) this.cast = undefined
    this.cues.splice(i, 1)
  }

  advance(dt: number) {
    // A stalled socket can expire the ring without forgetting a played cue.
    if (this.buffer && (this.buffer.remaining -= dt) <= 1e-7) this.buffer = undefined
    for (let i = this.cues.length - 1; i >= 0; i--) {
      const c = this.cues[i]
      c.age += dt
      if (c.age > 2.4) this.drop(i)
    }
  }

  private reconcileBuffer(frame: Frame, me: Unit, ack: number) {
    // A newer press replaces the ring immediately. The first action can
    // still fire on the host while that replacement is in flight.
    if (this.delayed) {
      const { cue, until } = this.delayed
      const replaced = this.lastBufferInput > cue.seq && ack >= this.lastBufferInput
      const event = !replaced && frame.events.find((e) => e.id > cue.after && sameAction(e, cue.event))
      if (event) this.hide(frame, me, event)
      if (event || replaced || frame.tick >= until) this.delayed = undefined
    }
    const b = this.buffer
    if (!b) return
    if (ack < b.seq) {
      b.after = frame.events.at(-1)?.id ?? b.after
      if (frame.tick >= b.until) this.buffer = undefined
      return
    }
    // Acknowledgement means the host consumed the input before this
    // step. It can still be blocked for the remaining three steps.
    if (!b.acknowledged) {
      b.acknowledged = true
      b.until = frame.tick + BUFFER_TICKS - 1
      b.remaining = BUFFER_TICKS * STEP
    }
    const dashing = this.dashing(frame.time)
    if (
      frame.tick >= b.until ||
      (b.item && !me.items.includes(b.item)) ||
      !bufferable(me, b.action, frame.time, dashing) ||
      frame.events.some((e) => e.id > b.after && clearsBuffer(e, me, b.action))
    ) {
      this.buffer = undefined
    } else if (b.action.target) {
      // Reuse the host's range and visibility checks for a pinned target.
      const plan = planOrder(frame, me, b.action, b.seq, dashing)
      if (!plan || !('queued' in plan)) this.buffer = undefined
    }
  }

  private hide(frame: Frame, me: Unit, event: GameEvent) {
    this.hiddenEvents.add(event.id)
    if (event.type === 'spell' && (event.tag === 'restore' || event.tag === 'heal')) {
      const selfHeal = frame.events.find(
        (e) => e.type === 'heal' && e.source === me.id && e.target === me.id && e.time === event.time,
      )
      if (selfHeal) this.hiddenEvents.add(selfHeal.id)
    }
  }

  // Match only newly observed events from this seat, exactly once. Events
  // stay visible to HUD, stats, damage, kill feed and spectator logic.
  reconcile(frame: Frame, me: Unit, ack: number) {
    this.lastAttackAt = me.lastAttackAt
    if (me.bot) this.cancelBuffer()
    this.reconcileBuffer(frame, me, ack)
    for (const id of this.hiddenEvents)
      if (!frame.events.some((e) => e.id === id)) this.hiddenEvents.delete(id)
    for (const id of this.quietShots) if (!frame.shots.some((s) => s.id === id)) this.quietShots.delete(id)
    for (let i = 0; i < this.cues.length; i++) {
      const c = this.cues[i]
      if (c.accepted) continue
      if (c.seq > ack) {
        this.apply(me, c)
        continue
      }
      const event = frame.events.find(
        (e) => e.id > c.after && !this.hiddenEvents.has(e.id) && sameAction(e, c.event),
      )
      if (!event) {
        // A stun can win the race after a cue already played. Roll back
        // its pose now, but suppress the duplicate sound on late release.
        if (
          c.action &&
          (c.seq === this.lastBufferInput || ack < this.lastBufferInput) &&
          bufferable(me, c.action, frame.time)
        ) {
          const plan = planOrder(frame, me, c.action, c.seq)
          if (plan && 'queued' in plan) {
            c.after = frame.events.at(-1)?.id ?? c.after
            this.delayed = { cue: c, until: frame.tick + BUFFER_TICKS - 1 }
            if (this.lastBufferInput === c.seq) this.queue(frame, me, plan.queued, c.seq, true)
          }
        }
        this.drop(i--)
        continue
      }
      c.accepted = event
      this.hide(frame, me, event)
      if (c.ranged) {
        const shot = frame.shots.find(
          (s) =>
            s.id > c.afterShot &&
            s.source === me.id &&
            s.tag === event.tag &&
            (!s.target || s.target === event.target) &&
            !this.quietShots.has(s.id),
        )
        if (shot) this.quietShots.add(shot.id)
      }
    }
    // Auto-chasing can cause a fresh, unpredicted attack. Do not let an
    // earlier acknowledged pose mask it. Same rule for a later real cast.
    if (this.attack?.accepted && me.lastAttackAt > this.attack.accepted.time + 0.001) this.attack = undefined
    if (this.cast?.accepted && me.lastCastAt > this.cast.accepted.time + 0.001) this.cast = undefined
  }

  reset() {
    this.cancelBuffer()
    this.attack = this.cast = undefined
    this.cues.length = 0
    this.hiddenEvents.clear()
    this.quietShots.clear()
  }
}
